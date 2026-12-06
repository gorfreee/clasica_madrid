# Google organic search recovery — incident record

- **Project:** Clásica Madrid · https://clasicamadrid.com · `gorfreee/clasica_madrid`
- **Incident onset:** 2026-09-27 (GSC reporting date)
- **Status:** Open. Sustained loss confirmed through 2026-12-04.
- **Last evidence review:** 2026-12-06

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

All six validations are "No iniciada"; no non-critical rows. Discovered-not-indexed accounts for 70.7% of exclusions, or 35.0% of all known URLs; crawled-not-indexed only eight. This makes the discovered queue a concrete investigation target, not proof of crawl-budget exhaustion or spam. Redirects, noindex and correct alternates may be intentional (see SEO-01–03); audit URL examples and compare against expected behavior rather than trying to index every known URL. The report does not include URL-level examples or sitemap membership; do not subtract indexed total from sitemap count to infer missing canonical URLs.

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

Full-period response shares: HTTP 200 81.57%, 301 16.74%, 404 1.51%, other redirects 0.15%, page could not be reached 0.04% (rounded; sum may exceed 100%). No separate 5xx or 403 row in this export. File types: HTML 59.12%, other 17.64%, JS 16.17%, CSS 5.03%, images 0.49%, unknown/errors 1.54%. Purpose: refresh 95.47%, discovery 4.53%. Googlebot types: smartphone 72.38%, page resource load 16.62%, other agent 6.70%, desktop 3.12%, AdsBot 0.68%, image 0.50%.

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

Of 1,252 submitted URLs in this snapshot, 522 (41.7%) were excluded. All 515 discovered-but-not-indexed URLs reported across all known pages are also present in the submitted-sitemap scope. The filtered view showed only these two exclusion reasons. That establishes that the discovery backlog includes submitted canonical candidates and makes URL-level sampling within this sitemap the next step. The 1,348 URLs in the Dec 6 public sitemap come from a later HTTP snapshot. The filtered report alone cannot attribute the September loss or diagnose individual URLs.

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

