# Google organic search recovery — incident record

**Project:** Clásica Madrid · https://clasicamadrid.com · `gorfreee/clasica_madrid`  
**Incident onset:** 2026-09-27 (GSC reporting date)  
**Status:** Open — sustained loss confirmed through 2026-12-04  
**Last evidence review:** 2026-12-06

This is the living incident record, not a product specification or a finding that Google has imposed a penalty. Keep it current whenever material evidence changes or an SEO intervention is proposed, merged, deployed or measured. Current code, tests and production govern implemented behavior. Do not copy raw analytics exports or personal data into Git.

## 1. Executive summary

Clásica Madrid consolidates fragmented official classical music event information into a consistent, searchable, attributable catalogue for Madrid and nearby municipalities. See [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](../ARCHITECTURE.md) and [data-model.md](data-model.md).

Google organic visibility was growing until an abrupt collapse on September 27, 2026, during Google's September spam update. GSC and PostHog independently corroborate the drop. The latest GSC export confirms no sustained material recovery, including after the November core update. Four targeted SEO hygiene PRs (#347–350) were merged on September 29 and October 1; their individual effects cannot be isolated. Algorithmic demotion is the leading working hypothesis, not proof of spam classification, a ban, manual action or complete deindexing. Investigate alternative explanations independently.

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
| 2026-12-06 | Owner reports no recovery; GSC export and live PostHog query verify sustained decline. Incident record created. |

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
| Global technical failure (crawl/canonical/noindex/HTTP/CDN/WAF) | Not identified in original audit; not definitively excluded | Current production, verified Googlebot crawl observations, URL Inspection, actual deploy history. |
| Partial indexation / duplicate selection | Unresolved; performance cannot distinguish ranking loss from coverage loss | GSC Page indexing trends, URL Inspection sample, old/new cohorts. |
| Manual action/security issue | Unconfirmed | GSC reports and messages. Community post is not a manual action or official diagnosis. |
| Pre-incident deployment regression | Not established; changes Sep 24–27 warrant review | Rebuild historical revisions and compare rendered HTML, headers, links, sitemap and deployment times. |
| Seasonal demand/competition/SERP shifts | Possible contribution, less consistent with abrupt collapse | Stable query cohorts, branded queries, demand and SERP comparisons. |

## 7. Next investigation — evidence before speculative changes

1. **Highest priority: GSC Page indexing, Manual actions, Security issues, Sitemaps and Crawl stats.** Capture dated reports (including exclusion reasons and trends). URL Inspection for a fixed representative sample of formerly clicked URLs, rich/sparse upcoming events, new/old event pages, venues with/without history, home and both agenda landings. Record indexed status, last crawl, Google/user canonical, fetch, robots, rendered HTML and live test separately.
2. **Segmented GSC exports:** compare Sep 7–26 vs Sep 27–Oct 8, Oct 9–Nov 9, Nov 10–24, Nov 25 onward. Obtain page/query tables filtered to each period; especially old high-performing pages vs fresh upcoming events. Compare home, /eventos/, /lugares/, /agenda/, /blog/, brand/nonbrand and device/country if useful. Whole-range export does not permit this. Normalize weekdays and event freshness; compare fixed cohorts. Preserve raw archives privately. Repeat 7/28-day snapshots; avoid losing September history to rolling exports.
3. **Deploy correlation:** compare actual Cloudflare Pages deploy UTC timestamps and SHAs with first GSC drop in Pacific time. Review Sep 24–27 diffs, historical builds and current production. Inspect Googlebot verification, challenges, HTTP errors, crawl logs when available; spoofed user agent alone is not evidence.
4. **Value and quality audit:** measure verified programme/performers, access, provenance, last-checked semantics, venue relationships, deduplication, event status and usability. Compare rich vs sparse and source pages; prioritize genuine user value before proposing narrow experiments. No invented programmes or filler.
5. **Trust/authority:** clear methodology, attribution and corrections, organizer relationships, useful original editorial/data resources. No keyword stuffing, doorway pages or manipulative links.
6. **Escalation:** retrieve owner community thread and replies, distinguish volunteers from Google staff. Confirm whether formal GSC feedback was sent. Reconsideration applies to manual actions; EU DMA dispute options have eligibility conditions. Do not presume a remedy or ranking changes.
7. For every change document hypothesis, evidence, scope, expected signal, risk, tests, deploy and review plan. No mass noindex/deletion/domain migration without evidence-based decision. Avoid parallel experiments on the same SEO surface; do not merge on behalf of owner without authorization.

## 8. Measurement and recovery criteria

Baseline is now verified: 44.70 clicks/day, 840.10 impressions/day over Sep 7–26. Latest 28 days: 1.43 and 49.54. Track rolling 7/28-day counts/rates, fixed query/URL cohorts, ranking distribution, indexed/canonical status and Google organic sessions separately from attributed visitor counts; use other channels as controls. Review weekly and around 14/28/56 days after material deployment/confirmed recrawl, longer if warranted. Sustained growth over multiple weeks across relevant cohorts is an initial recovery signal; choose numerical success targets accounting for demand/catalogue lifecycle. A single spike, indexed count, or CI passing is not recovery. Google's automated reassessment can take months; absence of immediate recovery does not prove a fix was useless.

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
| 2026-12-06 | Reconstruction | Historical chats, merged PRs, selected current files and official update dates consolidated. | Open; deploy chronology and indexing status outstanding. |
| 2026-12-06 | GSC evidence | Owner ZIP inspected; historical daily baseline confirmed; sustained loss through Dec 4; no material recovery after November core update. | Verified; segmented page/query exports and indexing evidence pending. |
| 2026-12-06 | PostHog evidence | Live project 280685 queries confirm Google referrer loss with other channels not matching the decline. | Verified for specified visitor definition; separate organic session analysis may follow. |
| 2026-12-06 | Escalation | Owner confirms community post 470613066. | Thread content inaccessible during review; obtain text/replies; formal feedback status unknown. |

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
