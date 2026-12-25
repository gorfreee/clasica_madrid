import { katarinaGurskaAdapter } from './sources/katarina-gurska.ts';
import { fundacionEutherpeAdapter } from './sources/fundacion-eutherpe.ts';
import type { Catalog } from '../lib/domain/catalog.ts';
import type { Source } from '../lib/schemas/index.ts';
import { auditorioNacionalAdapter } from './sources/auditorio-nacional.ts';
import { madridDatosAdapter } from './sources/madrid-datos.ts';
import { teatroRealAdapter } from './sources/teatro-real.ts';
import { teatroZarzuelaAdapter } from './sources/teatro-zarzuela.ts';
import { fundacionJuanMarchAdapter } from './sources/fundacion-juan-march.ts';
import { fundacionCanalAdapter } from './sources/fundacion-canal.ts';
import { fundacionOrcamAdapter } from './sources/fundacion-orcam.ts';
import { orquestaCoroRtveAdapter } from './sources/orquesta-coro-rtve.ts';
import { teatrosCanalAdapter } from './sources/teatros-canal.ts';
import { circuloBellasArtesAdapter } from './sources/circulo-bellas-artes.ts';
import { cndmAdapter } from './sources/cndm.ts';
import { basilicaSanMiguelAdapter } from './sources/basilica-san-miguel.ts';
import { fundacionPiuMossoAdapter } from './sources/fundacion-piu-mosso.ts';
import { realHermandadRefugioAdapter } from './sources/real-hermandad-refugio.ts';
import { realAcademiaBellasArtesAdapter } from './sources/real-academia-bellas-artes.ts';
import { fundacionGoetheAdapter } from './sources/fundacion-goethe.ts';
import { madridATempoAdapter } from './sources/madrid-a-tempo.ts';
import { patrimonioNacionalAdapter } from './sources/patrimonio-nacional.ts';
import { ateneoMadridAdapter } from './sources/ateneo-madrid.ts';
import { escuelaReinaSofiaAdapter } from './sources/escuela-reina-sofia.ts';
import { rcsmmAdapter } from './sources/rcsmm.ts';
import { talaProduccionesAdapter } from './sources/tala-producciones.ts';
import { fundacionMutuaAdapter } from './sources/fundacion-mutua.ts';
import { coroCamaraMadridAdapter } from './sources/coro-camara-madrid.ts';
import { residenciaEstudiantesAdapter } from './sources/residencia-estudiantes.ts';
import { condeduqueAdapter } from './sources/condeduque.ts';
import { aytoSanLorenzoAdapter } from './sources/ayto-san-lorenzo.ts';
import { teatroAuditorioEscorialAdapter } from './sources/teatro-auditorio-escorial.ts';
import { culturalcalaAdapter } from './sources/culturalcala.ts';
import { orquestaCiudadGetafeAdapter } from './sources/orquesta-ciudad-getafe.ts';
import { fundacionCulturalLasRozasAdapter } from './sources/fundacion-cultural-las-rozas.ts';
import { contrapuntoFbbvaAdapter } from './sources/contrapunto-fbbva.ts';
import type { PipelineSource, SourceAdapter, SourceDefinition } from './types.ts';

