import { describe, expect, it } from 'vitest';
import { buildAgendaLandingPageModel } from '../src/lib/presentation/agenda-landings.ts';
import { buildAgendaPageModel } from '../src/lib/presentation/agenda.ts';
import { buildEventPageModel, musicEventSchemaStatus } from '../src/lib/presentation/event.ts';
import { buildOrganizationPageJsonLd, buildVenueJsonLd } from '../src/lib/presentation/json-ld.ts';
import { buildVenuePageModel } from '../src/lib/presentation/venue.ts';
import { makeCatalog, makeEvent, makeVenue, richCatalog, testClock } from './helpers.ts';

const SCHEDULED = 'https://schema.org/EventScheduled';
const CANCELLED = 'https://schema.org/EventCancelled';
const POSTPONED = 'https://schema.org/EventPostponed';

function musicEvents(jsonLd: Record<string, unknown>[] | undefined) {
  return (jsonLd ?? []).filter((item) => item['@type'] === 'MusicEvent');
}

describe('estados Schema.org de MusicEvent', () => {
  it('mapea scheduled, cancelled y postponed según Google Events', () => {
    expect(musicEventSchemaStatus('scheduled', 'scheduled')).toBe(SCHEDULED);
    expect(musicEventSchemaStatus('scheduled', 'cancelled')).toBe(CANCELLED);
    expect(musicEventSchemaStatus('cancelled', 'cancelled')).toBe(CANCELLED);
    expect(musicEventSchemaStatus('postponed', 'scheduled')).toBe(POSTPONED);
    expect(musicEventSchemaStatus('postponed', 'cancelled')).toBe(CANCELLED);
  });

  it('incluye la representación cancelada de un evento vigente como EventCancelled', () => {
    const page = buildEventPageModel(richCatalog(), 'carmen', testClock);
    const events = musicEvents(page?.jsonLd);
    expect(events).toHaveLength(3);
    const byStart = Object.fromEntries(events.map((item) => [item.startDate, item.eventStatus]));
    expect(byStart['2026-09-10T19:00:00+02:00']).toBe(SCHEDULED);
    expect(byStart['2026-09-12T19:00:00+02:00']).toBe(CANCELLED);
    expect(byStart['2026-09-14T18:00:00+02:00']).toBe(SCHEDULED);
  });

  it('no omite representaciones canceladas cuando el evento entero está cancelado', () => {
    const catalog = makeCatalog({
      events: [
        makeEvent({
          status: 'cancelled',
          occurrences: [{ id: 'occ_matinees_1', date: '2026-09-15', time: '19:30', status: 'cancelled' }],
        }),
      ],
    });
    const page = buildEventPageModel(catalog, 'matinees-de-otono', testClock);
    const events = musicEvents(page?.jsonLd);
    expect(events).toHaveLength(1);
    expect(events[0]?.['@type']).toBe('MusicEvent');
    expect(events[0]?.eventStatus).toBe(CANCELLED);
    expect(events[0]?.startDate).toBe('2026-09-15T19:30:00+02:00');
  });

  it('marca EventPostponed y conserva la fecha original', () => {
    const catalog = makeCatalog({
      events: [
        makeEvent({
          status: 'postponed',
          occurrences: [{ id: 'occ_matinees_1', date: '2026-09-15', time: '19:30', status: 'scheduled' }],
        }),
      ],
    });
    const page = buildEventPageModel(catalog, 'matinees-de-otono', testClock);
    const events = musicEvents(page?.jsonLd);
    expect(events).toHaveLength(1);
    expect(events[0]?.eventStatus).toBe(POSTPONED);
    expect(events[0]?.startDate).toBe('2026-09-15T19:30:00+02:00');
  });
});

