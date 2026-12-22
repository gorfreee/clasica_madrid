import type { Area, Venue } from '../lib/schemas/index.ts';
import { ID_PREFIX } from '../lib/schemas/taxonomies.ts';
import { isMadridMunicipality, normalizeText } from '../lib/domain/normalize.ts';
import type { Catalog } from '../lib/domain/catalog.ts';
import { makePrefixedId, toSlug, uniqueId, uniqueSlug, venueIdFor } from './ids.ts';
import type { ProposedVenueFacts } from './types.ts';

export type KnownVenue = {
  keys: string[];
  venue: Omit<Venue, 'lastVerifiedAt'>;
};

const MADRID: { municipality: string; area: Area } = {
  municipality: 'Madrid',
  area: 'madrid',
};

export const KNOWN_VENUES: KnownVenue[] = [
  {
    keys: ['auditorio joaquin rodrigo'],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_joaquin_rodrigo_las_rozas',
      slug: 'auditorio-joaquin-rodrigo-las-rozas',
      name: 'Auditorio Joaquín Rodrigo',
      municipality: 'Las Rozas de Madrid',
      area: 'nearby',
      address: 'Avenida del Polideportivo, 18, Las Rozas de Madrid',
      url: 'https://www.lasrozas.es/contacto/direcciones-y-telefonos/FichaAuditorio',
    },
  },
  {
    keys: ['c.c. perez de la riva', 'centro cultural perez de la riva'],
    venue: {
      schemaVersion: 1,
      id: 'ven_centro_cultural_perez_de_la_riva',
      slug: 'centro-cultural-perez-de-la-riva',
      name: 'Centro Cultural Pérez de la Riva',
      municipality: 'Las Rozas de Madrid',
      area: 'nearby',
      address: 'Calle Principado de Asturias, 28, Las Rozas de Madrid',
      url: 'https://www.lasrozas.es/contacto/direcciones-y-telefonos/FichaCentroCulturalPerezdelaRiva',
    },
  },
  {
    keys: ['teatro auditorio de san lorenzo de el escorial', 'teatro auditorio escorial'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatro_auditorio_escorial',
      slug: 'teatro-auditorio-de-san-lorenzo-de-el-escorial',
      name: 'Teatro Auditorio de San Lorenzo de El Escorial',
      municipality: 'San Lorenzo de El Escorial',
      area: 'nearby',
      address: 'Parque Felipe II, s/n, 28200 San Lorenzo de El Escorial',
      url: 'https://www.teatroauditorioescorial.es/',
    },
  },
  {
    keys: ['residencia de estudiantes'],
    venue: {
      schemaVersion: 1,
      id: 'ven_residencia_estudiantes',
      slug: 'residencia-de-estudiantes',
      name: 'Residencia de Estudiantes',
      ...MADRID,
      address: 'Calle del Pinar, 21-23, 28006 Madrid',
      url: 'https://residenciadeestudiantes.com/',
    },
  },
  {
    keys: ['institucion libre de ensenanza'],
    venue: {
      schemaVersion: 1,
      id: 'ven_institucion_libre_ensenanza',
      slug: 'institucion-libre-de-ensenanza',
      name: 'Institución Libre de Enseñanza',
      ...MADRID,
      address: 'Paseo del General Martínez Campos, 14, 28010 Madrid',
      url: 'https://www.fundacionginer.org/',
    },
  },
  {
    keys: ['teatro monumental', 'teatro monumental de madrid'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatro_monumental',
      slug: 'teatro-monumental',
      name: 'Teatro Monumental',
      ...MADRID,
      address: 'Calle de Atocha, 66, Madrid',
      url: 'https://www.teatromonumental.es/',
    },
  },
  {
    keys: ['fundacion juan march'],
    venue: {
      schemaVersion: 1,
      id: 'ven_fundacion_juan_march',
      slug: 'fundacion-juan-march',
      name: 'Fundación Juan March',
      ...MADRID,
      address: 'Calle de Castelló, 77, 28006 Madrid',
      url: 'https://www.march.es/es/madrid',
    },
  },
  {
    keys: [
      'fundacion juan march auditorio',
      'auditorio de la fundacion juan march',
      'auditorio fundacion juan march',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_fundacion_juan_march_auditorio',
      slug: 'fundacion-juan-march-auditorio',
      name: 'Fundación Juan March — Auditorio',
      ...MADRID,
      address: 'Calle de Castelló, 77, 28006 Madrid',
      url: 'https://www.march.es/es/madrid',
      parentVenueId: 'ven_fundacion_juan_march',
      spaceName: 'Auditorio',
    },
  },
  {
    keys: ['fundacion canal'],
    venue: {
      schemaVersion: 1,
      id: 'ven_fundacion_canal',
      slug: 'fundacion-canal',
      name: 'Fundación Canal',
      ...MADRID,
      address: 'Calle de Mateo Inurria, 2, 28036 Madrid',
      url: 'https://www.fundacioncanal.com/',
    },
  },
  {
    keys: [
      'auditorio fundacion canal',
      'auditorio de la fundacion canal',
      'fundacion canal auditorio',
      'auditorio mateo inurria 2',
      'auditorio de la fundacion canal mateo inurria 2',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_fundacion_canal',
      slug: 'auditorio-fundacion-canal',
      name: 'Fundación Canal — Auditorio',
      ...MADRID,
      address: 'Calle de Mateo Inurria, 2, 28036 Madrid',
      url: 'https://www.fundacioncanal.com/',
      parentVenueId: 'ven_fundacion_canal',
      spaceName: 'Auditorio',
    },
  },
  {
    keys: ['auditorio mutua', 'auditorio mutua madrilena'],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_mutua_madrilena',
      slug: 'auditorio-mutua-madrilena',
      name: 'Auditorio Mutua Madrileña',
      ...MADRID,
      address: 'Paseo de Eduardo Dato, 20, 28010 Madrid',
      url: 'https://www.fundacionmutua.es/cultura/conciertos/',
    },
  },
  {
    keys: ['auditorio nacional', 'auditorio nacional de musica'],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_nacional',
      slug: 'auditorio-nacional-de-musica',
      name: 'Auditorio Nacional de Música',
      ...MADRID,
      address: 'Calle del Príncipe de Vergara, 146, 28002 Madrid',
      url: 'https://auditorionacional.inaem.gob.es/es',
    },
  },
  {
    keys: [
      'sala sinfonica',
      'auditorio nacional sala sinfonica',
      'auditorio nacional de musica sala sinfonica',
      'auditorio nacional de musica - sala sinfonica',
      // CNDM listing/ficha label. Must be global: overlay of a CNDM+Auditorio
      // pair keeps sourceId auditorio-nacional, so a cndm-only SOURCE_VENUE_KEY
      // does not resolve the merged venueText.
      'Auditorio Nacional (Sinfónica) | Madrid',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_nacional_sala_sinfonica',
      slug: 'auditorio-nacional-sala-sinfonica',
      name: 'Auditorio Nacional de Música — Sala Sinfónica',
      ...MADRID,
      address: 'Calle del Príncipe de Vergara, 146, 28002 Madrid',
      url: 'https://auditorionacional.inaem.gob.es/es',
      parentVenueId: 'ven_auditorio_nacional',
      spaceName: 'Sala Sinfónica',
    },
  },
  {
    keys: [
      'sala de camara',
      'sala camara',
      'auditorio nacional sala de camara',
      'auditorio nacional de musica sala de camara',
      'Auditorio Nacional (Cámara) | Madrid',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_nacional_sala_camara',
      slug: 'auditorio-nacional-sala-camara',
      name: 'Auditorio Nacional de Música — Sala de Cámara',
      ...MADRID,
      address: 'Calle del Príncipe de Vergara, 146, 28002 Madrid',
      url: 'https://auditorionacional.inaem.gob.es/es',
      parentVenueId: 'ven_auditorio_nacional',
      spaceName: 'Sala de Cámara',
    },
  },
  {
    keys: ['teatro real', 'teatro real de madrid'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatro_real',
      slug: 'teatro-real',
      name: 'Teatro Real',
      ...MADRID,
      address: 'Plaza de Isabel II, s/n, 28013 Madrid',
      url: 'https://www.teatroreal.es/es',
    },
  },
  {
    keys: [
      'teatro de la abadia',
      'teatro de la abadía',
      'teatro abadia',
      'teatro abadía',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatro_abadia',
      slug: 'teatro-de-la-abadia',
      name: 'Teatro de la Abadía',
      ...MADRID,
      address: 'Calle de Fernández de los Ríos, 42, 28015 Madrid',
      url: 'https://www.teatroabadia.com/',
    },
  },
  {
    keys: ['real teatro de retiro', 'teatro real de retiro'],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_teatro_retiro',
      slug: 'real-teatro-de-retiro',
      name: 'Real Teatro de Retiro',
      ...MADRID,
      address: 'Avenida de Menéndez Pelayo, 28009 Madrid',
      url: 'https://www.teatroreal.es/es',
    },
  },
  {
    keys: [
      'sala principal real teatro de retiro',
      'real teatro de retiro sala principal',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_teatro_retiro_sala_principal',
      slug: 'real-teatro-de-retiro-sala-principal',
      name: 'Real Teatro de Retiro — Sala Principal',
      ...MADRID,
      address: 'Plaza Daoíz y Velarde, 4, 28007 Madrid',
      url: 'https://www.realteatroderetiro.es/',
      parentVenueId: 'ven_real_teatro_retiro',
      spaceName: 'Sala Principal',
    },
  },
  {
    keys: [
      'sala pacifico real teatro de retiro',
      'real teatro de retiro sala pacifico',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_teatro_retiro_sala_pacifico',
      slug: 'real-teatro-de-retiro-sala-pacifico',
      name: 'Real Teatro de Retiro — Sala Pacífico',
      ...MADRID,
      address: 'Plaza Daoíz y Velarde, 4, 28007 Madrid',
      url: 'https://www.realteatroderetiro.es/',
      parentVenueId: 'ven_real_teatro_retiro',
      spaceName: 'Sala Pacífico',
    },
  },
  {
    keys: ['teatro de la zarzuela', 'teatro zarzuela'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatro_zarzuela',
      slug: 'teatro-de-la-zarzuela',
      name: 'Teatro de la Zarzuela',
      ...MADRID,
      address: 'Calle de Jovellanos, 4, 28014 Madrid',
      url: 'https://teatrodelazarzuela.inaem.gob.es/',
    },
  },
  {
    keys: ['ateneo de madrid', 'ateneo de madrid catedra mayor', 'cafe central ateneo'],
    venue: {
      schemaVersion: 1,
      id: 'ven_ateneo_madrid',
      slug: 'ateneo-de-madrid',
      name: 'Ateneo de Madrid',
      ...MADRID,
      address: 'Calle del Prado, 21, 28014 Madrid',
      url: 'https://www.ateneodemadrid.com/',
    },
  },
  {
    keys: ['museo reina sofia', 'museo nacional centro de arte reina sofia'],
    venue: {
      schemaVersion: 1,
      id: 'ven_museo_reina_sofia',
      slug: 'museo-reina-sofia',
      name: 'Museo Reina Sofía',
      ...MADRID,
      address: 'Ronda de Atocha, 2, 28012 Madrid',
      url: 'https://www.museoreinasofia.es/',
    },
  },
  {
    keys: [
      'museo reina sofia a400',
      'museo reina sofia a400 madrid',
      'auditorio 400 museo nacional de arte reina sofia',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_museo_reina_sofia_auditorio_400',
      slug: 'museo-reina-sofia-auditorio-400',
      name: 'Museo Reina Sofía — Auditorio 400',
      ...MADRID,
      address: 'Ronda de Atocha, 2, 28012 Madrid',
      url: 'https://www.museoreinasofia.es/',
      parentVenueId: 'ven_museo_reina_sofia',
      spaceName: 'Auditorio 400',
    },
  },
  {
    keys: ['teatros del canal'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatros_canal',
      slug: 'teatros-del-canal',
      name: 'Teatros del Canal',
      ...MADRID,
      address: 'Calle de Cea Bermúdez, 1, 28003 Madrid',
      url: 'https://www.teatroscanal.com/',
    },
  },
  {
    keys: [
      'teatros del canal sala roja concha velasco',
      'teatros del canal sala roja',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatros_canal_sala_roja',
      slug: 'teatros-del-canal-sala-roja',
      name: 'Teatros del Canal — Sala Roja Concha Velasco',
      ...MADRID,
      address: 'Calle de Cea Bermúdez, 1, 28003 Madrid',
      url: 'https://www.teatroscanal.com/',
      parentVenueId: 'ven_teatros_canal',
      spaceName: 'Sala Roja Concha Velasco',
    },
  },
  {
    keys: ['teatros del canal sala verde'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatros_canal_sala_verde',
      slug: 'teatros-del-canal-sala-verde',
      name: 'Teatros del Canal — Sala Verde',
      ...MADRID,
      address: 'Calle de Cea Bermúdez, 1, 28003 Madrid',
      url: 'https://www.teatroscanal.com/',
      parentVenueId: 'ven_teatros_canal',
      spaceName: 'Sala Verde',
    },
  },
  {
    keys: ['teatros del canal sala negra'],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatros_canal_sala_negra',
      slug: 'teatros-del-canal-sala-negra',
      name: 'Teatros del Canal — Sala Negra',
      ...MADRID,
      address: 'Calle de Cea Bermúdez, 1, 28003 Madrid',
      url: 'https://www.teatroscanal.com/',
      parentVenueId: 'ven_teatros_canal',
      spaceName: 'Sala Negra',
    },
  },
  {
    keys: [
      'teatros del canal sala de cristal',
      'teatros del canal la cuarta sala',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_teatros_canal_sala_cristal',
      slug: 'teatros-del-canal-sala-de-cristal',
      name: 'Teatros del Canal — Sala de Cristal',
      ...MADRID,
      address: 'Calle de Cea Bermúdez, 1, 28003 Madrid',
      url: 'https://www.teatroscanal.com/',
      parentVenueId: 'ven_teatros_canal',
      spaceName: 'Sala de Cristal',
    },
  },
  {
    keys: ['circulo de bellas artes', 'circulo bellas artes'],
    venue: {
      schemaVersion: 1,
      id: 'ven_circulo_bellas_artes',
      slug: 'circulo-de-bellas-artes',
      name: 'Círculo de Bellas Artes',
      ...MADRID,
      address: 'Calle de Alcalá, 42, 28014 Madrid',
      url: 'https://www.circulobellasartes.com/',
    },
  },
  {
    keys: ['teatro fernando de rojas', 'circulo de bellas artes teatro fernando de rojas'],
    venue: {
      schemaVersion: 1,
      id: 'ven_circulo_bellas_artes_teatro_fernando_de_rojas',
      slug: 'circulo-de-bellas-artes-teatro-fernando-de-rojas',
      name: 'Círculo de Bellas Artes — Teatro Fernando de Rojas',
      ...MADRID,
      address: 'Calle de Alcalá, 42, 28014 Madrid',
      url: 'https://www.circulobellasartes.com/',
      parentVenueId: 'ven_circulo_bellas_artes',
      spaceName: 'Teatro Fernando de Rojas',
    },
  },
  {
    keys: ['sala de columnas', 'circulo de bellas artes sala de columnas'],
    venue: {
      schemaVersion: 1,
      id: 'ven_circulo_bellas_artes_sala_columnas',
      slug: 'circulo-de-bellas-artes-sala-columnas',
      name: 'Círculo de Bellas Artes — Sala de Columnas',
      ...MADRID,
      address: 'Calle de Alcalá, 42, 28014 Madrid',
      url: 'https://www.circulobellasartes.com/',
      parentVenueId: 'ven_circulo_bellas_artes',
      spaceName: 'Sala de Columnas',
    },
  },
  {
    keys: ['basilica pontificia de san miguel', 'basilica de san miguel'],
    venue: {
      schemaVersion: 1,
      id: 'ven_basilica_pontificia_san_miguel',
      slug: 'basilica-pontificia-de-san-miguel',
      name: 'Basílica Pontificia de San Miguel',
      ...MADRID,
      address: 'Calle de San Justo, 4, 28005 Madrid',
      url: 'https://basilicadesanmiguel.org/',
    },
  },
  {
    keys: ['centro cultural casa de vacas', 'casa de vacas del retiro'],
    venue: {
      schemaVersion: 1,
      id: 'ven_casa_vacas_retiro',
      slug: 'casa-de-vacas-retiro',
      name: 'Centro Cultural Casa de Vacas',
      ...MADRID,
      address: 'Paseo de Colombia, s/n, Parque de El Retiro, 28009 Madrid',
      url: 'https://www.madrid.es/',
    },
  },
  {
    keys: [
      'iglesia de san antonio de los alemanes',
      'iglesia san antonio de los alemanes',
      'iglesia de san antonio de los alemanes c de la puebla 22 madrid',
      'iglesia de san antonio de los alemanes calle de la puebla 22 madrid',
      'iglesia de san antonio de los alemanes c de la puebla 22',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_iglesia_san_antonio_alemanes',
      slug: 'iglesia-san-antonio-de-los-alemanes',
      name: 'Iglesia de San Antonio de los Alemanes',
      ...MADRID,
      address: 'Calle de la Puebla, 22, 28004 Madrid',
      url: 'https://realhermandaddelrefugio.org/',
    },
  },
  {
    keys: [
      'real academia de bellas artes de san fernando',
      'real academia bellas artes san fernando',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_academia_bellas_artes',
      slug: 'real-academia-bellas-artes-san-fernando',
      name: 'Real Academia de Bellas Artes de San Fernando',
      ...MADRID,
      address: 'Calle de Alcalá, 13, 28014 Madrid',
      url: 'https://www.realacademiabellasartessanfernando.com/',
    },
  },
  {
    keys: [
      'real academia de bellas artes de san fernando salon de actos',
      'real academia bellas artes san fernando salon de actos',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_academia_bellas_artes_salon_actos',
      slug: 'real-academia-bellas-artes-san-fernando-salon-actos',
      name: 'Real Academia de Bellas Artes de San Fernando — Salón de actos',
      ...MADRID,
      address: 'Calle de Alcalá, 13, 28014 Madrid',
      url: 'https://www.realacademiabellasartessanfernando.com/',
      parentVenueId: 'ven_real_academia_bellas_artes',
      spaceName: 'Salón de actos',
    },
  },
  {
    keys: ['museo arqueologico nacional'],
    venue: {
      schemaVersion: 1,
      id: 'ven_museo_arqueologico_nacional',
      slug: 'museo-arqueologico-nacional',
      name: 'Museo Arqueológico Nacional',
      ...MADRID,
      address: 'Calle de Serrano, 13, 28001 Madrid',
      url: 'https://www.man.es/',
    },
  },
  {
    keys: ['instituto internacional'],
    venue: {
      schemaVersion: 1,
      id: 'ven_instituto_internacional',
      slug: 'instituto-internacional',
      name: 'Instituto Internacional',
      ...MADRID,
      address: 'Calle de Miguel Ángel, 8, 28010 Madrid',
      url: 'https://www.iie.es/',
    },
  },
  {
    keys: ['casa de america'],
    venue: {
      schemaVersion: 1,
      id: 'ven_casa_de_america',
      slug: 'casa-de-america',
      name: 'Casa de América',
      ...MADRID,
      address: 'Calle del Marqués del Duero, 2, 28014 Madrid',
      url: 'https://www.casamerica.es/',
    },
  },
  {
    keys: ['conde duque', 'condeduque'],
    venue: {
      schemaVersion: 1,
      id: 'ven_condeduque',
      slug: 'conde-duque',
      name: 'Conde Duque',
      ...MADRID,
      address: 'Calle del Conde Duque, 9-11, 28015 Madrid',
      url: 'https://www.condeduquemadrid.es/',
    },
  },
  {
    keys: ['museo nacional del prado', 'museo del prado'],
    venue: {
      schemaVersion: 1,
      id: 'ven_museo_prado',
      slug: 'museo-nacional-del-prado',
      name: 'Museo Nacional del Prado',
      ...MADRID,
      address: 'Paseo del Prado, s/n, 28014 Madrid',
      url: 'https://www.museodelprado.es/',
    },
  },
  {
    keys: ['palacio real de madrid'],
    venue: {
      schemaVersion: 1,
      id: 'ven_palacio_real_madrid',
      slug: 'palacio-real-de-madrid',
      name: 'Palacio Real de Madrid',
      ...MADRID,
      address: 'Calle de Bailén, s/n, 28071 Madrid',
      url: 'https://www.patrimonionacional.es/visita/palacio-real-de-madrid',
    },
  },
  {
    keys: [
      'capilla palacio real de madrid',
      'capilla real de madrid',
      'palacio real de madrid capilla',
      'palacio real de madrid capilla real',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_palacio_real_madrid_capilla_real',
      slug: 'palacio-real-de-madrid-capilla-real',
      name: 'Palacio Real de Madrid — Capilla Real',
      ...MADRID,
      address: 'Calle de Bailén, s/n, 28071 Madrid',
      url: 'https://www.patrimonionacional.es/visita/palacio-real-de-madrid',
      parentVenueId: 'ven_palacio_real_madrid',
      spaceName: 'Capilla Real',
    },
  },
  {
    keys: [
      'salon de columnas palacio real de madrid',
      'palacio real de madrid salon de columnas',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_palacio_real_madrid_salon_columnas',
      slug: 'palacio-real-de-madrid-salon-de-columnas',
      name: 'Palacio Real de Madrid — Salón de Columnas',
      ...MADRID,
      address: 'Calle de Bailén, s/n, 28071 Madrid',
      url: 'https://www.patrimonionacional.es/visita/palacio-real-de-madrid',
      parentVenueId: 'ven_palacio_real_madrid',
      spaceName: 'Salón de Columnas',
    },
  },
  {
    keys: ['real monasterio de santa isabel', 'monasterio de santa isabel'],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_monasterio_santa_isabel',
      slug: 'real-monasterio-de-santa-isabel',
      name: 'Real Monasterio de Santa Isabel',
      ...MADRID,
      address: 'Calle de Santa Isabel, 46, 28012 Madrid',
    },
  },
  {
    keys: ['palacio real de el pardo', 'palacio de el pardo'],
    venue: {
      schemaVersion: 1,
      id: 'ven_palacio_real_el_pardo',
      slug: 'palacio-real-de-el-pardo',
      name: 'Palacio Real de El Pardo',
      ...MADRID,
      address: 'Calle de Manuel Alonso, s/n, 28048 Madrid',
    },
  },
  {
    keys: ['escuela superior de musica reina sofia'],
    venue: {
      schemaVersion: 1,
      id: 'ven_escuela_superior_musica_reina_sofia',
      slug: 'escuela-superior-musica-reina-sofia',
      name: 'Escuela Superior de Música Reina Sofía',
      ...MADRID,
      address: 'Calle de Requena, 1, 28013 Madrid',
      url: 'https://www.escuelasuperiordemusicareinasofia.es/',
    },
  },
  {
    keys: [
      'escuela superior de musica reina sofia auditorio sony',
      'auditorio sony escuela superior de musica reina sofia',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_escuela_superior_musica_reina_sofia_auditorio_sony',
      slug: 'escuela-superior-musica-reina-sofia-auditorio-sony',
      name: 'Escuela Superior de Música Reina Sofía — Auditorio Sony',
      ...MADRID,
      address: 'Calle de Requena, 1, 28013 Madrid',
      url: 'https://www.escuelasuperiordemusicareinasofia.es/auditorio-sony/',
      parentVenueId: 'ven_escuela_superior_musica_reina_sofia',
      spaceName: 'Auditorio Sony',
    },
  },
  {
    keys: [
      'conservatorio profesional de musica de getafe',
      'conservatorio de getafe',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_conservatorio_profesional_de_musica_de_getafe',
      slug: 'conservatorio-profesional-de-musica-de-getafe',
      name: 'Conservatorio Profesional de Música de Getafe',
      municipality: 'Getafe',
      area: 'nearby',
      address: 'Avenida de Arcas del Agua, 1, 28905 Getafe',
      url: 'https://getafe.es/placemarks/conservatorio-profesional-de-musica/',
    },
  },
  {
    keys: [
      'auditorio del conservatorio profesional de musica de getafe',
      'conservatorio profesional de musica de getafe auditorio',
      'conservatorio profesional de musica de getafe - auditorio',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_auditorio_del_conservatorio_profesional_de_musica_de_getafe',
      slug: 'auditorio-del-conservatorio-profesional-de-musica-de-getafe',
      name: 'Conservatorio Profesional de Música de Getafe — Auditorio',
      municipality: 'Getafe',
      area: 'nearby',
      address: 'Avenida de Arcas del Agua, 1, 28905 Getafe',
      url: 'https://getafe.es/placemarks/conservatorio-profesional-de-musica/',
      parentVenueId: 'ven_conservatorio_profesional_de_musica_de_getafe',
      spaceName: 'Auditorio',
    },
  },
  {
    keys: [
      'real conservatorio superior de musica de madrid',
      'real conservatorio superior de musica madrid',
      'rcsmm',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_rcsmm',
      slug: 'real-conservatorio-superior-musica-madrid',
      name: 'Real Conservatorio Superior de Música de Madrid',
      ...MADRID,
      address: 'Calle del Doctor Mata, 2, 28012 Madrid',
      url: 'https://rcsmm.eu/',
    },
  },
  {
    keys: ['real coliseo carlos iii'],
    venue: {
      schemaVersion: 1,
      id: 'ven_real_coliseo_carlos_iii',
      slug: 'real-coliseo-carlos-iii',
      name: 'Real Coliseo Carlos III',
      municipality: 'San Lorenzo de El Escorial',
      area: 'nearby',
      address: 'Calle Floridablanca, 20, 28200 San Lorenzo de El Escorial',
      url: 'https://www.comunidad.madrid/centros/real-coliseo-carlos-iii-san-lorenzo-escorial',
    },
  },
  {
    keys: ['basilica del real monasterio san lorenzo de el escorial'],
    venue: {
      schemaVersion: 1,
      id: 'ven_basilica_monasterio_san_lorenzo_escorial',
      slug: 'basilica-monasterio-san-lorenzo-escorial',
      name: 'Basílica del Real Monasterio de San Lorenzo de El Escorial',
      municipality: 'San Lorenzo de El Escorial',
      area: 'nearby',
      address: 'Avenida de Juan de Borbón y Battenberg, s/n, 28200 San Lorenzo de El Escorial',
      url: 'https://www.patrimonionacional.es/visita/real-monasterio-de-san-lorenzo-de-el-escorial/espacios/basilica',
    },
  },
  {
    keys: ['casa de cultura de san lorenzo de el escorial'],
    venue: {
      schemaVersion: 1,
      id: 'ven_casa_cultura_san_lorenzo_escorial',
      slug: 'casa-cultura-san-lorenzo-escorial',
      name: 'Casa de Cultura de San Lorenzo de El Escorial',
      municipality: 'San Lorenzo de El Escorial',
      area: 'nearby',
      address: 'Calle Floridablanca, 3, 28200 San Lorenzo de El Escorial',
      url: 'https://www.aytosanlorenzo.es/servicios/casa-de-cultura/',
    },
  },
  {
    keys: [
      'shigeru kawai center',
      'shigeru kawai center madrid',
      'shigerukawaicentermadrid',
      'shigeru kawai center de madrid',
      'eutherpe madrid',
      'eutherpemadrid',
      'eutherpe en shigeru kawai center madrid',
    ],
    venue: {
      schemaVersion: 1,
      id: 'ven_shigeru_kawai_center',
      slug: 'shigeru-kawai-center',
      name: 'Shigeru Kawai Center',
      ...MADRID,
      address: 'Plaza Francisco Morano, 3, 28005 Madrid',
      url: 'https://www.fundacioneutherpe.com/programacion-shigeru-kawai-madrid',
    },
  },
];