const ADAPTERS: Record<string, SourceAdapter> = {
  [fundacionEutherpeAdapter.id]: fundacionEutherpeAdapter,
  [orquestaCoroRtveAdapter.id]: orquestaCoroRtveAdapter,
  [fundacionCanalAdapter.id]: fundacionCanalAdapter,
  [circuloBellasArtesAdapter.id]: circuloBellasArtesAdapter,
  [fundacionOrcamAdapter.id]: fundacionOrcamAdapter,
  [fundacionJuanMarchAdapter.id]: fundacionJuanMarchAdapter,
  [auditorioNacionalAdapter.id]: auditorioNacionalAdapter,
  [teatroRealAdapter.id]: teatroRealAdapter,
  [madridDatosAdapter.id]: madridDatosAdapter,
  [teatroZarzuelaAdapter.id]: teatroZarzuelaAdapter,
  [teatrosCanalAdapter.id]: teatrosCanalAdapter,
  [cndmAdapter.id]: cndmAdapter,
  [basilicaSanMiguelAdapter.id]: basilicaSanMiguelAdapter,
  [fundacionPiuMossoAdapter.id]: fundacionPiuMossoAdapter,
  [realHermandadRefugioAdapter.id]: realHermandadRefugioAdapter,
  [realAcademiaBellasArtesAdapter.id]: realAcademiaBellasArtesAdapter,
  [fundacionGoetheAdapter.id]: fundacionGoetheAdapter,
  [madridATempoAdapter.id]: madridATempoAdapter,
  [patrimonioNacionalAdapter.id]: patrimonioNacionalAdapter,
  [ateneoMadridAdapter.id]: ateneoMadridAdapter,
  [escuelaReinaSofiaAdapter.id]: escuelaReinaSofiaAdapter,
  [rcsmmAdapter.id]: rcsmmAdapter,
  [talaProduccionesAdapter.id]: talaProduccionesAdapter,
  [fundacionMutuaAdapter.id]: fundacionMutuaAdapter,
  [coroCamaraMadridAdapter.id]: coroCamaraMadridAdapter,
  [residenciaEstudiantesAdapter.id]: residenciaEstudiantesAdapter,
  [condeduqueAdapter.id]: condeduqueAdapter,
  [aytoSanLorenzoAdapter.id]: aytoSanLorenzoAdapter,
  [teatroAuditorioEscorialAdapter.id]: teatroAuditorioEscorialAdapter,
  [culturalcalaAdapter.id]: culturalcalaAdapter,
  [orquestaCiudadGetafeAdapter.id]: orquestaCiudadGetafeAdapter,
  [fundacionCulturalLasRozasAdapter.id]: fundacionCulturalLasRozasAdapter,
  [katarinaGurskaAdapter.id]: katarinaGurskaAdapter,
  [contrapuntoFbbvaAdapter.id]: contrapuntoFbbvaAdapter,
};

const srcAuditorio: Source = {
  schemaVersion: 1,
  id: 'src_auditorio_nacional',
  slug: 'auditorio-nacional-de-musica',
  name: 'Auditorio Nacional de Música',
  kind: 'official',
  url: 'https://auditorionacional.inaem.gob.es/es',
};

const srcTeatroReal: Source = {
  schemaVersion: 1,
  id: 'src_teatro_real',
  slug: 'teatro-real',
  name: 'Teatro Real',
  kind: 'official',
  url: 'https://www.teatroreal.es/es',
};

const srcAyuntamiento: Source = {
  schemaVersion: 1,
  id: 'src_ayuntamiento_madrid',
  slug: 'ayuntamiento-de-madrid',
  name: 'Ayuntamiento de Madrid',
  kind: 'official',
  url: 'https://www.madrid.es/',
};