describe('acceso y ofertas de MusicEvent', () => {
  it.each(['free', 'paid', 'unknown'] as const)(
    'no convierte una citación informativa en Offer para acceso %s',
    (access) => {
      const event = makeEvent({ access });
      const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, testClock);
      const events = musicEvents(page?.jsonLd);
      expect(events).toHaveLength(event.occurrences.length);
      for (const item of events) {
        expect(item).not.toHaveProperty('offers');
        if (access === 'unknown') {
          expect(item).not.toHaveProperty('isAccessibleForFree');
        } else {
          expect(item.isAccessibleForFree).toBe(access === 'free');
        }
      }
      expect(JSON.parse(JSON.stringify(page?.jsonLd))).toEqual(page?.jsonLd);
    },
  );

  it('no infiere ticketing del dominio, la ruta ni del acceso de pago', () => {
    const event = makeEvent({
      access: 'paid',
      citations: [{
        sourceId: 'src_auditorio',
        url: 'https://tickets.example.org/comprar-entradas/matinees',
        checkedAt: '2026-08-20',
      }],
    });
    const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, testClock);
    expect(musicEvents(page?.jsonLd)[0]).not.toHaveProperty('offers');
  });
});

describe('vigencia, repertorio y lugar de MusicEvent', () => {
  it('filtra funciones ya celebradas en hora de Madrid y conserva los avisos del evento vigente', () => {
    const event = makeEvent({
      occurrences: [
        { id: 'occ_today_unknown', date: '2026-09-02', time: null, status: 'scheduled' },
        { id: 'occ_today_ended', date: '2026-09-02', time: '00:00', status: 'scheduled' },
        { id: 'occ_cancelled', date: '2026-09-01', time: '19:30', status: 'cancelled' },
        { id: 'occ_today_now', date: '2026-09-02', time: '00:30', status: 'scheduled' },
      ],
    });
    const clock = { now: () => new Date('2026-09-01T22:30:00Z') };
    const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, clock);
    expect(page?.occurrences).toHaveLength(4);
    expect(musicEvents(page?.jsonLd).map(({ startDate, eventStatus }) => [startDate, eventStatus])).toEqual([
      ['2026-09-01T19:30:00+02:00', CANCELLED],
      ['2026-09-02T00:30:00+02:00', SCHEDULED],
      ['2026-09-02', SCHEDULED],
    ]);
  });

  it.each(['scheduled', 'cancelled', 'postponed'] as const)(
    'mantiene las migas de una ficha sin fechas vigentes con estado %s',
    (status) => {
      const event = makeEvent({
        status,
        occurrences: [{
          id: 'occ_past', date: '2026-08-31', time: null,
          status: status === 'cancelled' ? 'cancelled' : 'scheduled',
        }],
      });
      const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, testClock);
      expect(page?.indexable).toBe(true);
      expect(page?.jsonLd.map((node) => node['@type'])).toEqual(['BreadcrumbList']);
    },
  );

  it('mantiene las fechas originales del aplazamiento mientras quede una pendiente', () => {
    const event = makeEvent({
      status: 'postponed',
      occurrences: [
        { id: 'occ_original_1', date: '2026-08-31', time: '19:30', status: 'scheduled' },
        { id: 'occ_original_2', date: '2026-09-15', time: '19:30', status: 'scheduled' },
      ],
    });
    const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, testClock);
    expect(musicEvents(page?.jsonLd).map(({ startDate, eventStatus }) => [startDate, eventStatus])).toEqual([
      ['2026-08-31T19:30:00+02:00', POSTPONED],
      ['2026-09-15T19:30:00+02:00', POSTPONED],
    ]);
  });

  it('respeta el crédito de cada obra sin asignarle otros compositores del programa', () => {
    const event = makeEvent({
      works: [
        { title: 'Sinfonía n.º 7', composerName: 'Ludwig van Beethoven' },
        { title: 'Preludio' },
      ],
    });
    const page = buildEventPageModel(makeCatalog({ events: [event] }), event.slug, testClock);
    expect(musicEvents(page?.jsonLd)[0]?.workPerformed).toEqual([
      { '@type': 'MusicComposition', name: 'Sinfonía n.º 7', composer: { '@type': 'Person', name: 'Ludwig van Beethoven' } },
      { '@type': 'MusicComposition', name: 'Preludio' },
    ]);
    const empty = makeEvent({ works: [] });
    const emptyPage = buildEventPageModel(makeCatalog({ events: [empty] }), empty.slug, testClock);
    expect(musicEvents(emptyPage?.jsonLd)[0]).not.toHaveProperty('workPerformed');
  });

  it('reutiliza el ID canónico del lugar con y sin una sala asociada', () => {
    const venue = makeVenue({ url: undefined });
    const room = makeVenue({ id: 'ven_sala', slug: 'sala', parentVenueId: venue.id, spaceName: 'Sala de cámara' });
    const venueUrl = 'https://clasicamadrid.com/lugares/auditorio-nacional/';
    const roomUrl = 'https://clasicamadrid.com/lugares/sala/';
    const rootEvent = makeEvent();
    const roomEvent = makeEvent({ id: 'evt_sala', slug: 'concierto-en-sala', venueId: room.id });
    const catalog = makeCatalog({ venues: [venue, room], events: [rootEvent, roomEvent] });
    const rootPage = buildEventPageModel(catalog, rootEvent.slug, testClock);
    const roomPage = buildEventPageModel(catalog, roomEvent.slug, testClock);
    const rootVenuePage = buildVenuePageModel(catalog, venue.slug, testClock);
    const rootLocation = { '@type': 'MusicVenue', '@id': venueUrl, url: venueUrl, name: venue.name };
    expect(rootVenuePage?.jsonLd[0]).toMatchObject(rootLocation);
    expect(musicEvents(rootPage?.jsonLd)[0]?.location).toMatchObject(rootLocation);
    const roomLocation = musicEvents(roomPage?.jsonLd)[0]?.location;
    expect(roomLocation).toMatchObject({
      '@type': 'Place', '@id': roomUrl, name: `${venue.name} — ${room.spaceName}`,
      address: { '@type': 'PostalAddress', streetAddress: venue.address, addressLocality: venue.municipality, addressCountry: 'ES' },
      containedInPlace: rootLocation,
    });
    expect(roomLocation).not.toHaveProperty('url');
    const roomVenuePage = buildVenuePageModel(catalog, room.slug, testClock);
    expect(roomVenuePage?.indexable).toBe(false);
    expect(roomVenuePage?.jsonLd[0]).toEqual({ '@context': 'https://schema.org', ...(roomLocation as Record<string, unknown>) });
    const breadcrumbs = roomPage?.jsonLd.find((node) => node['@type'] === 'BreadcrumbList');
    expect(breadcrumbs?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Agenda', item: 'https://clasicamadrid.com/' },
      { '@type': 'ListItem', position: 2, name: 'Lugares', item: 'https://clasicamadrid.com/lugares/' },
      { '@type': 'ListItem', position: 3, name: venue.name, item: venueUrl },
      { '@type': 'ListItem', position: 4, name: roomEvent.title, item: 'https://clasicamadrid.com/eventos/concierto-en-sala/' },
    ]);
  });
});