**Confirmed redirect gap.** [PR #102](https://github.com/gorfreee/clasica_madrid/pull/102) removed 21 redundant CNDM event slugs during deduplication (merged Sep 3 at 23:57 UTC, Sep 4 in Madrid). Twenty of those slugs appear in the export and account for 45 of the 48 clicks on URLs now returning 404. The matching canonical events include [Oratorio de Navidad](https://clasicamadrid.com/eventos/cndm-la-filarmonica-oratorio-de-navidad/) (Dec 17), [L’Arpeggiata](https://clasicamadrid.com/eventos/cndm-l-arpeggiata/) (Mar 8), and [Collegium 1704](https://clasicamadrid.com/eventos/cndm-collegium-vocale-1704-collegium-1704/) (Mar 21). That merge precedes the measured September baseline. Treat missing redirects as a URL continuity defect with a known source and keep the Sep 27 sitewide cause open. Verify the one-to-one destinations from the original merge before restoring the historical aliases, prioritizing upcoming concerts. Audit the other 12 current 404s individually. For any change to how aliases are served, verify permanent responses in deployed Cloudflare Pages as well as local builds. Google documents [HTTP and instant HTML redirects](https://developers.google.com/search/docs/crawling-indexing/301-redirects).

### Combined evidence assessment (2026-12-06)

- **Onset:** impressions fell 96% overnight with unchanged reported coverage. Crawl volume fell concurrently and remained depressed. Most exact page-and-query pairs observed on both sides of Sep 27 lost positions. The cause remains open.
- **Ongoing:** indexed count is nearly flat despite growth of known URLs. All 515 discovered-but-not-indexed URLs also appear in the submitted-sitemap view. Investigate both visibility of previously indexed pages and indexing of eligible canonical pages.
- **URL continuity:** the identified historical deduplication gap can be repaired independently. The public sample of current sitemap URLs served as expected. Search Console URL Inspection is needed to assess Google's view of those pages.
- **Less supported:** complete domain deindexing, broken sitemap submission, current manual action/security issue, persistent global availability failure. These are not established causes. Historical technical regressions still need deployment and URL-level evidence.
- **Next evidence:** example URL exports for discovered-not-indexed and redirects, expanded stratified URL inspections, and actual Cloudflare deployment/crawl evidence. No mass pruning, no blanket noindex or forced sitemap resubmission based on aggregate counts alone.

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

Owner confirmed on Dec 6 that they personally opened [Google Search Central Community thread 470613066](https://support.google.com/webmasters/thread/470613066?hl=en). Direct retrieval of the thread (with and without query parameters) failed during this review; publication date, original wording, replies and conclusions remain unverified. Ask for pasted thread text/screenshots or inspect it when accessible. This is a confirmed community escalation, not evidence of an official Google diagnosis, manual reconsideration or a response from Google staff. A live PostHog query found three visitors from support.google.com in Sep 28–Oct 3, but that cannot establish thread publication date or identity. Whether formal GSC feedback or another escalation was submitted is still unknown.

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
| Date unknown (confirmed by Dec 6) | Owner opens Google community thread 470613066; content and responses pending retrieval. |
| 2026-12-06 | Owner reports no recovery; GSC performance, coverage and crawl exports plus live PostHog query verify sustained decline. Sitemap screenshot and owner confirmation of no manual/security issues added. Incident record created. |

## 4. Implemented interventions

| ID | Change and scope | Evidence | Recovery evidence |
|---|---|---|---|
| SEO-01 | Omit unverified Offer; retain MusicEvent and access facts; remove slug aliases from sitemap without breaking redirects. | [#347](https://github.com/gorfreee/clasica_madrid/pull/347), Sep 29 | No isolated effect measured. |
| SEO-02 | Request-time X-Robots-Tag: noindex, follow for recognized home filter parameters only; preserve bare home, tracking parameters and explicit landings. | [#348](https://github.com/gorfreee/clasica_madrid/pull/348), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846623872), Oct 1 | No isolated effect measured. |
| SEO-03 | Venue archive (up to 20 past occurrences); public but noindex truly empty venues; remove them and aliases from sitemap; remove unreliable catalogue lastmod, retain blog dates. | [#349](https://github.com/gorfreee/clasica_madrid/pull/349), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846661086), Oct 1 | No isolated effect measured. |
| SEO-04 | Differentiate duplicate document titles by factual date/time/room; richer factual descriptions; up to three related upcoming events; preserve event identity/H1. | [#350](https://github.com/gorfreee/clasica_madrid/pull/350), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36847256053), Oct 1; historical validation 758 canonical events, zero duplicate titles. | No isolated effect measured. |

Aggregate recovery not demonstrated through Dec 4. CI proves tested implementation, not Google acceptance. Ingestion/discovery improvements continue but are not individually demonstrated SEO remedies. Do not revert useful changes merely because aggregate visibility remains low.

## 5. Technical references (re-check current main)

- [astro.config.ts](../astro.config.ts): canonical domain, trailing slash and sitemap integration.
- [public/robots.txt](../public/robots.txt): allows crawling; sitemap-index.xml.
- [sitemap.ts](../src/lib/presentation/sitemap.ts): canonical events and eligible venue paths, explicit landings, excludes aliases, 404, internal fragment and ICS; catalogue lastmod omitted because verification dates are not material changes.
- [functions/index.ts](../functions/index.ts): recognized filter query parameters get noindex at request time. Astro preview does not exercise Cloudflare Pages Functions. Check production or actual Pages runtime.
- [README.md](../README.md), [AGENTS.md](../AGENTS.md), [data-model.md](data-model.md), [analytics.md](analytics.md), [presentation-seo tests](../tests/presentation-seo.test.ts).
- Preserve permanent event/venue slugs, real historical records and source citations. Current ingestion/classification policy and actual code govern publication.

## 6. Hypotheses, not verdicts

| Hypothesis | Assessment | Evidence needed |
|---|---|---|
| Algorithmic demotion coincident with September spam update | Leading working hypothesis; abrupt loss, other referrers stable, persists after November update | Fixed query and URL cohorts; Google-selected canonical and index status. Google classifiers not observable. |
| Low perceived additional value / scaled-content-abuse-like pattern | Plausible risk, not a finding of spam; templated pages aggregate third-party facts, sometimes sparse | Compare rich/sparse pages and original sources; measure distinct user value. Automation itself is not a violation. |
| Global technical failure (crawl/canonical/noindex/HTTP/CDN/WAF) | Less supported by successful sitemap, healthy host statuses, low aggregate access-failure share and lack of onset latency spike; historical/transient faults not excluded | URL-level fetches, current production, verified Googlebot crawl observations and actual deploy history. |
| Partial indexation / duplicate selection | Net indexing stagnation confirmed; 515 discovered-not-indexed; no reported aggregate index collapse at onset | Sitemap-only coverage, specific exclusion examples, URL Inspection, old/new canonical cohorts and internal links. |
| Manual action/security issue | Owner confirms neither is currently present (Dec 6); historical status not independently audited | Recheck only if new GSC notification/evidence; community post is not a manual action or official diagnosis. |
| Pre-incident deployment regression | Not established; changes Sep 24–27 warrant review | Rebuild historical revisions and compare rendered HTML, headers, links, sitemap and deployment times. |
| Seasonal demand/competition/SERP shifts | Possible contribution, less consistent with abrupt collapse | Stable query cohorts, branded queries, demand and SERP comparisons. |

## 7. Next investigation — evidence before speculative changes

1. **Highest priority: URL-level evidence and sitemap-only coverage.** Aggregate Page indexing and Crawl stats reports, sitemap status and current owner-confirmed manual/security status are already recorded above; do not request the same evidence again unless refreshing it. Use the verified submitted-sitemap view (730 indexed, 522 excluded) and obtain the available example URL lists for discovered-not-indexed (515) and crawled-not-indexed (7). Retrieve the redirect examples from the all-known-pages view (178). Join examples to current canonical catalog/sitemap, age, event status, internal link depth and previous performance. URL Inspection for a fixed representative sample of formerly clicked URLs, rich/sparse upcoming events, new/old event pages, venues with/without history, home and both agenda landings. Record indexed status, last crawl, Google/user canonical, fetch, robots, rendered HTML and live test separately. Distinguish intentional exclusions from missed eligible canonical pages. Investigate crawl prioritization using discovery/refresh trends and verified fetch evidence; no blanket indexing requests.
2. **Segmented GSC exports:** compare Sep 7–26 vs Sep 27–Oct 8, Oct 9–Nov 9, Nov 10–24, Nov 25 onward. Obtain page/query tables filtered to each period; especially old high-performing pages vs fresh upcoming events. Compare home, /eventos/, /lugares/, /agenda/, /blog/, brand/nonbrand and device/country if useful. Whole-range export does not permit this. Normalize weekdays and event freshness; compare fixed cohorts. Preserve raw archives privately. Repeat 7/28-day snapshots; avoid losing September history to rolling exports.
3. **Deploy correlation:** compare actual Cloudflare Pages deploy UTC timestamps and SHAs with first GSC drop in Pacific time. Review Sep 24–27 diffs, historical builds and current production. Inspect Googlebot verification, challenges, HTTP errors, crawl logs when available; spoofed user agent alone is not evidence.
4. **Value and quality audit:** measure verified programme/performers, access, provenance, last-checked semantics, venue relationships, deduplication, event status and usability. Compare rich vs sparse and source pages; prioritize genuine user value before proposing narrow experiments. No invented programmes or filler.
5. **Trust/authority:** clear methodology, attribution and corrections, organizer relationships, useful original editorial/data resources. No keyword stuffing, doorway pages or manipulative links.
6. **Escalation:** retrieve owner community thread and replies, distinguish volunteers from Google staff. Confirm whether formal GSC feedback was sent. Reconsideration applies to manual actions; EU DMA dispute options have eligibility conditions. Do not presume a remedy or ranking changes.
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
