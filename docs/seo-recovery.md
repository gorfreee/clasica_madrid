# Google organic search recovery — incident record

- **Project:** Clásica Madrid · https://clasicamadrid.com · `gorfreee/clasica_madrid`
- **Incident onset:** 2026-09-27 (GSC reporting date)
- **Status:** Open. Sustained loss confirmed through 2026-12-04.
- **Last search-performance evidence review:** 2026-12-06
- **Last implementation / integration review:** 2026-12-07 (SEO-05–11 merged; see section 4)

This is the living incident record, not a product specification or a finding that Google has imposed a penalty. Keep it current whenever material evidence changes or an SEO intervention is proposed, merged, deployed or measured. Current code, tests and production govern implemented behavior. Do not copy raw analytics exports or personal data into Git.

## 1. Executive summary

Clásica Madrid consolidates fragmented official classical music event information into a consistent, searchable, attributable catalogue for Madrid and nearby municipalities. See [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](../ARCHITECTURE.md) and [data-model.md](data-model.md).

Google organic visibility was growing until an abrupt collapse on September 27, 2026, during Google's September spam update. GSC and PostHog independently corroborate the drop. The latest GSC export confirms no sustained material recovery, including after the November core update. Four targeted SEO hygiene PRs (#347–350) were merged on September 29 and October 1; their individual effects cannot be isolated. Algorithmic demotion is the leading working hypothesis, not proof of spam classification, a ban, manual action or complete deindexing. Investigate alternative explanations independently. The December 6 coverage and crawl exports show no reported mass deindexing at onset (740 indexed before and after), subsequent net indexing stagnation (744 indexed, 728 not indexed as of Nov 30, of which 515 discovered-not-indexed), and a 68% aligned-week crawl drop. Sitemap is reported successful; owner confirms no current manual actions or security issues. Prioritize ranking loss and crawl/indexing stagnation as related but distinct phenomena.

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