/**
 * Exact observed strings that only mean a known venue inside one source.
 * Generic hall names such as "Sala Principal" must never be global aliases.
 */
const SOURCE_VENUE_KEYS: Record<string, Record<string, string>> = {
  'fundacion-cultural-las-rozas': {
    'sala polivalente escuela de musica': 'ven_escuela_musica_joaquin_rodrigo_las_rozas_sala_polivalente',
  },
  'katarina-gurska': {
    'auditorio galileo': 'ven_md_fac_1921',
  },
  'ayto-san-lorenzo': {
    'casa de cultura': 'ven_casa_cultura_san_lorenzo_escorial',
  },
  condeduque: {
    auditorio: 'ven_condeduque_auditorio',
    // The ficha prints the bare hall name. "Teatro" is ambiguous outside this source.
    teatro: 'ven_condeduque_teatro',
  },
  'fundacion-juan-march': {
    'fundacion juan march madrid': 'ven_fundacion_juan_march_auditorio',
  },
  'teatro-zarzuela': {
    'auditorio de la fundacion juan march': 'ven_fundacion_juan_march_auditorio',
    'fundacion juan march': 'ven_fundacion_juan_march',
  },
  'fundacion-canal': {
    'auditorio mateo inurria 2': 'ven_auditorio_fundacion_canal',
    'fundacion canal': 'ven_auditorio_fundacion_canal',
  },
  'teatro-real': {
    'sala principal': 'ven_teatro_real',
    'sala principal real teatro de retiro': 'ven_real_teatro_retiro_sala_principal',
    'real teatro de retiro sala principal': 'ven_real_teatro_retiro_sala_principal',
    'hall real teatro de retiro': 'ven_real_teatro_retiro',
    'sala pacifico real teatro de retiro': 'ven_real_teatro_retiro_sala_pacifico',
    'real teatro de retiro sala pacifico': 'ven_real_teatro_retiro_sala_pacifico',
    'teatro de la abadia': 'ven_teatro_abadia',
  },
  'madrid-datos': {
    'jardin del bulevar de pena gorbea': 'ven_jardin_bulevar_pena_gorbea',
  },
  'teatros-canal': {
    'sala roja concha velasco': 'ven_teatros_canal_sala_roja',
    'sala roja': 'ven_teatros_canal_sala_roja',
    'sala verde': 'ven_teatros_canal_sala_verde',
    'sala negra': 'ven_teatros_canal_sala_negra',
    'sala de cristal': 'ven_teatros_canal_sala_cristal',
  },
  'circulo-bellas-artes': {
    'teatro fernando de rojas': 'ven_circulo_bellas_artes_teatro_fernando_de_rojas',
    'sala de columnas': 'ven_circulo_bellas_artes_sala_columnas',
  },
  cndm: {
    'auditorio nacional sinfonica madrid': 'ven_auditorio_nacional_sala_sinfonica',
    'auditorio nacional camara madrid': 'ven_auditorio_nacional_sala_camara',
    'teatro de la zarzuela madrid': 'ven_teatro_zarzuela',
    'ateneo de madrid catedra mayor': 'ven_ateneo_madrid',
    'museo reina sofia a400 madrid': 'ven_museo_reina_sofia_auditorio_400',
  },
  'fundacion-piu-mosso': {
    'centro cultural casa de vacas': 'ven_casa_vacas_retiro',
    'ateneo de madrid': 'ven_ateneo_madrid',
  },
  'real-academia-bellas-artes': {
    'salon de actos': 'ven_real_academia_bellas_artes_salon_actos',
  },
  'fundacion-eutherpe': {
    'eutherpe madrid': 'ven_shigeru_kawai_center',
    eutherpemadrid: 'ven_shigeru_kawai_center',
    'sala eutherpe madrid': 'ven_shigeru_kawai_center',
  },
  'madrid-a-tempo': {
    'ateneo de madrid': 'ven_ateneo_madrid',
    'centro cultural casa de vacas del parque del retiro madrid': 'ven_casa_vacas_retiro',
    'centro cultural casa de vacas del parque del retiro': 'ven_casa_vacas_retiro',
    'centro cultural casa de vacas parque del retiro madrid': 'ven_casa_vacas_retiro',
    'centro cultural casa de vacas parque del retiro': 'ven_casa_vacas_retiro',
    'casa de vacas del parque del retiro': 'ven_casa_vacas_retiro',
  },
  'patrimonio-nacional': {
    'capilla palacio real de madrid': 'ven_palacio_real_madrid_capilla_real',
    'palacio real de madrid capilla': 'ven_palacio_real_madrid_capilla_real',
    'salon de columnas palacio real de madrid': 'ven_palacio_real_madrid_salon_columnas',
    'palacio real de madrid salon de columnas': 'ven_palacio_real_madrid_salon_columnas',
  },
  'ateneo-madrid': {
    'catedra mayor': 'ven_ateneo_madrid',
    cacharreria: 'ven_ateneo_madrid',
    'la cacharreria': 'ven_ateneo_madrid',
    'sala la cacharreria': 'ven_ateneo_madrid',
    caharreria: 'ven_ateneo_madrid',
    'la caharreria': 'ven_ateneo_madrid',
    'sala la caharreria': 'ven_ateneo_madrid',
    'sala perez galdos': 'ven_ateneo_madrid',
    'sala ramon y cajal': 'ven_ateneo_madrid',
    'sala ciudad ubeda': 'ven_ateneo_madrid',
    'sala ciudad de ubeda': 'ven_ateneo_madrid',
    'sala laffon': 'ven_ateneo_madrid',
    'sala anselma': 'ven_ateneo_madrid',
    'cafe central ateneo': 'ven_ateneo_madrid',
  },
  'escuela-reina-sofia': {
    'auditorio sony madrid': 'ven_escuela_superior_musica_reina_sofia_auditorio_sony',
    'sala sinfonica auditorio nacional de musica': 'ven_auditorio_nacional_sala_sinfonica',
    'sala de camara auditorio nacional de musica': 'ven_auditorio_nacional_sala_camara',
  },
  rcsmm: {
    'auditorio del museo del prado': 'ven_museo_prado_auditorio',
  },
  'fundacion-mutua': {
    'auditorio mutua': 'ven_auditorio_mutua_madrilena',
    'fundacion albeniz': 'ven_escuela_superior_musica_reina_sofia_auditorio_sony',
    'teatro monumental calle atocha 65 28012 madrid': 'ven_teatro_monumental',
    'sala de camara auditorio nacional principe de vergara 146 28002 madrid': 'ven_auditorio_nacional_sala_camara',
    'auditorio del centro de cultura contemporanea condeduque c conde duque 11 28005 madrid': 'ven_condeduque_auditorio',
  },
};