describe('identidad y nombre de las salas en JSON-LD', () => {
  const principal = makeVenue();
  it.each([
    ['Sala de Cámara', 'Auditorio Nacional de Música — Sala de Cámara'],
    ['Auditorio Nacional de Música — Sala de Cámara', 'Auditorio Nacional de Música — Sala de Cámara'],
    ['Sala de Cámara del AUDITORIO NACIONAL DE MÚSICA', 'Sala de Cámara del AUDITORIO NACIONAL DE MÚSICA'],
    [undefined, 'Auditorio Nacional de Música — Sala de Cámara'],
  ])('publica un nombre inequívoco para %s', (spaceName, expected) => {
    const room = makeVenue({
      id: 'ven_camara', slug: 'camara', name: 'Sala de Cámara',
      parentVenueId: principal.id, spaceName,
    });
    const [place] = buildVenueJsonLd(room, principal);
    expect(place).toMatchObject({
      '@type': 'Place', '@id': 'https://clasicamadrid.com/lugares/camara/', name: expected,
      containedInPlace: {
        '@type': 'MusicVenue', '@id': 'https://clasicamadrid.com/lugares/auditorio-nacional/',
        url: 'https://clasicamadrid.com/lugares/auditorio-nacional/', name: principal.name,
      },
    });
    expect(place).not.toHaveProperty('url');
  });

  it('mantiene identidades distintas y la dirección efectiva de las salas', () => {
    const parentWithoutAddress = makeVenue({ address: undefined });
    const chamber = makeVenue({
      id: 'ven_camara', slug: 'camara', parentVenueId: parentWithoutAddress.id,
      spaceName: 'Sala de Cámara', address: 'Dirección de la sala',
    });
    const symphonic = makeVenue({
      id: 'ven_sinfonica', slug: 'sinfonica', parentVenueId: parentWithoutAddress.id,
      spaceName: 'Sala Sinfónica',
    });
    const [first] = buildVenueJsonLd(chamber, parentWithoutAddress);
    const [second] = buildVenueJsonLd(symphonic, parentWithoutAddress);
    expect(first?.['@id']).not.toBe(second?.['@id']);
    expect(first?.containedInPlace).toEqual(second?.containedInPlace);
    expect(first?.address).toMatchObject({ streetAddress: 'Dirección de la sala' });
  });
});