Current and future events with musical details stay in the sitemap through the local calendar day of their final scheduled performance. Expired pages with musical details remain indexable for 30 calendar days. Sparse pages and pages outside the grace period emit `noindex, follow`. The policy preserves HTTP 200 and permits crawling so crawlers can see the directive. See [the data model](data-model.md#ciclo-de-indexación-de-las-fichas) for status handling. The static HTML and sitemap update with each build and deployment.

Use the eligible event cohort to track crawl and indexing of upcoming events and compare visibility for already-indexed archive controls. Changes in those metrics require measurement after deployment and recrawl.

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

**Confirmed redirect gap.** [#102](https://github.com/gorfreee/clasica_madrid/pull/102) removed 21 redundant CNDM event slugs during deduplication (merged Sep 3 at 23:57 UTC, Sep 4 in Madrid). Twenty appear in the export and account for 45 of the 48 clicks on URLs that returned 404. The merge precedes the measured September baseline. [#442](https://github.com/gorfreee/clasica_madrid/pull/442) proposes restoring all 21 aliases with one-to-one HTTP 301s. Confirm responses on the production domain after deployment and use later Google recrawls to assess the change. The reason for the Sep 27 visibility loss remains open.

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

### Combined evidence assessment (2026-12-06)

- **Onset:** impressions fell 96% overnight with unchanged reported coverage. Crawl volume fell concurrently and remained depressed. Most exact page-and-query pairs observed on both sides of Sep 27 lost positions. The cause remains open.
- **Ongoing:** the indexed count is nearly flat despite growth in known URLs. The discovery backlog includes both archive pages and current concerts. All 178 still-upcoming examples had a static link path within three clicks of home at review time. Follow indexation of eligible canonical pages alongside visibility of previously indexed pages.
- **URL continuity:** canonical trailing-slash redirects dominate the observed permanent crawl responses. The #102 missing aliases are a separate set of broken paths covered by #442. The residual 404 audit found three clicks in total and includes valid removals as well as URL variants with matching content.
- **Less supported:** complete domain deindexing, broken sitemap submission, current manual action/security issue, persistent global availability failure. These are not established causes. Historical technical regressions still need deployment and URL-level evidence.
- **Next evidence:** expanded stratified URL inspections, the seven crawled-but-not-indexed examples in the submitted sitemap, and actual Cloudflare deployment and crawl evidence.

### PostHog — live connector verification on 2026-12-06

[Project 280685](https://eu.posthog.com/project/280685), name `clasica-madrid`, Europe/Madrid timezone, created Sep 21. Use the connected PostHog app where available, and see [analytics.md](analytics.md). Fresh Web analytics breakdown query: `query-web-stats`, `breakdownBy: InitialReferringDomain`, `filterTestAccounts: false`, limit 15, no additional properties or path cleaning. Six inclusive days per window. Counts below are attributed visitors, not sessions, clicks or additive unique users across referrers. Metric catalog access was unavailable (missing scope), so native web analytics query was used. Exact hostname rather than all Google domains or a verified organic channel; no additional host/bot filter. First two windows align weekdays; the third has different weekday composition.

| Entry referrer | Sep 21–26 | Sep 28–Oct 3 | Nov 28–Dec 3 |
|---|---:|---:|---:|
| www.google.com | 252 | 20 | 7 |
| $direct | 150 | 172 | 157 |
| www.bing.com | 2 | 9 | 27 |
| duckduckgo.com | 6 | 6 | 14 |

For the same Google referrer, pageviews were 392 → 27 → 9. Google visitors −92.1% in aligned first comparison and −97.2% in the latest window vs baseline. Other referrers did not mirror the collapse. GSC confirms this is not merely PostHog attribution drift. Reproduce in PostHog Web analytics or the connector using the above query parameters. For organic-session monitoring use a separately documented channel/referrer predicate and session definition, not these visitor counts.

Historical PostHog analyses (not re-run with identical definitions): Sep 29 Google visitors 62→4 (Sep 26→27); Oct 3 Google organic sessions ~53→4/day, exact www.google.com 64→5 sessions; event-detail sessions 219→18 (window/filter not recovered); Oct 8 Google ~40–60 sessions/day to single digits, AI channels reported 177 sessions over Sep 21–Oct 8. Keep historical figures separate from verified December query.

### Google community / escalation

The owner's Dec 6 transcript identifies the original post, the owner's follow-up and two Community Product Experts. The original post reports the Sep 26–27 drop and describes source attribution, structured event facts and the technical checks made at the time. The exact publication timestamp is unverified. In replies dated Sep 29–30, Diamond Product Expert Raúl Revuelta raised scraping alongside scaled content abuse and suggested reconsidering the aggregator strategy if Google rankings were the goal. The owner pointed to the structured cross-source catalogue, search and navigation features, and direct attribution. Platinum Product Expert Petro Deruha's Sep 30 reply consists of opening remarks about site quality in the complete text confirmed by the owner. The public page title was independently located, but the live page presented a verification challenge. [Community thread 470613066](https://support.google.com/webmasters/thread/470613066/sudden-95-google-search-traffic-loss-in-1-day-during-the-september-2026-spam-update-no-spam?hl=en)

The supplied thread shows a community discussion of possible quality and policy risks. It contains no staff verdict, manual action or documented remedy. Google's published policies focus on manipulation of rankings and the value the site adds for users. Evaluate the site's distinct utility and content against those criteria using actual pages. Formal feedback through GSC remains unconfirmed. [Google Search spam policies](https://developers.google.com/search/docs/essentials/spam-policies#scraped-content)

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
| 2026-09-28–29 | Initial investigations in historical conversations: no obvious global robots/noindex/canonical/sitemap fault identified; algorithmic hypothesis and alternatives discussed. |
| 2026-09-29 21:37 UTC | [#347](https://github.com/gorfreee/clasica_madrid/pull/347): unverified Offers and alias sitemap entries removed. |
| 2026-10-01 11:52 UTC | [#348](https://github.com/gorfreee/clasica_madrid/pull/348), [#349](https://github.com/gorfreee/clasica_madrid/pull/349), [#350](https://github.com/gorfreee/clasica_madrid/pull/350) merged within 29 seconds. |
| 2026-10-03 | Historical acquisition/recovery review: avoid mass purges; enrich verified data, investigate value and authority, diversify acquisition. |
| 2026-10-08 01:00 PDT | [Spam update ends](https://status.search.google.com/incidents/XhUDXP7A67iHCD2kmbVu) (completion announcement 01:37 PDT). |
| 2026-10-08 | Further audit and recurrent PostHog monitoring requested; canonical sitemap is /sitemap-index.xml, not /sitemap.xml. |
| 2026-10-08 | [#363](https://github.com/gorfreee/clasica_madrid/pull/363): About/support/footer changes; not a demonstrated SEO remedy. |
| 2026-10-22 | Broader audit requested with SEO/recovery priorities; no subsequent specific fix established in this record. |
| 2026-11-10–24 | [November core update](https://status.search.google.com/incidents/WLxcJyC6jMWMfryxsKMc); GSC comparison above shows no material recovery. |
| By 2026-09-29 | Owner posts in Google community thread 470613066. The owner-supplied transcript dates the visible Product Expert replies to Sep 29–30. |
| 2026-12-06 | Owner reports no recovery; GSC performance, coverage and crawl exports plus live PostHog query verify sustained decline. Sitemap screenshot and owner confirmation of no manual/security issues added. Incident record created. |

## 4. Implemented interventions

| ID | Change and scope | Evidence | Recovery evidence |
|---|---|---|---|
| SEO-01 | Omit unverified Offer; retain MusicEvent and access facts; remove slug aliases from sitemap without breaking redirects. | [#347](https://github.com/gorfreee/clasica_madrid/pull/347), Sep 29 | No isolated effect measured. |
| SEO-02 | Request-time X-Robots-Tag: noindex, follow for recognized home filter parameters only; preserve bare home, tracking parameters and explicit landings. | [#348](https://github.com/gorfreee/clasica_madrid/pull/348), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846623872), Oct 1 | No isolated effect measured. |
| SEO-03 | Venue archive (up to 20 past occurrences); public but noindex truly empty venues; remove them and aliases from sitemap; remove unreliable catalogue lastmod, retain blog dates. | [#349](https://github.com/gorfreee/clasica_madrid/pull/349), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846661086), Oct 1 | No isolated effect measured. |
| SEO-04 | Differentiate duplicate document titles by factual date/time/room; richer factual descriptions; up to three related upcoming events; preserve event identity/H1. | [#350](https://github.com/gorfreee/clasica_madrid/pull/350), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36847256053), Oct 1; historical validation 758 canonical events, zero duplicate titles. | No isolated effect measured. |

Aggregate recovery not demonstrated through Dec 4. CI proves tested implementation, not Google acceptance. Ingestion/discovery improvements continue but are not individually demonstrated SEO remedies. Do not revert useful changes merely because aggregate visibility remains low.

### December 2026 SEO recovery batch — integration record (2026-12-07)

The four PRs below are separate interventions. All had successful individual GitHub CI runs at initial review. All four have since merged, each after successful integration CI. The final combined PR CI passed; the post-merge review confirms the relevant source files and regression tests in `main`. Production deployment and Google recrawl have not yet been independently verified. The first three were based on `5dd4eb9`; the lifecycle PR was based on `aa8cf07` (the intervening main change was documentation only).

| ID | PR and decision | Evidence and scope | Expected signal, risk and verification |
|---|---|---|---|
| SEO-05 | [#442](https://github.com/gorfreee/clasica_madrid/pull/442): restore 21 verified CNDM aliases retired by #102, replace Astro HTML refresh redirects with Cloudflare static HTTP 301s. | Twenty of the 21 aliases accounted for 45/48 historical clicks to now-404 URLs. The PR adds only alias fields to 21 event records; build generates 56 rules for 28 total aliases, both slash variants, with direct canonical targets. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47701891525); the PR reports local Pages and deployed preview checks for all rules. | Restore URL continuity and reduce broken historical landings, not a proven remedy for the ranking collapse. Verify all variants return a single 301 and the destination 200 with correct event content, aliases absent from sitemap, no alias HTML. After SEO-08 a destination may validly be noindex or outside the sitemap; do not remove redirects on that account. Monitor Cloudflare's static redirect limit (2,000 rules) and prevent any future build hook from silently overwriting unrelated rules. |
| SEO-06 | [#443](https://github.com/gorfreee/clasica_madrid/pull/443): exclude child-room venues from sitemap and index, keep public HTTP 200 pages, link prominently to principal venue. | 44 child-room URLs removed in same-base build (1,348 → 1,304); 18 appear in the 515 discovery examples. The PR reports all 44 pages verified for robots and parent links. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47702491533). | Reduce redundant indexed surfaces. Keep each room's own programme/history and root venue's aggregate programme/history; no deletion, redirect or robots.txt block. Verify all 44 cases, root venue eligibility, event → root navigation and room → parent navigation. Measure child-room removals and principal-venue impressions/index status separately; room-specific search visibility may decline. |
| SEO-07 | [#444](https://github.com/gorfreee/clasica_madrid/pull/444): restrict crawling of plain .ics URLs and internal /_agenda/ fragment, mark download/feedback links nofollow, conditionally noindex feedback variants of /contacto/, use shared noindex, follow in Layout. | Conditional header for motivo, event_id, event_slug or origin; bare contact and tracking-only variants unaffected. Corrects invalid two-wildcard .ics header rule. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47704762936); PR reports local Pages GET/HEAD and download checks. | Reduce unnecessary discovery, but do not claim thousands of actual wasted requests: 94.9% of the Other file type requests were permanent redirects, with at most 74 remaining requests in that category. robots.txt prevents Google seeing the noindex header on blocked URLs; this is crawl control, not guaranteed deindexation. Keep contact variants crawlable for their noindex. Check actual Pages routing, canonical/feedback header isolation (including cache and query variants), working contact submission, .ics downloads and agenda rendering. Monitor observed path-level crawls only if available. |
| SEO-08 | [#446](https://github.com/gorfreee/clasica_madrid/pull/446): event indexation lifecycle, 30 Madrid calendar days of grace and sparse-event exclusion. | See [event lifecycle evidence](#event-sitemap-and-indexation-lifecycle). Dec 7 standalone build: 572 sitemap event URLs, 198 additional indexable pages, 352 noindex, out of 1,122 canonical event pages. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47792361009), 3,437 unit tests and 170 Playwright tests reported. | Focus sitemap on current/future events with at least one musical detail; preserve archive and permanent URLs. Loss of indexed historical long-tail traffic is a real risk. Keep date/status notices and links; SEO-11 subsequently restricts MusicEvent to pages with a remaining occurrence (see below). Sparse records can regain eligibility after verified enrichment. Rebuild/deploy for the date-based policy to advance even if the catalogue does not change; verify deployment cadence and address if necessary. Monitor upcoming eligible, recent archive, older archive and sparse cohorts separately. |

**Integration order and gates:** #442 → #443 → #444 → #446. Update each branch against the then-current main, resolve overlaps, and require a fresh successful validate/test/check/build/e2e run on the integrated revision before merging. At review GitHub reported the first three as not mergeable and #446 as mergeable against main; this is not evidence that the combined changes are safe. Do not merge on the basis of historical green runs alone.

- #442 establishes real edge redirects before lifecycle restrictions. Keep its generated-rule and absence-of-alias-HTML assertions, not a requirement that every destination always be indexable.
- #443 and #442 touch sitemap comments. Keep the principal/child venue distinction and the alias exclusion.
- #444 and #443/#446 overlap in `Layout.astro`. Final implementation should use a single shared `noindex, follow` default, remove the redundant `noindexFollow` prop and its venue/event call sites, and update `e2e/venue-history-seo.spec.ts` so empty principal venues also expect `noindex, follow`. Do not weaken assertions by dropping checks entirely.
- #446 and #442 overlap in `e2e/agenda-landings.spec.ts` and the event route. Keep #442's canonical-only static paths and Cloudflare rules, verify HTTP 200 and H1 on the destination, and assert robots/canonical/sitemap eligibility independently according to lifecycle. Astro preview does not implement Cloudflare redirects. Keep #444's feedback-link nofollow. Combine #443's child-room tests with #446's removal of the obsolete all-events-in-sitemap expectation; retain root-venue and archive navigation checks.
- Final integrated check: ensure the sitemap contains only eligible canonical events, principal venues with programme/history, and eligible stable pages; no aliases, child rooms, expired or sparse events. Preserve the 30-day grace distinction (indexable does not imply sitemap membership), all 200 archive URLs and all 301 aliases. With an unchanged catalogue/date, the standalone event and room removals would imply 754 total sitemap URLs (1,348 − 550 − 44); recompute against the actual combined build rather than treating this as a fixed target.

**Merge ledger (UTC, verified in GitHub on Dec 7):**

| ID | Merge date/time | Merge SHA | Integration CI | Production / recrawl |
|---|---|---|---|---|
| SEO-05 / #442 | 2026-12-07 09:57:59 | `4c9ab6291313abd20cfe8ebd66d36e1da76147de` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47794452049) | Not verified |
| SEO-06 / #443 | 2026-12-07 10:34:22 | `5037138f1a98c1b57f74b9b9c19465966cc68a24` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47795564378) | Not verified |
| SEO-07 / #444 | 2026-12-07 10:43:35 | `98b20c91a90fdd082610ee0f40c884f43a7e499c` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47801686796) | Not verified |
| SEO-08 / #446 | 2026-12-07 10:59:25 | `0032b1edeaaf8e2ce5767ed6b86205caa02f8380` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47803320165) | Not verified |

The #446 integration preserves the Cloudflare alias rules and canonical-only static routes, principal venue eligibility and parent navigation, and the shared robots directive and contact/calendar controls. The sitemap test now checks robots and canonical tags in every generated canonical event HTML file, and the alias test checks destination content and lifecycle-specific metadata. **Post-merge verification (2026-12-07).** All four interventions are merged in `main` at `0032b1edeaaf8e2ce5767ed6b86205caa02f8380`. The final integration revision `71a62d35269368c7c05bc8e5a997c9a2ee5ef157` passed [CI run 47803320165](https://github.com/gorfreee/clasica_madrid/actions/runs/47803320165): catalog validation, 3,448 tests in 170 Vitest files, typecheck (zero warnings), build (1,356 pages generated, not the sitemap count), and 173/173 Playwright tests. Job logs confirm the event sitemap/metadata test, archive/sparse HTTP 200 cases, generated 301 rule and destination checks, venue sitemap and navigation, robots.txt, calendar and contact regressions. The relevant configuration, layout, event/venue models and routes, sitemap, end-to-end SEO tests and both documentation files were compared by blob SHA between the tested PR revision and the merged revision; all 16 checked files matched. [Post-merge main CI, first attempt](https://github.com/gorfreee/clasica_madrid/actions/runs/47805557065/attempts/1) passed validation, Vitest, typecheck, build and the SEO-specific browser tests, but failed 3 of 173 Playwright tests (170 passed). The failures are `e2e/agenda-filters.spec.ts:171`, `e2e/agenda-full.spec.ts:111` and `e2e/agenda-whatsapp.spec.ts:150`. The two missing visible occurrences were both scheduled for 2026-12-07 12:00 Madrid (11:00 UTC); the fragment rendered at 11:00:58 UTC and the home at 11:01:05 UTC. The existing minute-level upcoming cutoff therefore crossed between renders, and the client filters independently use the current clock. This explains the two newly past occurrences and is consistent with the differing WhatsApp insertion position (10 vs 12). All three failing test files are blob-identical to the successful PR revision. This is strong evidence for an existing time-boundary inconsistency, not an observed SEO-policy regression. The [retry (attempt 2)](https://github.com/gorfreee/clasica_madrid/actions/runs/47805557065/attempts/2) completed successfully, including E2E, as verified in the final batch review. A follow-up should still use a consistent snapshot clock for static agenda rendering and make time-sensitive browser fixtures deterministic, while preserving the live client cutoff. A green retry does not remove the underlying race.

| Surface | Verified in integrated build / code | Pending live verification |
|---|---|---|
| SEO-05 aliases | Both slash variants have direct generated 301 rules, no alias HTML, correct destination H1 and HTTP 200; alias URLs omitted from sitemap. | Fetch all rule variants without following redirects; check status 301 and exact Location, then fetch the destination (200), including an archived destination. |
| SEO-06 venues | Child-room pages excluded from sitemap, noindex/follow, retain HTTP 200 and parent links; eligible principal venues remain indexable. | Check all child-room URLs and representative principal venues on the public host. |
| SEO-07 crawl controls | robots.txt rules and calendar/feedback nofollow; Pages routes and conditional header covered by unit tests; calendar and contact UI regressions passed. | GET and HEAD bare /contacto/, each recognized feedback parameter and tracking-only variants, in alternating order to catch cache leakage; test slashless query preservation, direct .ics response and /_agenda/ fragment, and confirm actual Pages Function routing. Do not send a live contact message merely for SEO testing. |
| SEO-08 lifecycle | Every generated canonical event page checked against the policy for sitemap, robots and canonical; representative current, recent, archive and sparse pages tested for HTTP 200. | Count actual public sitemap URLs by type and cohort, compare against the catalogue and deployment date, and sample public HTML in each category. Confirm that the last scheduled Madrid day and 30-day grace roll forward with new deployments. |

**Production verification limitation:** direct HTTPS access from the review environment failed at DNS resolution; the public web fetch interface could not retrieve the sitemap, robots.txt, child-room or contact URLs either. This is a limitation of the review environment, not evidence of a website outage. GitHub commit status data contained no deployment status and the integrated CI run published no downloadable artifact. No actual production HTTP status, header, sitemap total, deployment timestamp or Google recrawl was observed. The earlier 754-URL estimate remains a projection, not a measured post-deploy total. Keep production and Google outcomes explicitly open.

**Release follow-up:** confirm the Cloudflare production deployment's exact SHA and UTC timestamp, repeat the live checks above using the deployed revision and record the actual counts. The lifecycle is static-build dependent; ordinary ingestion is documented as approximately every ten days in [ingestion-v3-plan.md](ingestion-v3-plan.md), and a no-change run need not create a deployment. Verify actual deployment frequency; if dates become stale, consider a separate narrow daily rebuild/deploy mechanism without changing event identities or inventing catalogue changes. Do not infer Google indexation recovery from successful CI or merge.

**Measurement:** Record Cloudflare production deploy UTC timestamps, first confirmed Google recrawls and any rollback separately for each intervention. Deployment and recovery evidence remain unknown. Establish fixed pre-deploy URL cohorts from the December 6 audit, use a stable upcoming comparison cohort and indexed archive controls; review at 14/28/56 days after deployment/recrawl per section 8. Expect intentional increases in noindex/redirect exclusions and a lower submitted sitemap count; neither is intrinsically a recovery nor a failure. Do not attribute any ranking recovery or Google classifier change to these PRs without evidence. If deploying close together, individual ranking effects cannot be isolated. Prioritize genuine catalogue enrichment and preserve public access.

References for interpretation: [Google noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro), [Cloudflare Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/), [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).

### December 2026 SEO recovery batch — discovery, page value and structured data (review 2026-12-07)

This second batch follows SEO-05–08. The external audit's labels "PR 5/6/7" are not incident IDs; use SEO-09/10/11 below to avoid duplicating the earlier ledger. SEO-09–11 are **merged**. All seven December PRs (SEO-05–11) have successful integration CI on their final heads. The final combined #450 CI passed and its complete Git tree matches the merged main exactly. Cloudflare Pages reports success for the final main revision; independent live HTTP verification and Google recrawl/recovery remain unverified.

| ID | PR and change | Baseline / implementation evidence | Expected signal, risks and validation |
|---|---|---|---|
| SEO-09 | [#448](https://github.com/gorfreee/clasica_madrid/pull/448) — static internal linking. Promote Blog in navigation; expose free/weekend agendas and venues from home/footer; link complete programmes beyond initial agenda cutoff; link guides reciprocally using published frontmatter, including room/parent matching; related concerts across principal venues. | PR reports a same-catalogue HTML crawl (612 upcoming canonical events): 130 at depth 1 both before/after, 403→449 at depth 2, 79→33 at depth 3. All 482 beyond the initial list have static paths; 46 become one click closer. This corrects the interpretation of the earlier JS cutoff: deeper events were not necessarily orphaned. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47811230670), head `6598f8ac1220e59f4ea2ae09346cf918756bf84b`. | Improved crawl paths and discovery of strategic landings/blog; not proof of Google recrawl. Re-run a JS-disabled anchor crawl without sitemap traversal; measure link depth and reachable canonical events, separately for indexable and sparse/noindex cohorts. Verify mobile navigation, drafts excluded, reciprocal guide links and that event/venue URLs retain SEO-05–08 policies. |
| SEO-10 | [#449](https://github.com/gorfreee/clasica_madrid/pull/449) — detail-page differentiation and search metadata. Target 65-character document titles including brand (retain full factual titles on collisions/when needed); 160-character description budget; date, free admission, place, format and factual programme context. Add sourced summary/transit to 28 venues, scheduled/free performance counts and format/composer rankings over distinct events. Replace SEO-09's cross-venue block with a composer or series block, preferring other principal venues, with format fallback and deduplicated same-venue suggestions. | PR reports 871→61 event titles over 65, 94→7 venue titles over 65, 927→0 event descriptions over 160, zero duplicate titles across 1,345 detail pages on the same snapshot. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47813824147), head `1416d675b29fa75b57d46b03f7b674469a0fcf80`. Sources and review date in [venue-visitor-sources.md](venue-visitor-sources.md). | More useful pages and potentially better CTR/engagement; Google may rewrite titles/snippets and there is no guaranteed character threshold. Keep H1 and slugs intact; recompute lengths, collisions and link validity on the integrated catalogue. Ensure descriptions preserve event status and free access, avoid invented repertoire, and visitor facts remain sourced and maintained; track CTR for fixed page/query cohorts controlling for ranking and impressions and PostHog organic engagement. |
| SEO-11 | [#450](https://github.com/gorfreee/clasica_madrid/pull/450) — shared Organization/WebSite IDs, public logo/email/WhatsApp, About/Contact and directory/agenda CollectionPage + ItemList; repertoire as MusicComposition from credited works; principal venue breadcrumbs, room-aware location. Remove MusicEvent when every date has passed; for partly future runs omit past scheduled occurrences but retain cancellation/postponement notices with original dates. No unverified Offer. | PR reports 1,122 generated event pages, 510 with breadcrumbs only, remaining 612 with 862 MusicEvent nodes (416 with repertoire); ItemLists matched rendered links and Organization ID reused. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47816051583), head `41202218fd3307f609f137d38d3b3dabaad6f356` before documentation update. | Semantic consistency and potential event rich-result eligibility, not guaranteed ranking or rich results. Validate representative rendered future, mixed, cancelled, postponed, sparse and expired pages; compare MusicEvent counts against Madrid snapshot time, visible facts and canonical URLs. Check Organization identity and public assets, breadcrumb paths, ItemList links/order and continued absence of unverified offers. Monitor GSC Event enhancements (if available) and Search Appearance separately; empty Search Appearance is not proof of invalid markup. |

**Executed integration order:** #442 → #443 → #444 → #446 → #448 → #449 → #450. The last three were initially reviewed against `452059c840814965ec10ce56ad921af3fa317103` (#449 stacked on #448). After #448's squash merge, #449 was rebased onto main with its tree unchanged; #450 was then reconciled against #449's merge commit. The resulting final head had one clean commit and 16 changed files, including this record. The final integration CI is successful; the subsequent main push CI is tracked separately below.

Integration review: #448/#449 intentionally replace the recommendation implementation in `src/lib/presentation/event.ts` and its unit/browser tests. #450 changes the same event model's JSON-LD call to pass the same snapshot `now`; retain #449's `relatedProgramme` and same-venue logic, #448's guide/venue fields and #450's clock-aware call. Overlapping `e2e/event-seo-context.spec.ts`, `tests/event-seo-context.test.ts`, `tests/domain.test.ts`, `tests/blog.test.ts` and `docs/data-model.md` need combined assertions/content (short title, distinct H1, expiry-aware JSON-LD, recommendation deduplication, navigation, shared Organization identity, venue metadata). Do not restore obsolete unconditional MusicEvent assertions or old recommendation fields. #449's fixed event-route build clock is not a sitewide solution to the prior home/fragment noon-cutoff issue; retain that separate follow-up. Some local Playwright failures were reported as reproducible on each PR's base (external popup and/or restricted-network sitemap DNS); the GitHub CI runs above succeeded. The reviewer could inspect code diffs and CI outcomes via GitHub, but could not clone locally (DNS failure) or independently run a combined build.

**Merge ledger (UTC; GitHub verified):**

| ID | Merged at | Merge SHA | CI | Production / recrawl |
|---|---|---|---|---|
| SEO-09 / #448 | 2026-12-07 12:18:15 | `39b1668a2f4aebeb9e864ee8c883f7dc6160886c` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47811230670) | Not verified |
| SEO-10 / #449 | 2026-12-07 12:25:30 | `1a59c82f689ec5207ad14ec753c8f1c8ba41c418` | [Rebased CI passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47818880552) | Not verified |
| SEO-11 / #450 | 2026-12-07 12:29:29 | `51be7d356f9f23baa6989470f72f215d5097a57b` | [Combined CI passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47820259521) | Cloudflare main check successful; live HTTP and recrawl not verified |

#448 was squash-merged; the tree matched its reviewed head exactly. #449 was rebased onto that revision with an unchanged tree, then squash-merged after green CI. #450 is reconciled against the resulting main: all six overlapping files retain the earlier navigation, metadata, programme and schema-specific assertions, with archive-only breadcrumbs explicitly tested. Final combined CI passed; no independent live HTTP or search recovery has been verified.

**Final post-merge implementation review (2026-12-07).** All seven PRs are merged, with successful final-head CI runs recorded in the two ledgers. The final integrated PR head `d42d0d4bdbc8981010ca117f77659afe3957261b` and the merged main revision `51be7d356f9f23baa6989470f72f215d5097a57b` have the exact same root Git tree `4e8480412f349f3f47a87c9c0208dab470b3083c` (verified from Git commit objects, not just selected files). [Final combined CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47820259521) passed catalogue validation, **3,464/3,464 Vitest tests across 170 files, Astro check (0 errors, 0 warnings, 2 hints), build (1,356 generated pages), and 178/178 Playwright tests**. Job logs confirm the test results. The [main push CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47820614314) was still in progress at the time of this review; do not mark it green until its own result is available. The earlier #446 main retry also passed. All seven changes remain compatible in the tested final source tree.

| Intervention | Final source and regression verification |
|---|---|
| SEO-05 / #442 | `astro.config.ts` still generates edge 301 alias rules; the event model retains slug alias resolution and the event route excludes alias HTML. Combined CI retains redirect/destination tests. |
| SEO-06 / #443 | `venue.ts` still excludes child rooms from indexability, preserves parent navigation and public pages; venue sitemap and archive E2E passed. |
| SEO-07 / #444 | robots.txt, contact query header and shared Layout noindex/follow are preserved; combined calendar/contact/navigation tests passed. |
| SEO-08 / #446 | Shared `isEventSitemapEligible` / `isEventIndexable` policy remains intact, including sparse/grace/archive distinctions. SEO-11's schema cutoff is independent of indexability: recent archives can remain indexable without MusicEvent; current sparse pages can still have markup but are noindex. |
| SEO-09 / #448 | Static navigation/footer and reciprocal guide links remain; all three internal-links browser tests passed (including reachability in at most three clicks). |
| SEO-10 / #449 | Metadata length and title distinction, 28 sourced venue blocks, programme statistics and deduplicated composer/series/format recommendations remain; event/venue E2E passed. |
| SEO-11 / #450 | Shared Organization graph, repertoire, breadcrumbs and ItemLists preserved, no unverified offers; clock-aware MusicEvent and archive-only breadcrumbs integrated without removing prior recommendation tests. |

**Deployment evidence and limits:** The Cloudflare Pages check for merged main `51be7d3` is successful (completed 2026-12-07 12:30:19 UTC; [check details](https://github.com/gorfreee/clasica_madrid/commit/51be7d356f9f23baa6989470f72f215d5097a57b/checks)). This is a provider-reported check, not an independently observed production response or verified recrawl. Direct HTTP access again failed DNS resolution in the review environment, and public web fetches for the home, robots.txt and sitemap-0.xml also failed. Do not interpret that as a site outage. Actual production revision/HTTP response details, sitemap counts and Google recrawl are still to be verified; do not mark SEO interventions effective on the basis of CI or the provider check. The calendar-dependent build and agenda clock race remain follow-ups; neither requires reverting the completed SEO batch.

**Post-deployment gates and measurement:** Record actual merge SHAs, integrated CI run IDs, Cloudflare deployment SHA/time and first confirmed recrawl; do not mark as deployed or effective before evidence. Recompute snapshot figures with the actual catalogue/time; earlier figures are reference comparisons, not fixed targets. Use the existing December 6 baseline and fixed URL/query cohorts, 7/28-day rolling rates and 14/28/56-day reviews from section 8. Separate crawl/discovery and indexability from CTR/engagement and rich-result signals. Retain the earlier redirect, room, contact/calendar, sitemap and archive live checks. Closely timed deployments prevent clean attribution of ranking changes to individual PRs.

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

1. **Highest priority: representative URL Inspection.** Use the verified submitted-sitemap view (730 indexed, 522 excluded), the classified discovery examples and the audit above as the baseline. Retrieve the seven crawled-but-not-indexed examples in the submitted sitemap. Build a fixed inspection sample across link depths, event lead times, page richness, archived events, venues and evergreen pages. Include formerly visible and indexed controls. Record indexed status, last crawl, Google/user canonical, fetch and robots. Capture rendered HTML and live tests separately. Use the permanent redirect response drilldown for repeat measurements of slashless paths and host normalization.
2. **Segmented GSC exports:** compare Sep 7–26 vs Sep 27–Oct 8, Oct 9–Nov 9, Nov 10–24, Nov 25 onward. Obtain page/query tables filtered to each period; especially old high-performing pages vs fresh upcoming events. Compare home, /eventos/, /lugares/, /agenda/, /blog/, brand/nonbrand and device/country if useful. Whole-range export does not permit this. Normalize weekdays and event freshness; compare fixed cohorts. Preserve raw archives privately. Repeat 7/28-day snapshots; avoid losing September history to rolling exports.
3. **Deploy correlation:** compare actual Cloudflare Pages deploy UTC timestamps and SHAs with first GSC drop in Pacific time. Review Sep 24–27 diffs, historical builds and current production. Inspect Googlebot verification, challenges, HTTP errors, crawl logs when available; spoofed user agent alone is not evidence.
4. **Value and quality audit:** measure verified programme/performers, access, provenance, last-checked semantics, venue relationships, deduplication, event status and usability. Compare rich vs sparse and source pages; prioritize genuine user value before proposing narrow experiments. No invented programmes or filler.
5. **Trust/authority:** clear methodology, attribution and corrections, organizer relationships, useful original editorial/data resources. No keyword stuffing, doorway pages or manipulative links.
6. **Escalation:** retain the owner-confirmed community transcript and confirm whether formal GSC feedback was sent. Reconsideration applies to manual actions and EU DMA dispute options have eligibility conditions.
7. For every change document hypothesis, evidence, scope, expected signal, risk, tests, deploy and review plan. No mass noindex/deletion/domain migration without evidence-based decision. Avoid parallel experiments on the same SEO surface; do not merge on behalf of owner without authorization.

### Read-only Search Console access for follow-up

[mcp-gsc](https://github.com/AminForou/mcp-gsc) 0.4.2 (Python package `mcp-search-console`) accessed the domain property through a dedicated service account with the restricted Search Console role and `webmasters.readonly` scope. The owner enabled the API and registered the session's public certificate in Google Cloud. The local authorization is temporary. Keep private keys, credentials and raw extracts outside Git. Only call read tools for this investigation.

1. Use `get_advanced_search_analytics` for Web performance and set `data_state=final`. Compare Sep 20–26 with Sep 27–Oct 3 first, querying property totals and the `page` and `query` dimensions separately. Carry the pre-drop cohort forward to the latest complete comparison window. Use canonical URL identity, confirm event dates before attributing losses on expired events, and keep page totals distinct from property totals. Paginate where available and retain coverage limitations because Google returns top rows. See [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).
2. Read the sitemap status with `list_sitemaps_enhanced` and inspect a fixed sample with `inspect_url_enhanced` for fetch and canonical details or `batch_url_inspection` for summary verdicts. Include pages that retained impressions, formerly visible pages, current upcoming events with no exported impressions, venues and stable agenda pages. Record the last crawl, indexed verdict, fetch state and declared and Google-selected canonicals. The [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) covers Google's indexed view. Run live tests and view rendered HTML separately in Search Console where needed.
3. Use the [Page indexing report](https://support.google.com/webmasters/answer/7440203) in the web interface to filter to the submitted sitemap and retrieve exclusion examples. The [public API](https://developers.google.com/webmaster-tools/v1/api_reference_index) also omits Crawl stats and the Manual actions and Security issues reports.

## 8. Measurement and recovery criteria

Baseline is now verified: 44.70 clicks/day, 840.10 impressions/day over Sep 7–26. Latest 28 days: 1.43 and 49.54. Track rolling 7/28-day counts/rates, fixed query/URL cohorts, ranking distribution, indexed/canonical status (including sitemap-only cohort and discovered-not-indexed backlog), crawl requests/day by purpose/type when available, response health and Google organic sessions separately from attributed visitor counts; use other channels as controls. Review weekly and around 14/28/56 days after material deployment/confirmed recrawl, longer if warranted. Sustained growth over multiple weeks across relevant cohorts is an initial recovery signal; choose numerical success targets accounting for demand/catalogue lifecycle. A single spike, indexed count, or CI passing is not recovery. Google's automated reassessment can take months; absence of immediate recovery does not prove a fix was useless.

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

## 10. Append-only observation and intervention log

| Date | Type | Finding / action | Status |
|---|---|---|---|
| 2026-12-06 | Reconstruction | Historical chats, merged PRs, selected current files and official update dates consolidated. | Open; deploy chronology and URL-level indexing status outstanding. |
| 2026-12-06 | GSC evidence | Owner ZIP inspected; historical daily baseline confirmed; sustained loss through Dec 4; no material recovery after November core update. | Verified; segmented page/query exports and URL-level indexing evidence pending. |
| 2026-12-06 | PostHog evidence | Live project 280685 queries confirm Google referrer loss with other channels not matching the decline. | Verified for specified visitor definition; separate organic session analysis may follow. |
| 2026-12-06 | Escalation | Owner confirms community post 470613066. | Thread content inaccessible during review; obtain text/replies; formal feedback status unknown. |
| 2026-12-06 | GSC coverage | All-known-pages export: 740 indexed at onset; 744 indexed and 728 excluded on Nov 30, including 515 discovered-not-indexed. | Aggregate verified; sitemap-filtered coverage and URL-level samples pending. |
| 2026-12-06 | GSC crawl stats | 8,225 requests; aligned-week rate 153→49/day; hosts show no issues; latest 28 days 66.68/day. | Aggregate verified; causal direction and historical URL-level fetch/deploy evidence unresolved. |
| 2026-12-06 | GSC sitemap/manual/security | Screenshot: sitemap success, last read Dec 2, 1,252 discovered pages. Owner confirms no current manual action or security issue. | Sitemap screenshot verified; manual/security owner-confirmed. |
| 2026-12-06 | Authenticated MCP performance and inspection | Read-only access verified. Fixed URL, query and upcoming-event cohorts confirm the loss of visibility. Eleven URL inspections include two live 404 slugs Google still reports indexed based on Sep 3 fetches. | Verified for the stated windows and sample. Historical index status and the cause of the broader loss remain open. |
| 2026-12-06 | Submitted-sitemap coverage | Authenticated Page indexing view confirms 730 indexed and 522 excluded, including all 515 reported discovered-but-not-indexed URLs. | URL examples and authenticated MCP queries pending. |
| 2026-12-06 | Live sitemap and historical URL audit | 1,348 sitemap URLs, 20 HTTP controls and 73 historical URLs outside the sitemap checked. Of 32 current 404s, 20 match slugs removed by #102. Local MCP initialized and the property-list call required Google authorization. | HTTP and Git evidence verified. Authenticated URL Inspection and segmented performance pending. |
| 2026-12-06 | Page indexing and Crawl Stats drilldowns | Classified the 515 discovery examples and verified the 178 redirect URLs in production. Of 967 permanent-redirect request examples, 958 were trailing-slash variants. | Verified for the stated snapshots. Full per-path request attribution requires request logs. |
| 2026-12-06 | Residual HTTP 404 audit | Reproduced the 32 historical 404s, researched the 12 outside #102 and compared the separate 15-row GSC 404 report. | Verified responses and candidate destinations. No routing changes in this audit. |
| 2026-12-06 | Community follow-up | Reviewed the original post and replies in the owner-confirmed transcript. | Community opinion recorded. Formal feedback status unverified. |
| 2026-12-07 | Proposed SEO interventions / integration review | SEO-05–08 (#442, #443, #444, #446): individual CI successful; reviewed overlapping sitemap, layout and event/venue regression tests. Ordered integration and production/measurement gates recorded in section 4. | Proposed; combined CI, merge, production deployment and Google recrawl pending. |
| 2026-12-07 | Integration | #442, #443 and #444 merged after successful integration CI; #446 reconciled with all three, preserving edge redirects, child-room rules and shared robots directives. | SEO-05–07 merged; SEO-08 proposed; final combined CI, production checks and Google recrawl pending. |
| 2026-12-07 | Post-merge review | All four PRs merged; integrated CI passed 3,448 Vitest and 173 Playwright tests; checked 16 relevant file blob SHAs against the merged main revision. | SEO-05–08 merged; integrated build verified. Main push CI first attempt: 170/173 E2E passed, three agenda tests failed across the Madrid noon cutoff; retry requested. Production HTTP/deploy and Google recrawl unverified due to unavailable live access. |
| 2026-12-07 | Proposed SEO interventions / integration review | SEO-09–11 (#448, #449, #450): static internal links, detail-page value/metadata and structured data; reviewed diffs, overlapping tests and stack dependency; all three reviewed individual GitHub CI runs green. | Proposed; #448 → #449 → #450; fresh integrated CI, merge, production and recrawl pending. |
| 2026-12-07 | Integration | #448 and #449 merged (SEO-09/10); #449 rebased with unchanged tree and green CI. #450 reconciled against main, preserving prior metadata/navigation and expiry-aware JSON-LD tests. | SEO-11 proposed; combined CI, merge, production and recrawl pending. |
| 2026-12-07 | Final post-merge review | SEO-05–11 all merged; final combined CI passed 3,464 Vitest and 178 Playwright tests; full root tree matches final merged main; Cloudflare main check successful; earlier #446 retry green. | Implementation verified; main push CI in progress at review; independent live HTTP and Google recrawl/recovery pending. |

Use the following template for subsequent material investigations or interventions, including those with no code change.

```markdown
### YYYY-MM-DD — SEO-XX: short title
- Hypothesis and evidence:
- Change / decision (or investigation with no code change):
- PR, commit and CI:
- Merge / deploy / first confirmed recrawl (or unknown):
- Expected measurable signal and risk:
- Baseline / comparison window / next review:
- Observed outcome and confidence:
- Status: proposed | merged | deployed | measuring | effective | no clear effect | reverted | inconclusive
```

## 11. Agent handoff

Start from current main. Read this record, references and current code. Check facts against primary sources and production. Do not assume a ban or spam violation, and do not assume recovery is impossible. Identify evidence gaps, prioritize concrete improvements, document expected measurable impact and preserve useful functionality. When a new SEO-specific PR is made, update this file in that PR or in a small documentation-only follow-up when results become available. Record investigations even if no code changes are warranted. Do not duplicate existing interventions. Keep this the single consolidated record; issues and PRs may track specific tasks and link back. Do not expose private exports, customer data, tokens or credentials in Git.