/**
 * Madrid Datos `relation.@id` numeric facility ids that are the same physical
 * place as an already published (or seed) venue.
 * CondeDuque's cultural-centre id is intentionally absent: it is not the auditorium.
 * An unmapped official facility may still become a new venue (`kind: 'new'`).
 */
const SOURCE_FACILITY_VENUES: Record<string, Record<string, string>> = {
  'madrid-datos': {
    '1945': 'ven_casa_vacas_retiro',
    '5978923': 'ven_jardin_bulevar_pena_gorbea',
    '5977748': 'ven_parque_lineal_palomeras',
  },
};

const aliasIndex = new Map<string, KnownVenue>();
for (const known of KNOWN_VENUES) {
  for (const key of known.keys) {
    aliasIndex.set(normalizeText(key), known);
  }
  aliasIndex.set(normalizeText(known.venue.name), known);
}

export type VenueMatch =
  | { kind: 'catalog'; venue: Venue }
  | { kind: 'known'; venue: Venue }
  | { kind: 'new'; venue: Venue };

export type VenueMatchInput = {
  venueText?: string;
  sourceId?: string;
  facilityId?: string;
  /** Physical address observed on the source listing, when present. */
  address?: string;
  proposed?: ProposedVenueFacts;
};

export function matchVenue(
  venueTextOrInput: string | VenueMatchInput | undefined,
  catalog: Catalog,
  sourceId?: string,
): VenueMatch | undefined {
  const input = toInput(venueTextOrInput, sourceId);
  if (input.facilityId && input.sourceId) {
    const mapped = SOURCE_FACILITY_VENUES[input.sourceId]?.[input.facilityId];
    const fromFacility = mapped ? venueById(mapped, catalog) : undefined;
    if (fromFacility) return fromFacility;

    if (input.sourceId === 'madrid-datos') {
      const published = venueById(madridDatosFacilityVenueId(input.facilityId), catalog);
      if (published) return published;
    }
  }

  if (input.proposed && isSufficientProposedVenue(input.proposed)) {
    return matchProposedVenue(input.proposed, catalog);
  }

  for (const needle of venueNeedles(input)) {
    if (input.sourceId) {
      const mapped = SOURCE_VENUE_KEYS[input.sourceId]?.[needle];
      const fromSource = mapped ? venueById(mapped, catalog) : undefined;
      if (fromSource) return fromSource;
    }

    const exactCatalog = uniqueCatalogByName(needle, catalog);
    if (exactCatalog) return { kind: 'catalog', venue: exactCatalog };

    const known = aliasIndex.get(needle);
    if (known) {
      const existing = catalog.venues.find((venue) => venue.id === known.venue.id);
      if (existing) return { kind: 'catalog', venue: existing };
      return { kind: 'known', venue: known.venue };
    }
  }

  if (input.sourceId === 'madrid-datos' && input.facilityId && input.venueText) {
    const proposed = proposeMadridDatosVenue(input.facilityId, input.venueText, catalog, input.address);
    if (proposed) return { kind: 'new', venue: proposed };
  }

  return undefined;
}