export const SOURCE_REGISTRY: SourceDefinition[] = [
  {
    id: 'auditorio-nacional',
    name: 'Auditorio Nacional de Música',
    urls: ['https://auditorionacional.inaem.gob.es/front-page-events.json'],
    adapterId: auditorioNacionalAdapter.id,
    catalogSourceId: srcAuditorio.id,
    useFetchRelay: true,
    seedSource: srcAuditorio,
  },
  {
    id: 'teatro-real',
    name: 'Teatro Real',
    urls: ['https://www.teatroreal.es/es/calendario'],
    adapterId: teatroRealAdapter.id,
    catalogSourceId: srcTeatroReal.id,
    seedSource: srcTeatroReal,
  },
  {
    id: 'madrid-datos',
    name: 'Datos abiertos del Ayuntamiento de Madrid',
    urls: ['https://datos.madrid.es/egob/catalogo/206974-0-agenda-eventos-culturales-100.json'],
    adapterId: madridDatosAdapter.id,
    detailTransports: { 'www.madrid.es': 'direct-then-relay' },
    catalogSourceId: srcAyuntamiento.id,
    seedSource: srcAyuntamiento,
  },
  {
    id: 'teatro-zarzuela',
    name: 'Teatro de la Zarzuela',
    urls: ['https://teatrodelazarzuela.inaem.gob.es/es/'],
    adapterId: teatroZarzuelaAdapter.id,
    catalogSourceId: 'src_teatro_zarzuela',
    useFetchRelay: true,
    seedSource: {
      schemaVersion: 1,
      id: 'src_teatro_zarzuela',
      slug: 'teatro-de-la-zarzuela',
      name: 'Teatro de la Zarzuela',
      kind: 'official',
      url: 'https://teatrodelazarzuela.inaem.gob.es/',
    },
  },
  {
    id: 'fundacion-juan-march',
    name: 'Fundación Juan March',
    urls: ['https://www.march.es/es/madrid/conciertos'],
    adapterId: fundacionJuanMarchAdapter.id,
    catalogSourceId: 'src_fundacion_juan_march',
    useFetchRelay: true,
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_juan_march',
      slug: 'fundacion-juan-march',
      name: 'Fundación Juan March',
      kind: 'official',
      url: 'https://www.march.es/',
    },
  },
  {
    id: 'fundacion-orcam',
    name: 'Fundación ORCAM',
    urls: ['https://fundacionorcam.org/programacion/'],
    adapterId: fundacionOrcamAdapter.id,
    catalogSourceId: 'src_fundacion_orcam',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_orcam',
      slug: 'fundacion-orcam',
      name: 'Fundación ORCAM',
      kind: 'official',
      url: 'https://fundacionorcam.org/',
    },
  },
  {
    id: 'orquesta-coro-rtve',
    name: 'Orquesta y Coro RTVE / Teatro Monumental',
    urls: ['https://www.teatromonumental.es/'],
    adapterId: orquestaCoroRtveAdapter.id,
    catalogSourceId: 'src_orquesta_coro_rtve',
    seedSource: {
      schemaVersion: 1,
      id: 'src_orquesta_coro_rtve',
      slug: 'orquesta-y-coro-rtve',
      name: 'Orquesta y Coro RTVE / Teatro Monumental',
      kind: 'official',
      url: 'https://www.teatromonumental.es/',
    },
  },
  {
    id: 'teatros-canal',
    name: 'Teatros del Canal',
    urls: ['https://www.cdcm.madrid/teatroscanal/programacion/categoria/musica'],
    httpClient: 'curl',
    adapterId: teatrosCanalAdapter.id,
    catalogSourceId: 'src_teatros_canal',
    seedSource: {
      schemaVersion: 1,
      id: 'src_teatros_canal',
      slug: 'teatros-del-canal',
      name: 'Teatros del Canal',
      kind: 'official',
      url: 'https://www.teatroscanal.com/',
    },
  },
  {
    id: 'fundacion-canal',
    name: 'Fundación Canal',
    urls: [
      'https://www.fundacioncanal.com/ciclo-musica-camara/',
      'https://www.fundacioncanal.com/ciclo-musica-en-familia/proximas/',
      'https://www.fundacioncanal.com/otros-conciertos/proximas/',
    ],
    adapterId: fundacionCanalAdapter.id,
    catalogSourceId: 'src_fundacion_canal',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_canal',
      slug: 'fundacion-canal',
      name: 'Fundación Canal',
      kind: 'official',
      url: 'https://www.fundacioncanal.com/',
    },
  },
  {
    id: 'circulo-bellas-artes',
    name: 'Círculo de Bellas Artes',
    urls: [
      'https://www.circulobellasartes.com/eventos/',
      'https://www.circulobellasartes.com/espectaculos/',
    ],
    adapterId: circuloBellasArtesAdapter.id,
    catalogSourceId: 'src_circulo_bellas_artes',
    seedSource: {
      schemaVersion: 1,
      id: 'src_circulo_bellas_artes',
      slug: 'circulo-de-bellas-artes',
      name: 'Círculo de Bellas Artes',
      kind: 'official',
      url: 'https://www.circulobellasartes.com/',
    },
  },
  {
    id: 'cndm',
    name: 'Centro Nacional de Difusión Musical',
    urls: ['https://cndm.inaem.gob.es/'],
    adapterId: cndmAdapter.id,
    catalogSourceId: 'src_cndm',
    useFetchRelay: true,
    fetchTransport: 'relay-then-direct',
    seedSource: {
      schemaVersion: 1,
      id: 'src_cndm',
      slug: 'centro-nacional-de-difusion-musical',
      name: 'Centro Nacional de Difusión Musical',
      kind: 'official',
      url: 'https://cndm.inaem.gob.es/',
    },
  },
  {
    id: 'basilica-san-miguel',
    name: 'Basílica Pontificia de San Miguel',
    urls: ['https://basilicadesanmiguel.org/wp-json/tribe/events/v1/events'],
    adapterId: basilicaSanMiguelAdapter.id,
    catalogSourceId: 'src_basilica_san_miguel',
    seedSource: {
      schemaVersion: 1,
      id: 'src_basilica_san_miguel',
      slug: 'basilica-pontificia-de-san-miguel',
      name: 'Basílica Pontificia de San Miguel',
      kind: 'official',
      url: 'https://basilicadesanmiguel.org/',
    },
  },
  {
    id: 'fundacion-piu-mosso',
    name: 'Fundación Più Mosso',
    urls: ['https://www.fundacionpiumosso.com/programacion/'],
    adapterId: fundacionPiuMossoAdapter.id,
    catalogSourceId: 'src_fundacionpiumosso_com',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacionpiumosso_com',
      slug: 'fundacion-piu-mosso',
      name: 'Fundación Più Mosso',
      kind: 'official',
      url: 'https://www.fundacionpiumosso.com/',
    },
  },
  {
    id: 'real-hermandad-refugio',
    name: 'Real Hermandad del Refugio',
    urls: ['https://realhermandaddelrefugio.org/categoria-eventos/conciertos/'],
    adapterId: realHermandadRefugioAdapter.id,
    catalogSourceId: 'src_real_hermandad_refugio',
    seedSource: {
      schemaVersion: 1,
      id: 'src_real_hermandad_refugio',
      slug: 'real-hermandad-del-refugio',
      name: 'Real Hermandad del Refugio',
      kind: 'official',
      url: 'https://realhermandaddelrefugio.org/',
    },
  },
  {
    id: 'real-academia-bellas-artes',
    name: 'Real Academia de Bellas Artes de San Fernando',
    urls: ['https://www.realacademiabellasartessanfernando.com/actividades/conciertos/'],
    adapterId: realAcademiaBellasArtesAdapter.id,
    catalogSourceId: 'src_real_academia_bellas_artes_san_fernando',
    seedSource: {
      schemaVersion: 1,
      id: 'src_real_academia_bellas_artes_san_fernando',
      slug: 'real-academia-bellas-artes-san-fernando',
      name: 'Real Academia de Bellas Artes de San Fernando',
      kind: 'official',
      url: 'https://www.realacademiabellasartessanfernando.com/',
    },
  },
  {
    id: 'fundacion-goethe',
    name: 'Fundación Goethe',
    urls: ['https://www.fundaciongoethe.org/es/eventos/'],
    adapterId: fundacionGoetheAdapter.id,
    catalogSourceId: 'src_fundacion_goethe',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_goethe',
      slug: 'fundacion-goethe',
      name: 'Fundación Goethe',
      kind: 'official',
      url: 'https://www.fundaciongoethe.org/',
    },
  },
  {
    id: 'madrid-a-tempo',
    name: 'Madrid a Tempo',
    urls: ['https://www.madridatempo.com/proximos-conciertos'],
    adapterId: madridATempoAdapter.id,
    catalogSourceId: 'src_madrid_a_tempo',
    seedSource: {
      schemaVersion: 1,
      id: 'src_madrid_a_tempo',
      slug: 'madrid-a-tempo',
      name: 'Madrid a Tempo',
      kind: 'official',
      url: 'https://www.madridatempo.com/',
    },
  },
  {
    id: 'patrimonio-nacional',
    name: 'Patrimonio Nacional',
    urls: ['https://www.patrimonionacional.es/jsonapi/node/eventos'],
    adapterId: patrimonioNacionalAdapter.id,
    catalogSourceId: 'src_patrimonio_nacional',
    seedSource: {
      schemaVersion: 1,
      id: 'src_patrimonio_nacional',
      slug: 'patrimonio-nacional',
      name: 'Patrimonio Nacional',
      kind: 'official',
      url: 'https://www.patrimonionacional.es/',
    },
  },
  {
    id: 'ateneo-madrid',
    name: 'Ateneo de Madrid',
    urls: ['https://ateneodemadrid.com/wp-json/tribe/events/v1/events'],
    adapterId: ateneoMadridAdapter.id,
    catalogSourceId: 'src_ateneo_madrid',
    seedSource: {
      schemaVersion: 1,
      id: 'src_ateneo_madrid',
      slug: 'ateneo-de-madrid',
      name: 'Ateneo de Madrid',
      kind: 'official',
      url: 'https://ateneodemadrid.com/',
    },
  },
  {
    id: 'escuela-reina-sofia',
    name: 'Escuela Superior de Música Reina Sofía',
    urls: ['https://www.escuelasuperiordemusicareinasofia.es/agenda/'],
    adapterId: escuelaReinaSofiaAdapter.id,
    catalogSourceId: 'src_escuela_superior_musica_reina_sofia',
    seedSource: {
      schemaVersion: 1,
      id: 'src_escuela_superior_musica_reina_sofia',
      slug: 'escuela-superior-musica-reina-sofia',
      name: 'Escuela Superior de Música Reina Sofía',
      kind: 'official',
      url: 'https://www.escuelasuperiordemusicareinasofia.es/',
    },
  },
  {
    id: 'rcsmm',
    name: 'Real Conservatorio Superior de Música de Madrid',
    urls: ['https://rcsmm.eu/eventos'],
    adapterId: rcsmmAdapter.id,
    fetchTransport: 'direct-then-relay',
    catalogSourceId: 'src_rcsmm',
    seedSource: {
      schemaVersion: 1,
      id: 'src_rcsmm',
      slug: 'real-conservatorio-superior-musica-madrid',
      name: 'Real Conservatorio Superior de Música de Madrid',
      kind: 'official',
      url: 'https://rcsmm.eu/',
    },
  },
  {
    id: 'tala-producciones',
    name: 'TALA Producciones',
    urls: ['https://www.tala-producciones.es/salon-del-ateneo/'],
    adapterId: talaProduccionesAdapter.id,
    catalogSourceId: 'src_tala_producciones_es',
    seedSource: {
      schemaVersion: 1,
      id: 'src_tala_producciones_es',
      slug: 'tala-producciones',
      name: 'TALA Producciones',
      kind: 'official',
      url: 'https://www.tala-producciones.es/',
    },
  },
  {
    id: 'fundacion-mutua',
    name: 'Fundación Mutua Madrileña',
    urls: ['https://www.fundacionmutua.es/cultura/conciertos/'],
    adapterId: fundacionMutuaAdapter.id,
    catalogSourceId: 'src_fundacion_mutua_madrilena',
    // Temporarily excluded from scheduled/default syncs: direct HTTP, the
    // relay and Chrome all receive a persistent Cloudflare challenge in
    // GitHub Actions (confirmed by run 35749261325). Keep explicit source
    // runs available to requalify transport before re-enabling it here.
    skipDefaultSync: true,
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_mutua_madrilena',
      slug: 'fundacion-mutua-madrilena',
      name: 'Fundación Mutua Madrileña',
      kind: 'official',
      url: 'https://www.fundacionmutua.es/',
    },
  },
  {
    id: 'coro-camara-madrid',
    name: 'Coro de Cámara de Madrid',
    urls: ['https://www.corodecamarademadrid.com/agenda/'],
    adapterId: coroCamaraMadridAdapter.id,
    catalogSourceId: 'src_corodecamarademadrid_com',
    seedSource: {
      schemaVersion: 1,
      id: 'src_corodecamarademadrid_com',
      slug: 'coro-de-camara-de-madrid',
      name: 'Coro de Cámara de Madrid',
      kind: 'official',
      url: 'https://www.corodecamarademadrid.com/',
    },
  },
  {
    id: 'residencia-estudiantes',
    name: 'Residencia de Estudiantes',
    urls: ['https://residenciadeestudiantes.com/actividades/'],
    adapterId: residenciaEstudiantesAdapter.id,
    catalogSourceId: 'src_residencia_estudiantes',
    seedSource: {
      schemaVersion: 1,
      id: 'src_residencia_estudiantes',
      slug: 'residencia-de-estudiantes',
      name: 'Residencia de Estudiantes',
      kind: 'official',
      url: 'https://residenciadeestudiantes.com/',
    },
  },
  {
    id: 'condeduque',
    name: 'Contemporánea Condeduque',
    urls: ['https://www.condeduquemadrid.es/programacion/musica'],
    adapterId: condeduqueAdapter.id,
    catalogSourceId: 'src_condeduque',
    seedSource: {
      schemaVersion: 1,
      id: 'src_condeduque',
      slug: 'contemporanea-condeduque',
      name: 'Contemporánea Condeduque',
      kind: 'official',
      url: 'https://www.condeduquemadrid.es/',
    },
  },
  {
    id: 'ayto-san-lorenzo',
    name: 'Ayuntamiento de San Lorenzo de El Escorial',
    urls: ['https://www.aytosanlorenzo.es/eventos/'],
    adapterId: aytoSanLorenzoAdapter.id,
    catalogSourceId: 'src_ayto_san_lorenzo',
    seedSource: {
      schemaVersion: 1,
      id: 'src_ayto_san_lorenzo',
      slug: 'ayuntamiento-san-lorenzo-el-escorial',
      name: 'Ayuntamiento de San Lorenzo de El Escorial',
      kind: 'official',
      url: 'https://www.aytosanlorenzo.es/',
    },
  },
  {
    id: 'teatro-auditorio-escorial',
    name: 'Teatro Auditorio de San Lorenzo de El Escorial',
    urls: ['https://www.cdcm.madrid/auditorioescorial/programacion'],
    httpClient: 'curl',
    adapterId: teatroAuditorioEscorialAdapter.id,
    catalogSourceId: 'src_teatro_auditorio_escorial',
    seedSource: {
      schemaVersion: 1,
      id: 'src_teatro_auditorio_escorial',
      slug: 'teatro-auditorio-escorial',
      name: 'Teatro Auditorio de San Lorenzo de El Escorial',
      kind: 'official',
      url: 'https://www.teatroauditorioescorial.es/',
    },
  },
  {
    id: 'culturalcala',
    name: 'CulturAlcalá',
    urls: ['https://culturalcala.es/musica-y-danza/'],
    adapterId: culturalcalaAdapter.id,
    catalogSourceId: 'src_culturalcala',
    seedSource: {
      schemaVersion: 1,
      id: 'src_culturalcala',
      slug: 'culturalcala',
      name: 'CulturAlcalá',
      kind: 'official',
      url: 'https://culturalcala.es/',
    },
  },
  {
    id: 'orquesta-ciudad-getafe',
    name: 'Orquesta Sinfónica Ciudad de Getafe',
    urls: ['https://orquestaciudaddegetafe.com/wp-sitemap.xml'],
    adapterId: orquestaCiudadGetafeAdapter.id,
    catalogSourceId: 'src_orquesta_ciudad_getafe',
    seedSource: {
      schemaVersion: 1,
      id: 'src_orquesta_ciudad_getafe',
      slug: 'orquesta-sinfonica-ciudad-de-getafe',
      name: 'Orquesta Sinfónica Ciudad de Getafe',
      kind: 'official',
      url: 'https://orquestaciudaddegetafe.com/',
    },
  },
  {
    id: 'fundacion-cultural-las-rozas',
    name: 'Fundación Cultural Las Rozas',
    urls: ['https://fundacionculturalasrozas.org/agenda/'],
    adapterId: fundacionCulturalLasRozasAdapter.id,
    catalogSourceId: 'src_fundacion_cultural_las_rozas',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_cultural_las_rozas',
      slug: 'fundacion-cultural-las-rozas',
      name: 'Fundación Cultural Las Rozas',
      kind: 'official',
      url: 'https://fundacionculturalasrozas.org/',
    },
  },
  {
    id: 'fundacion-eutherpe',
    name: 'Fundación Eutherpe',
    urls: [
      'https://www.fundacioneutherpe.com/programacion-shigeru-kawai-madrid',
    ],
    adapterId: fundacionEutherpeAdapter.id,
    catalogSourceId: 'src_fundacion_eutherpe',
    seedSource: {
      schemaVersion: 1,
      id: 'src_fundacion_eutherpe',
      slug: 'fundacion-eutherpe',
      name: 'Fundación Eutherpe',
      kind: 'official',
      url: 'https://www.fundacioneutherpe.com/',
    },
  },
  {
    id: 'katarina-gurska',
    name: 'Katarina Gurska',
    urls: ['https://katarinagurska.com/wp-json/tribe/events/v1/events'],
    adapterId: katarinaGurskaAdapter.id,
    catalogSourceId: 'src_katarinagurska_com',
    seedSource: {
      schemaVersion: 1,
      id: 'src_katarinagurska_com',
      slug: 'katarina-gurska',
      name: 'Katarina Gurska',
      kind: 'official',
      url: 'https://katarinagurska.com/',
    },
  },
  {
    id: 'contrapunto-fbbva',
    name: 'Fundación BBVA — Contrapunto',
    urls: ['https://www.contrapunto-fbbva.es/'],
    adapterId: contrapuntoFbbvaAdapter.id,
    catalogSourceId: 'src_contrapunto_fbbva_es',
    seedSource: {
      schemaVersion: 1,
      id: 'src_contrapunto_fbbva_es',
      slug: 'fundacion-bbva-contrapunto',
      name: 'Fundación BBVA — Contrapunto',
      kind: 'official',
      url: 'https://www.contrapunto-fbbva.es/',
    },
  },
];