describe('grafos de sitio y colecciones', () => {
  it('vincula WebSite y las páginas informativas con la misma organización', () => {
    const [website, organization] = buildAgendaPageModel(makeCatalog(), undefined, testClock).jsonLd;
    const [about, aboutOrganization] = buildOrganizationPageJsonLd('AboutPage', {
      name: 'Acerca de', description: 'Sobre el proyecto.', path: '/acerca-de/',
    });
    const [contact] = buildOrganizationPageJsonLd('ContactPage', {
      name: 'Contacto', description: 'Contacta con el proyecto.', path: '/contacto/',
    });
    const organizationId = 'https://clasicamadrid.com/#organization';
    const websiteId = 'https://clasicamadrid.com/#website';
    expect(organization).toMatchObject({
      '@type': 'Organization', '@id': organizationId,
      logo: { '@type': 'ImageObject', url: 'https://clasicamadrid.com/brand/clasica-madrid-icon-512.png' },
      areaServed: 'Madrid', foundingDate: '2026',
      email: 'hola@clasicamadrid.com',
      contactPoint: { '@type': 'ContactPoint', email: 'hola@clasicamadrid.com', url: 'https://clasicamadrid.com/contacto/' },
      sameAs: ['https://whatsapp.com/channel/0029VbDMlLw5Ejy6w8hyme2J'],
    });
    expect(website).toMatchObject({ '@id': websiteId, publisher: { '@id': organizationId } });
    expect(about).toMatchObject({
      '@type': 'AboutPage', mainEntity: { '@id': organizationId }, isPartOf: { '@id': websiteId },
    });
    expect(aboutOrganization).toEqual(organization);
    expect(contact).toMatchObject({
      '@type': 'ContactPage', mainEntity: { '@id': organizationId }, isPartOf: { '@id': websiteId },
    });
  });

  it('resume solo los conciertos de la landing en orden de aparición y sin duplicar fichas', () => {
    const repeat = makeEvent({
      access: 'free',
      occurrences: [
        { id: 'occ_repeat_1', date: '2026-09-04', time: '17:00', status: 'scheduled' },
        { id: 'occ_repeat_2', date: '2026-09-06', time: '17:00', status: 'scheduled' },
      ],
    });
    const next = makeEvent({ id: 'evt_siguiente', slug: 'recital', title: 'Recital', access: 'free' });
    const paid = makeEvent({ id: 'evt_pago', slug: 'de-pago' });
    const catalog = makeCatalog({ events: [next, paid, repeat] });
    const free = buildAgendaLandingPageModel(catalog, 'gratis', testClock);
    const weekend = buildAgendaLandingPageModel(catalog, 'fin-de-semana', testClock);
    expect(free?.days.flatMap((day) => day.items)).toHaveLength(3);
    const list = free?.jsonLd.find((node) => node['@type'] === 'ItemList');
    expect(list).toMatchObject({
      '@id': 'https://clasicamadrid.com/agenda/gratis/#list',
      numberOfItems: 2,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: repeat.title, url: 'https://clasicamadrid.com/eventos/matinees-de-otono/' },
        { '@type': 'ListItem', position: 2, name: next.title, url: 'https://clasicamadrid.com/eventos/recital/' },
      ],
    });
    expect(free?.jsonLd[0]?.mainEntity).toEqual({ '@id': list?.['@id'] });
    expect(weekend?.jsonLd.find((node) => node['@type'] === 'ItemList')).toMatchObject({ numberOfItems: 1 });
    const empty = buildAgendaLandingPageModel(makeCatalog({ events: [] }), 'gratis', testClock);
    expect(empty?.jsonLd.find((node) => node['@type'] === 'ItemList')).toMatchObject({ numberOfItems: 0, itemListElement: [] });
  });
});