/** Stable catalog id for a Madrid Datos municipal facility. */
export function madridDatosFacilityVenueId(facilityId: string): string {
  return makePrefixedId(ID_PREFIX.venue, 'md', 'fac', facilityId);
}

/**
 * Venue attached to a Candidate when the match is not already in the catalog.
 * Shared by `toCandidate` and harvest reconcile so creates stay identical.
 */
export function unpublishedMatchedVenue(
  match: VenueMatch | undefined,
  catalog: Catalog,
): Venue | undefined {
  if (!match) return undefined;
  if (catalog.venues.some((venue) => venue.id === match.venue.id)) return undefined;
  return match.venue;
}

/** Parent building that must exist before a child room can be published. */
export function unpublishedParentVenue(venue: Venue | undefined, catalog: Catalog): Venue | undefined {
  if (!venue?.parentVenueId) return undefined;
  if (catalog.venues.some((item) => item.id === venue.parentVenueId)) return undefined;
  const known = KNOWN_VENUES.find((item) => item.venue.id === venue.parentVenueId);
  return known?.venue;
}

export function isSufficientProposedVenue(
  proposed: ProposedVenueFacts | undefined,
): proposed is ProposedVenueFacts & { municipality: string; area: NonNullable<ProposedVenueFacts['area']> } {
  if (!proposed) return false;
  if (!proposed.name.trim()) return false;
  if (!proposed.municipality?.trim() || !proposed.area) return false;
  const madrid = isMadridMunicipality(proposed.municipality);
  if (madrid && proposed.area !== 'madrid') return false;
  if (!madrid && proposed.area === 'madrid') return false;
  return true;
}

