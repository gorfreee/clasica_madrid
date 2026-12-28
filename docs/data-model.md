# Modelo de datos v1

Los datos canónicos viven en `data/`. Un fichero JSON por entidad, llamado `{id}.json`. El catálogo vacío es válido. Los schemas Zod en `src/lib/schemas` son el contrato ejecutable; este documento resume el modelo, no duplica cada constraint.

## Entidades

| Carpeta | Prefijo de ID | Qué es |
|---|---|---|
| `data/events/` | `evt_` | Evento musical (puede tener varias representaciones) |
| `data/venues/` | `ven_` | Lugar |
| `data/organizers/` | `org_` | Organizador |
| `data/series/` | `ser_` | Festival, ciclo, temporada o serie |
| `data/sources/` | `src_` | Fuente reutilizable (sitio, agregador, etc.) |

Intérpretes, compositores y obras **no** son entidades propias en v1: van embebidos en el evento. Así se puede publicar sin un catálogo previo de repertorio, y más adelante se pueden promover a entidades si hace falta.

## Identificadores y slugs

- IDs estables, ASCII, con prefijo: `evt_carmen_2026`.
- El nombre del fichero debe coincidir con el ID: `evt_carmen_2026.json`.
- `slug` en kebab-case, único dentro de su colección. Una vez publicado un evento o un lugar, su slug es permanente. El ID tampoco cambia. No se renombra un slug ya publicado. `slugAliases` es opcional y limitado a **eventos**: slugs históricos retirados al consolidar un duplicado, que siguen resolviendo a la ficha canónica. Cada alias es único en la colección y no sustituye a `slug`. Venue no tiene `slugAliases`; los slugs públicos ya publicados, incluidos los de Madrid Datos con facility id (`centrocentro-6013703`, etc.), se conservan. Un alta nueva de Madrid Datos usa slug derivado del nombre y sólo añade el facility id si hay colisión.

## Evento

Campos principales:

- `schemaVersion`: `1`
- `id`, `slug`, `title`
- `slugAliases` (opcional): slugs históricos que siguen resolviendo a este evento
- `status`: `scheduled` | `cancelled` | `postponed`
- `venueId` (obligatorio)
- `organizerIds` (puede ser `[]`)
- `seriesId` (o `null`)
- `occurrences[]`: `{ id, date, time, status }`
  - `date` en `YYYY-MM-DD` (calendario real)
  - `time` en `HH:mm` (zona `Europe/Madrid`) o `null` si se desconoce
  - `status`: `scheduled` | `cancelled`
- `performers[]`: `{ name, role? }` (`orchestra`, `choir`, `ensemble`, `conductor`, `soloist`, `other`)
- `composers[]`: `{ name }`
- `works[]`: `{ title, composerName? }` (opcional, puede ir vacío)
- `eras[]`, `formats[]` (taxonomías; pueden ir vacíos si aún no hay clasificación)
- `kind`: contexto del espacio, no ranking de calidad. `established` | `alternative`. Todo evento publicable tiene exactamente uno.
- `access`: `free` | `paid` | `unknown` (sin precios)
- `manualTicketing` (opcional): `{ checkedAt, soldOut? }`, sólo para condiciones de acceso confirmadas directamente por la organización. La ingestión conserva `access` mientras exista esta verificación; se revisa manualmente si cambian las condiciones. `soldOut: true` indica que todas las funciones del calendario confirmado están agotadas; se omite si cambia el calendario. La ficha muestra el aviso atribuido a la organización mientras el evento siga programado y tenga funciones futuras. No es disponibilidad en tiempo real ni altera el estado del evento.
- `citations[]`: al menos una. `{ sourceId, url, checkedAt, externalId? }`
- `primarySourceId`: debe estar en `citations`
- `lastVerifiedAt`: `YYYY-MM-DD`, no anterior a ningún `checkedAt`

Un evento no puede publicarse sin procedencia. Si está `cancelled`, todas las representaciones deben estarlo.