export function listSourceDefinitions(): SourceDefinition[] {
  return SOURCE_REGISTRY;
}

/** Listing and detail hostnames that may use the fetch relay. The Worker has no copy of this list. */
export function fetchRelayHosts(sources: readonly SourceDefinition[] = SOURCE_REGISTRY): string[] {
  const hosts = new Set<string>();
  for (const source of sources) {
    for (const host of Object.keys(source.detailTransports ?? {})) hosts.add(host);
    if (!usesFetchRelay(source)) continue;
    for (const url of source.urls) {
      try {
        const host = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
        if (host) hosts.add(host);
      } catch {
        // ignore unparseable listing URLs; extraction will fail that source
      }
    }
  }
  return [...hosts].sort();
}

export function httpClientForHost(hostname: string): 'fetch' | 'curl' {
  return SOURCE_REGISTRY.some(source => source.httpClient === 'curl' &&
    source.urls.some(url => new URL(url).hostname === hostname)) ? 'curl' : 'fetch';
}

export function fetchTransportForHost(
  hostname: string,
  sources: readonly SourceDefinition[] = SOURCE_REGISTRY,
): 'direct' | 'relay' | 'direct-then-relay' | 'relay-then-direct' {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  for (const source of sources) {
    if (source.detailTransports && Object.hasOwn(source.detailTransports, host)) {
      return source.detailTransports[host]!;
    }
    const strategy = source.fetchTransport ?? (source.useFetchRelay ? 'relay' : 'direct');
    if (strategy === 'direct') continue;
    for (const url of source.urls) {
      try {
        if (new URL(url).hostname.toLowerCase().replace(/\.$/, '') === host) return strategy;
      } catch {
        // ignore unparseable listing URLs
      }
    }
  }
  return 'direct';
}

function usesFetchRelay(source: SourceDefinition): boolean {
  return Boolean(source.useFetchRelay)
    || source.fetchTransport === 'relay'
    || source.fetchTransport === 'direct-then-relay'
    || source.fetchTransport === 'relay-then-direct';
}

export function getSourceDefinition(id: string): SourceDefinition {
  const source = SOURCE_REGISTRY.find((item) => item.id === id);
  if (!source) {
    const known = SOURCE_REGISTRY.map((item) => item.id).join(', ');
    throw new Error(`fuente desconocida: ${id}. Disponibles: ${known}`);
  }
  return source;
}

export function getAdapter(id: string): SourceAdapter {
  const adapter = ADAPTERS[id];
  if (!adapter) {
    throw new Error(`adapter desconocido: ${id}`);
  }
  return adapter;
}

export function resolveCatalogSource(source: PipelineSource, catalog: Catalog): Source {
  return catalog.sources.find((item) => item.id === source.catalogSourceId) ?? source.seedSource;
}