/** A new root venue needs a physical address. Existing catalog matches do not. */
export function hasSufficientNewVenueLocation(proposed: ProposedVenueFacts | undefined): boolean {
  return Boolean(proposed?.address?.trim());
}

/**
 * Official municipal installation that is not yet in the catalog.
 * Identity is the facility id. Name comes from `event-location` (district
 * suffix stripped). municipality/area are inherent to this City of Madrid
 * source. A new root is only proposed when the listing already carries a
 * physical address; existing catalog venues are resolved by facility id
 * without requiring the observation to repeat it.
 */
export function proposeMadridDatosVenue(
  facilityId: string,
  venueText: string,
  catalog: Catalog,
  address?: string,
): Venue | undefined {
  if (!/^\d+$/.test(facilityId)) return undefined;
  const name = stripTrailingParenthetical(venueText);
  if (!name) return undefined;
  const location = address?.trim();
  if (!location) return undefined;
  const id = madridDatosFacilityVenueId(facilityId);
  const slug = madridDatosFacilitySlug(name, facilityId, id, catalog);
  if (!slug) return undefined;
  return {
    schemaVersion: 1,
    id,
    slug,
    name,
    municipality: 'Madrid',
    area: 'madrid',
    address: location,
  };
}

/**
 * Human-readable address from Madrid Datos listing `address.area`.
 * Uses the official street/number/postal fields; does not geocode or invent.
 */
