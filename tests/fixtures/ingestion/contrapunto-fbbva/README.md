# Contrapunto — Fundación BBVA

Captures from the official site on 2026-12-25, reduced to the relevant
calendar cards and event sections; unrelated assets, menus and biographies
are removed. The listing includes a Barcelona opera and five Madrid events,
including a later July performance.

## Surface audit

- The homepage's `paragraphAgendaHome` / `diary-slider` is the server-rendered
  agenda, not the news or past-recording carousels. It had 22 event cards,
  21 at the Palacio del Marqués de Salamanca and one at the Liceu.
- The linked [2026–2027 cycle](https://www.contrapunto-fbbva.es/ciclos/temporada-de-musica-2026-2027/)
  explicitly announces 24 concerts; its activity timeline has 24 individual
  fichas: three before 25 December, and exactly the same 21 future Madrid
  URLs and visible dates as the general agenda.
- The public WordPress REST types/events endpoints returned 404; the Yoast
  sitemap index works but its event sitemap includes 380 historical and
  future URLs without event dates, so it is inappropriate as a recurrent
  calendar fetch. The JSON-LD of fichas describes the website, not Event.
- The agenda has no pagination or lazy loading of event cards in the
  returned HTML. Its `data-dateLimit` clocks disagree with human-visible
  dates (e.g. Perfume, Sextetos, Cantatas seculares); use visible dates.
  No explicit date bounds / empty-state were observed, so coverage is
  unknown and disappearance checks suppressed.
- Fichas expose title, date/time, venue, programme, credits and reservation
  text. The 2026–27 reservation text does not explicitly say free or paid.
  Retain it as evidence, without assuming free from a previous season.
- No numeric event identity was exposed; the canonical event slug is the
  stable identifier. Reuse the pre-existing source and venue in the catalog.
- Full-season live dry run: 21 listing observations and 21 successful
  hydrations; 20 deterministic inclusions, Jondo uncertain without AI
  (already in catalog); 12 proposals for new events and 9 updates, zero
  ambiguous, zero batch duplicates, no writes. The 120-day run: 10
  observations/hydrations, 1 new and 9 updates.