El JSON-LD genera un `MusicEvent` por representación según el estado. `scheduled` corresponde a `EventScheduled`, `cancelled` a `EventCancelled` y `postponed` a `EventPostponed`. El marcado se calcula en cada build con el reloj de Madrid. Mientras quede una fecha futura o una función de hoy cuya hora aún no haya pasado o se desconozca, se incluyen las funciones programadas que cumplan ese criterio y se conservan las fechas originales de las canceladas o aplazadas. Cuando pasan todas las fechas, la ficha conserva `BreadcrumbList`. Cada obra del catálogo se publica como `MusicComposition`, con compositor cuando figura en la propia obra.

`citations[].url` acredita la procedencia, pero no distingue una ficha informativa de una página para obtener entradas. Por eso `buildMusicEventJsonLd()` omite `offers`: ni una fuente oficial, ni el dominio o la ruta de su URL, ni `access: paid` acreditan ticketing. Se mantiene `isAccessibleForFree: true` para `free`, `false` para `paid` y se omite para `unknown`. Una futura oferta requerirá una URL de entradas explícita y verificada en el modelo, conforme a los [requisitos de `offers.url` de Google](https://developers.google.com/search/docs/appearance/structured-data/event#offers-url).

La existencia de una ficha, su indexación y su elegibilidad para la experiencia Event de Google son decisiones distintas. El modelo actual no recoge restricciones explícitas de invitación o membresía, ni si participantes y público son principalmente menores en un recinto escolar. `kind`, el nombre del lugar y el tipo de fuente no bastan para decidirlo. La exclusión del marcado para esos casos queda pendiente de una señal fiable; esta limitación no modifica las páginas públicas ni su indexación. Véanse las [directrices de contenido de Google Event](https://developers.google.com/search/docs/appearance/structured-data/event#content-guidelines).

### Ciclo de indexación de las fichas

- La ficha de cada evento publicado se genera en su URL permanente y responde con HTTP 200, también como archivo o si está pendiente de completar.
- El sitemap incluye la URL canónica cuando hay al menos una obra, un intérprete o un compositor y el evento está programado con alguna función programada hoy o más adelante. El día se calcula en `Europe/Madrid`. La ficha sale del sitemap al pasar el último día de función.
- La ficha con datos musicales puede seguir indexándose durante los 30 días naturales posteriores a la última función programada. Las funciones canceladas de un evento programado no prolongan ese plazo. Para un evento cancelado o aplazado, el aviso puede indexarse hasta 30 días después de su última fecha original y queda fuera del sitemap.
- Las fichas que superan ese plazo y las que tienen vacíos los tres campos musicales llevan `noindex, follow`. Completar cualquiera de los tres campos permite recuperar la elegibilidad si la fecha y el estado cumplen las reglas. Cada despliegue estático aplica la política con las fechas del build.

La lógica está en [event-seo.ts](../src/lib/presentation/event-seo.ts) y el análisis del plazo en [seo-recovery.md](seo-recovery.md#event-sitemap-and-indexation-lifecycle).

Una misma entidad `Event` solo agrupa `occurrences` cuando comparten los atributos musicales y contextuales esenciales. Cuando lugar, programa, reparto relevante o condiciones cambian sustancialmente, se consideran eventos separados. `Occurrence` permanece simple (`id`, `date`, `time`, `status`): no hay overrides por función. Varias funciones de una ópera o un programa repetido en las mismas condiciones son **un** evento. La agenda aplana esas representaciones en filas cronológicas.

## Lugar

- `municipality`: texto libre (p. ej. `Madrid`, `Alcobendas`)
- `area`: `madrid` (municipio de Madrid) o `nearby` (municipio próximo integrado en la experiencia)
- `address` opcional en el schema (una sala hija puede heredarla del padre). Todo venue publicado debe tener **dirección efectiva**: la del lugar principal, o la propia si el padre no la declara. Sin ella, la validación del catálogo falla (`missing-venue-address`).
- `url` opcional
- `summary` y `transit` opcionales: notas editoriales sobre la programación, las salas, el acceso y el transporte público del lugar. Las fichas de sala solo muestran las notas que declaran. Consulta las [fuentes de las notas](venue-visitor-sources.md) al actualizarlas.
- `parentVenueId` y `spaceName` opcionales: relacionan una **sala o espacio interno** con su **lugar principal** (edificio o institución física)

### Lugar principal y sala

Un `Venue` puede ser:

- **lugar principal**: el edificio o institución que el público identifica como lugar (`Auditorio Nacional de Música`, `Círculo de Bellas Artes`). No tiene `parentVenueId`.
- **sala / espacio interno**: un recinto dentro de ese lugar (`Sala Sinfónica`). Conserva su propio `id` y `slug` publicados, y declara de forma explícita:
  - `parentVenueId`: el ID del lugar principal, que debe existir en el catálogo
  - `spaceName`: el nombre útil de la sala (`Sala Sinfónica`)

Los dos campos van juntos. La jerarquía es de un solo nivel: una sala no tiene a su vez salas hijas. No se infiere el parentesco partiendo el `name` por `—` en runtime.

`Event.venueId` apunta al venue más específico conocido. Un concierto en la Sala Sinfónica sigue teniendo `venueId: ven_auditorio_nacional_sala_sinfonica`. No se colapsa al padre.

La presentación pública agrupa por el lugar principal:

- la **agenda** muestra sólo el nombre del padre y enlaza a su página
- el filtro **Lugar** ofrece una opción por padre; filtrar incluye eventos del padre y de todas sus salas
- `/lugares` lista una entrada por padre; la programación futura se agrega a ese padre
- la página del padre reúne los conciertos propios y de sus salas
- la **ficha del evento** muestra el lugar principal y, aparte, la sala cuando existe; si el evento apunta a un venue sin sala, no hay campo «Sala»

Los IDs y slugs publicados, incluidos los de las salas hijas, siguen siendo permanentes. Las páginas `/lugares/{slug}` de las salas históricas permanecen; no se promocionan en el índice.

No hay lista cerrada de municipios del área metropolitana. Si `municipality` es Madrid, `area` debe ser `madrid`, y al revés.

## Fuente

La entidad `sources/` describe el origen (nombre, tipo, URL de la sede). Cada evento cita una página concreta:

- `official`: web o canal del organizador, espacio o institución
- `aggregator`: agenda de terceros
- `secondary`: prensa, redes, mención indirecta

`citations[].url` es la página que respalda ese evento. `checkedAt` es cuándo se comprobó. `externalId` es opcional: el identificador estable del evento en la fuente original cuando exista (texto no vacío). No vive a nivel de `Event`.

## Taxonomías

Valores canónicos: `src/lib/schemas/taxonomies.ts`. Etiquetas en español: capa de presentación.

**Contexto (`kind`)** — describe el circuito en el que se celebra el evento, no la calidad, la profesionalidad ni la source. Dos valores excluyentes; todo evento publicable tiene exactamente uno:

- `established` («Circuito habitual»): espacio del circuito habitual de programación musical, concertística, escénica o cultural profesional (auditorios, teatros, salas equivalentes)
- `alternative` («Alternativo»): fuera de ese circuito (iglesias, colegios, universidades, centros cívicos, parques, salas multiusos y similares)

Un coro parroquial o un concierto ocasional en una iglesia es `alternative` aunque los intérpretes sean profesionales. La temporada de un auditorio o un teatro de ese circuito es `established` aunque el programa no sea clásico (`kind` no decide eligibility).

## Cómo añadir un evento

1. Crea o reutiliza venue, organizer, series y source en sus carpetas.
2. Añade `data/events/{id}.json` con al menos una representación y una citación.
3. Ejecuta `npm run validate`.

Harvesting: [`docs/ingestion.md`](ingestion.md). Evolución restante: [`docs/ingestion-v3-plan.md`](ingestion-v3-plan.md). Elegibilidad y enrichment: [`docs/classification-policy.md`](classification-policy.md) (no es un campo del schema `Event`).

No inventes eventos de producción. Los ejemplos de tests están en `tests/`, no en `data/`.

## Histórico

Los eventos pasados se conservan. La agenda lista presente y futuro (y el navegador oculta representaciones que ya hayan pasado desde el último build, en zona `Europe/Madrid`). Cada evento canónico tiene una página pública `/eventos/{slug}` que permanece tras haber pasado.

Cada lugar publicado tiene una página `/lugares/{slug}` aunque ya no tenga representaciones futuras. El índice `/lugares` incluye los lugares principales publicados, tengan o no programación próxima; los que tienen conciertos futuros aparecen primero. Las salas hijas conservan ficha propia y no se promocionan en el índice.