export function formatMadridDatosAddress(input: {
  streetAddress?: string;
  postalCode?: string;
  locality?: string;
}): string | undefined {
  const street = formatMadridDatosStreet(input.streetAddress);
  if (!street) return undefined;
  const postal = input.postalCode?.trim();
  const locality = formatMadridDatosLocality(input.locality);
  const tail = [postal, locality].filter(Boolean).join(' ');
  return tail ? `${street}, ${tail}` : street;
}

function formatMadridDatosStreet(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/\s+/g, ' ');
  if (!value) return undefined;
  const match = /^(.*?)(?:\s+(\d+(?:\s*[-–]\s*\d+)?|S\/?N))$/i.exec(value);
  const streetPart = (match?.[1] ?? value).trim();
  const numberPart = match?.[2];
  const street = titleCaseMadridDatosStreet(streetPart);
  if (!street) return undefined;
  if (!numberPart) return street;
  const number = /^s\/?n$/i.test(numberPart.replace(/\s+/g, '')) ? 's/n' : numberPart.replace(/\s+/g, '');
  return `${street}, ${number}`;
}

function titleCaseMadridDatosStreet(value: string): string {
  return value
    .split(/\s+/u)
    .filter(Boolean)
    .map((part, index) => {
      const lower = part.toLocaleLowerCase('es');
      if (index === 0) return STREET_TYPE_LABEL[lower] ?? capitalizeMadridDatosWord(part);
      if (SMALL_STREET_WORDS.has(lower)) return lower;
      return capitalizeMadridDatosWord(part);
    })
    .join(' ');
}

const STREET_TYPE_LABEL: Record<string, string> = {
  calle: 'Calle',
  avenida: 'Avenida',
  plaza: 'Plaza',
  paseo: 'Paseo',
  glorieta: 'Glorieta',
  ronda: 'Ronda',
  carretera: 'Carretera',
  camino: 'Camino',
  travesia: 'Travesía',
  'travesía': 'Travesía',
};

const SMALL_STREET_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y']);

function capitalizeMadridDatosWord(value: string): string {
  const lower = value.toLocaleLowerCase('es');
  return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
}

function formatMadridDatosLocality(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (isMadridMunicipality(value) || value.toLocaleUpperCase('es') === 'MADRID') return 'Madrid';
  return titleCaseMadridDatosStreet(value);
}

function madridDatosFacilitySlug(
  name: string,
  facilityId: string,
  venueId: string,
  catalog: Catalog,
): string | undefined {
  const preferred = toSlug(name);
  const withFacility = toSlug(`${name} ${facilityId}`);
  const fallback = toSlug(`md fac ${facilityId}`);
  for (const slug of [preferred, withFacility, fallback]) {
    if (!slug || slug === 'evento') continue;
    const taken = catalog.venues.some((venue) => venue.slug === slug && venue.id !== venueId);
    if (!taken) return slug;
  }
  return undefined;
}

function matchProposedVenue(proposed: ProposedVenueFacts, catalog: Catalog): VenueMatch | undefined {
  const needle = normalizeText(proposed.name);
  const named = catalog.venues.filter((venue) => normalizeText(venue.name) === needle);
  const located = proposed.municipality
    ? named.filter((venue) => normalizeText(venue.municipality) === normalizeText(proposed.municipality!))
    : named;

  const resolved = uniqueProposedCatalogMatch(located, proposed);
  if (resolved === 'ambiguous') return undefined;
  if (resolved) return { kind: 'catalog', venue: resolved };

  const known = aliasIndex.get(needle);
  if (known && knownVenueCompatible(known, proposed)) {
    const existing = catalog.venues.find((venue) => venue.id === known.venue.id);
    if (existing) return { kind: 'catalog', venue: existing };
    return { kind: 'known', venue: known.venue };
  }

  const created = proposeDiscoveryVenue(proposed, catalog);
  return created ? { kind: 'new', venue: created } : undefined;
}

/**
 * One catalog venue for these facts, or `ambiguous` when several remain
 * indistinguishable. `undefined` means none of these candidates fit, so a
 * new venue may be created.
 */
function uniqueProposedCatalogMatch(
  candidates: readonly Venue[],
  proposed: ProposedVenueFacts,
): Venue | 'ambiguous' | undefined {
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];
  if (!proposed.address) return 'ambiguous';

  const byAddress = candidates.filter(
    (venue) => venue.address && normalizeText(venue.address) === normalizeText(proposed.address!),
  );
  if (byAddress.length === 1) return byAddress[0];
  if (byAddress.length > 1) return 'ambiguous';
  if (candidates.some((venue) => !venue.address)) return 'ambiguous';
  return undefined;
}

function knownVenueCompatible(known: KnownVenue, proposed: ProposedVenueFacts): boolean {
  if (!proposed.municipality) return true;
  return normalizeText(known.venue.municipality) === normalizeText(proposed.municipality);
}

/**
 * Discovery venue not yet in the catalog. Identity is the observed name;
 * there is no fuzzy match. A new root needs municipality/area and a
 * physical address; existing catalog venues may resolve without one.
 */
export function proposeDiscoveryVenue(proposed: ProposedVenueFacts, catalog: Catalog): Venue | undefined {
  if (!isSufficientProposedVenue(proposed) || !proposed.municipality || !proposed.area) return undefined;
  if (!hasSufficientNewVenueLocation(proposed)) return undefined;
  const usedIds = new Set(catalog.venues.map((venue) => venue.id));
  const usedSlugs = new Set(catalog.venues.map((venue) => venue.slug));
  const id = uniqueId(venueIdFor(proposed.name), usedIds);
  const slug = uniqueSlug(proposed.name, usedSlugs);
  if (!slug || slug === 'evento') return undefined;
  const venue: Venue = {
    schemaVersion: 1,
    id,
    slug,
    name: proposed.name.trim(),
    municipality: proposed.municipality.trim(),
    area: proposed.area,
    address: proposed.address!.trim(),
  };
  if (proposed.url) venue.url = proposed.url;
  return venue;
}

function toInput(venueTextOrInput: string | VenueMatchInput | undefined, sourceId?: string): VenueMatchInput {
  if (typeof venueTextOrInput === 'string' || venueTextOrInput === undefined) {
    return { venueText: venueTextOrInput, sourceId };
  }
  return {
    venueText: venueTextOrInput.venueText,
    sourceId: venueTextOrInput.sourceId ?? sourceId,
    facilityId: venueTextOrInput.facilityId,
    address: venueTextOrInput.address,
    proposed: venueTextOrInput.proposed,
  };
}

function venueNeedles(input: VenueMatchInput): string[] {
  const primary = input.venueText ? normalizeText(input.venueText) : '';
  if (!primary) return [];
  const needles = [primary];
  if (input.sourceId === 'madrid-datos' && input.venueText) {
    const stripped = stripTrailingParenthetical(input.venueText);
    const extra = normalizeText(stripped);
    if (extra && extra !== primary) needles.push(extra);
  }
  return needles;
}

/** Madrid Datos appends `(District)` to installation names. Not a fuzzy match. */
export function stripTrailingParenthetical(value: string): string {
  return value.replace(/\s*\([^)]*\)\s*$/u, '').trim();
}

function uniqueCatalogByName(needle: string, catalog: Catalog): Venue | undefined {
  const matches = catalog.venues.filter((venue) => normalizeText(venue.name) === needle);
  return matches.length === 1 ? matches[0] : undefined;
}

function venueById(id: string, catalog: Catalog): VenueMatch | undefined {
  const existing = catalog.venues.find((venue) => venue.id === id);
  if (existing) return { kind: 'catalog', venue: existing };
  const known = KNOWN_VENUES.find((item) => item.venue.id === id);
  if (known) return { kind: 'known', venue: known.venue };
  return undefined;
}
