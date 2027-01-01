import { findKnownComposersInText, matchComposer, stripTrailingBiographicalYears } from '../knowledge/composers.ts';
import { decodeHtmlEntities } from '../html.ts';
import type { ObservedFacts } from '../observed.ts';
import type { Eligibility } from './golden-case.ts';
import { isOperaCategory, titleIdentifiesOperaEvent } from './opera.ts';
import {
  eligibilityTextFields, fieldFolded, foldName, hasPhrase, hasWord,
  identityHaystack, isBiographicalClause, narrativeClauses, popularSongbookRepertoire,
} from './text.ts';
import type { Resolution } from './types.ts';

/** Deterministic mix: classical identity + excluded identity, no substantial classical block. */
export const CLASSICAL_AND_NONCLASSICAL_COPRINCIPAL_RULE_ID =
  'classical-and-nonclassical-coprincipal' as const;

type Exclusion = {
  ruleId: string;
  evidence: string[];
  /** The event identity is this activity even if classical names appear. */
  overridesClassical: boolean;
  /** Strong non-classical identity that may share the bill with classical. */
  coprincipal: boolean;
};

type Inclusion = {
  ruleId: string;
  evidence: string[];
};

export function resolveEligibility(facts: ObservedFacts): Resolution<Eligibility> {
  const haystack = identityHaystack(facts);
  const exclusions = collectExclusions(facts, haystack);
  const inclusions = collectInclusions(facts, haystack);
  const overriding = exclusions.filter((item) => item.overridesClassical);
  if (overriding.length > 0) {
    return resolution('exclude', 'rule', overriding[0]!.ruleId, flattenEvidence(overriding));
  }

  const coprincipal = exclusions.filter((item) => item.coprincipal);
  if (coprincipal.length > 0) {
    if (inclusions.length > 0 && hasSubstantialClassicalBlock(facts)) {
      return resolution(
        'include',
        inclusions[0]!.ruleId.startsWith('known-') ? 'knowledge' : 'rule',
        'mixed-program-classical-block',
        [...flattenEvidence(inclusions), ...classicalProgrammeEvidence(facts), ...flattenEvidence(coprincipal)],
      );
    }
    return resolution(
      'uncertain',
      'rule',
      CLASSICAL_AND_NONCLASSICAL_COPRINCIPAL_RULE_ID,
      [...flattenEvidence(inclusions), ...classicalProgrammeEvidence(facts), ...flattenEvidence(coprincipal)],
    );
  }

  const hardExclude = exclusions.filter((item) => !item.overridesClassical && !item.coprincipal);
  if (hardExclude.length > 0 && inclusions.length > 0) {
    if (hasSubstantialClassicalBlock(facts)) {
      return resolution(
        'include',
        inclusions[0]!.ruleId.startsWith('known-') ? 'knowledge' : 'rule',
        'mixed-program-classical-block',
        [...flattenEvidence(inclusions), ...classicalProgrammeEvidence(facts), ...flattenEvidence(hardExclude)],
      );
    }
    const principalRepertoire = hardExclude.filter((item) =>
      item.ruleId === 'film-music-identity' || item.ruleId === 'popular-music-identity');
    if (principalRepertoire.length) {
      return resolution('exclude', 'rule', principalRepertoire[0]!.ruleId, flattenEvidence(principalRepertoire));
    }
    return resolution('uncertain', 'rule', CLASSICAL_AND_NONCLASSICAL_COPRINCIPAL_RULE_ID,
      [...flattenEvidence(inclusions), ...flattenEvidence(hardExclude)]);
  }
  if (hardExclude.length > 0) {
    return resolution('exclude', 'rule', hardExclude[0]!.ruleId, flattenEvidence(hardExclude));
  }

  if (inclusions.length > 0) {
    return resolution('include', inclusions[0]!.ruleId.startsWith('known-') ? 'knowledge' : 'rule', inclusions[0]!.ruleId, flattenEvidence(inclusions));
  }

  return resolution('uncertain', 'fallback', 'insufficient-evidence', [
    'no hay evidencia musical suficientemente fuerte para include ni una exclusión determinista',
  ]);
}

function collectExclusions(facts: ObservedFacts, haystack: string): Exclusion[] {
  const found: Exclusion[] = [];
  const category = fieldFolded(facts.categoryText);
  const title = fieldFolded(facts.title);

  const dj = djIdentity(facts, haystack);
  if (dj) found.push(dj);

  if (hasPhrase(haystack, 'red bull')) {
    found.push(exclusion('crossover-brand', ['red bull'], true));
  }

  const jazz = jazzIdentity(facts, category, title, haystack);
  if (jazz) found.push(jazz);

  const flamenco = flamencoIdentity(facts, category, title, haystack);
  if (flamenco) found.push(flamenco);

  const dance = danceIdentity(facts, category, title);
  if (dance) found.push(dance);

  // Theatrical musicals are not classical concerts simply because a festival,
  // producer or the score uses classical vocabulary (aria, chorus, etc.).
  // Match an explicit genre label, not a generic "espectáculo musical".
  const genreCategory = foldName(category);
  if (/(?:[,:(–—-]\s*|\s+)el musical\)?$/.test(title) ||
      /^(?:musical|musicales)$/.test(genreCategory) ||
      (genreCategory === 'teatro musical' && !(
        titleIdentifiesOperaEvent(title) || titleNamesZarzuela(title) ||
        hasUnequivocalLyricProgramme(eventProgrammeText(facts)) ||
        (hasIndependentLiveMusicalPerformance(facts) && hasSubstantialClassicalBlock(facts)) ||
        hasNarratedClassicalConcert(facts) ||
        (hasConcertOrRecitalWord(title) && facts.performers.some(isLiveMusicalPerformer) &&
          knownClassicalNames(facts).length > 0)
      ))) {
    found.push(exclusion('musical-theatre-identity', [facts.categoryText ?? '', facts.title], true));
  }

  const cinema = cinemaIdentity(facts, haystack);
  if (cinema) found.push(cinema);

  const workshop = workshopIdentity(facts, category);
  if (workshop) found.push(workshop);

  const participatory = participatoryActivity(facts, title, haystack);
  if (participatory) found.push(participatory);

  const film = filmMusicIdentity(facts);
  if (film) found.push(film);

  const pop = popularMusicIdentity(facts);
  if (pop) found.push(pop);

  return found;
}

function collectInclusions(facts: ObservedFacts, haystack: string): Inclusion[] {
  const found: Inclusion[] = [];
  const known = knownClassicalNames(facts);
  if (known.length > 0) {
    found.push({
      ruleId: 'known-classical-composer',
      evidence: known,
    });
  }

  const category = fieldFolded(facts.categoryText);
  const title = fieldFolded(facts.title);
  if (isOperaCategory(category) || titleIdentifiesOperaEvent(title)) {
    found.push({ ruleId: 'opera-event', evidence: [facts.categoryText ?? facts.title] });
  }
  if (hasWord(category, 'lirica') && !hasWord(category, 'taller')) {
    found.push({ ruleId: 'lyric-theatre-event', evidence: [facts.categoryText ?? ''] });
  }
  if (hasWord(category, 'zarzuela') || titleNamesZarzuela(title)) {
    found.push({ ruleId: 'zarzuela-event', evidence: [facts.categoryText ?? facts.title] });
  }
  if (organConcertInclusion(facts, haystack)) {
    found.push({ ruleId: 'organ-concert', evidence: ['concierto o recital de órgano'] });
  }
  if (hasClassicalVocalEnsembleAnchor(facts)) {
    found.push({
      ruleId: 'classical-vocal-ensemble',
      evidence: classicalVocalEnsembleEvidence(facts),
    });
  }
  const explicitClassical = explicitClassicalConcertDeclaration(facts);
  if (explicitClassical) found.push(explicitClassical);
  if (describedClassicalPerformance(facts, haystack) && known.length === 0) {
    found.push({
      ruleId: 'described-classical-repertoire',
      evidence: [facts.description ?? facts.programText ?? facts.title],
    });
  }
  if (academicContemporary(facts, haystack) && known.length === 0) {
    found.push({
      ruleId: 'academic-contemporary',
      evidence: [facts.categoryText ?? facts.description ?? facts.title],
    });
  }
  const seriesConcert = classicalConcertSeries(facts, haystack);
  if (seriesConcert) found.push(seriesConcert);
  return found;
}

function djIdentity(facts: ObservedFacts, haystack: string): Exclusion | undefined {
  const hits: string[] = [];
  if (hasWord(fieldFolded(facts.title), 'dj')) hits.push(facts.title);
  for (const performer of facts.performers) {
    if (hasWord(fieldFolded(performer.name), 'dj')) hits.push(performer.name);
  }
  if (hasWord(haystack, 'dj') && hits.length === 0) hits.push('dj');
  if (hits.length === 0) return undefined;
  return exclusion('dj-identity', hits, true);
}

function jazzIdentity(
  facts: ObservedFacts,
  category: string,
  title: string,
  haystack: string,
): Exclusion | undefined {
  const series = fieldFolded(facts.seriesText);
  if (
    hasWord(category, 'jazz') ||
    hasPhrase(category, 'jazz en el auditorio') ||
    hasWord(series, 'jazz') ||
    hasPhrase(series, 'jazz en el auditorio')
  ) {
    return exclusion('jazz-identity', [facts.categoryText ?? facts.seriesText ?? ''], true);
  }
  if (namedJazzClubCycle(category, series, title)) {
    return exclusion('jazz-identity', [facts.categoryText ?? facts.seriesText ?? facts.title], false);
  }
  if (hasWord(title, 'jazz')) {
    return exclusion('jazz-identity', [facts.title], true);
  }
  for (const performer of facts.performers) {
    if (hasWord(fieldFolded(performer.name), 'jazz')) {
      return exclusion('jazz-identity', [performer.name], true);
    }
  }
  if (hasPhrase(haystack, 'miles davis')) {
    return exclusion('jazz-identity', ['Miles Davis'], true);
  }

  const body = `${fieldFolded(facts.description)} ${fieldFolded(facts.programText)}`.trim();
  if (explicitJazzConcertIdentity(body)) {
    return exclusion('jazz-identity', ['jazz'], true);
  }
  if (hasWord(body, 'jazz')) {
    // Explicit standards/songbook repertoire has its own mixed-programme
    // gate below; a secondary bare "jazz" must not dilute it to uncertain.
    if (songbookRepertoireEvidence(facts).length) return undefined;
    return exclusion('jazz-identity', ['jazz'], false, true);
  }
  return undefined;
}

function explicitJazzConcertIdentity(body: string): boolean {
  return (
    hasPhrase(body, 'concierto de jazz') ||
    hasPhrase(body, 'ciclo de jazz') ||
    hasPhrase(body, 'recital de jazz') ||
    hasPhrase(body, 'jazz en el auditorio')
  );
}

/**
 * Named jazz-club programming (Café Central / Ateneo-Café Central), not a
 * footer mention of the building. Title, official category or series only.
 * Hard exclude unless a substantial classical block of THIS event exists.
 */
function namedJazzClubCycle(category: string, series: string, title: string): boolean {
  return (
    hasPhrase(category, 'cafe central') ||
    hasPhrase(series, 'cafe central') ||
    hasPhrase(title, 'cafe central') ||
    hasPhrase(category, 'ateneo-cafe central') ||
    hasPhrase(series, 'ateneo-cafe central')
  );
}

function flamencoIdentity(
  facts: ObservedFacts,
  category: string,
  title: string,
  haystack: string,
): Exclusion | undefined {
  if (!hasMusicalFlamencoIdentity(facts, haystack)) return undefined;

  const titleOrCategory =
    /flamenc/.test(category) ||
    /flamenc/.test(title) ||
    hasPhrase(title, 'paco de lucia') ||
    hasPhrase(category, 'andalucia flamenca') ||
    hasPhrase(title, 'zambomba') ||
    hasPhrase(category, 'zambomba');
  if (titleOrCategory) {
    return exclusion('flamenco-identity', [facts.categoryText ?? facts.title], true);
  }
  const classicalCue =
    /barroc/.test(haystack) ||
    hasWord(haystack, 'opera') ||
    hasWord(haystack, 'zarzuela') ||
    knownClassicalNames(facts).length > 0;
  return exclusion('flamenco-identity', ['flamenco'], false, classicalCue);
}

/**
 * Musical flamenco (cante, palos, Paco de Lucía, zambomba, etc.), not Flemish /
 * franco-flemish Renaissance vocabulary such as "compositores flamencos del
 * Códice de Chigi".
 */
function hasMusicalFlamencoIdentity(facts: ObservedFacts, haystack: string): boolean {
  if (hasPhrase(haystack, 'paco de lucia')) return true;
  // "Zambomba" is also the literal Christmas instrument; by itself it is not
  // sufficient evidence of flamenco (e.g. a choral-symphonic carol concert).
  if (hasPhrase(haystack, 'zambomba') && /flamenc/.test(haystack)) return true;
  if (hasPhrase(haystack, 'jovenes flamencos') || hasPhrase(haystack, 'joven flamenco')) return true;
  if (hasPhrase(haystack, 'guitarra flamenca')) return true;
  if (hasPhrase(haystack, 'cante flamenco') || hasPhrase(haystack, 'baile flamenco')) return true;
  if (hasPhrase(haystack, 'recital de flamenco') || hasPhrase(haystack, 'concierto de flamenco')) {
    return true;
  }
  if (hasPhrase(haystack, 'gala de flamenco') || hasPhrase(haystack, 'gala flamenca')) return true;
  if (hasPhrase(haystack, 'espectaculo de flamenco') || hasPhrase(haystack, 'noche flamenca')) {
    return true;
  }
  if (hasFlamencoPalo(haystack)) return true;
  if (
    facts.performers.some(
      (item) =>
        /flamenc/.test(fieldFolded(item.roleText)) || hasWord(fieldFolded(item.roleText), 'cante'),
    )
  ) {
    return true;
  }

  if (!/flamenc/.test(haystack)) return false;
  return flamencoTokenRemainsAfterFlemishGuards(haystack);
}

const FLEMISH_SCHOOL_PATTERNS: RegExp[] = [
  /franco[\s-]*flamenc\w*/,
  /escuela flamenc\w*/,
  /polifonia flamenc\w*/,
  /compositores? flamenc\w* renacent\w*/,
  /flamenc\w* renacent\w*/,
  /flamenc\w* del codice\w*/,
  /flamenc\w* del renacim\w*/,
  /codice de chigi/,
  /chigi codex/,
];

function flamencoTokenRemainsAfterFlemishGuards(haystack: string): boolean {
  let stripped = haystack;
  for (const pattern of FLEMISH_SCHOOL_PATTERNS) {
    stripped = stripped.replace(new RegExp(pattern.source, 'g'), ' ');
  }
  return /flamenc/.test(stripped);
}

function danceIdentity(facts: ObservedFacts, category: string, title: string): Exclusion | undefined {
  const principalEvidence: string[] = [];
  if (isDanceOnlyCategory(category)) {
    principalEvidence.push(facts.categoryText ?? '');
  }
  if (titleIdentifiesDanceOrBallet(title)) {
    principalEvidence.push(facts.title);
  }
  const spectacleFields = `${title} ${category} ${fieldFolded(facts.description)}`;
  if (hasPhrase(spectacleFields, 'espectaculo de danza')) {
    principalEvidence.push('espectáculo de danza');
  }
  if (hasPhrase(spectacleFields, 'escuela de ballet')) {
    principalEvidence.push('escuela de ballet');
  }

  const company = facts.performers.find(
    (item) => isDanceCompanyName(item.name) || isDanceRole(item.roleText),
  );
  const secondaryEvidence = company ? [company.name || company.roleText || 'danza'] : [];

  if (principalEvidence.length === 0 && secondaryEvidence.length === 0) return undefined;
  if (principalEvidence.length > 0) {
    return exclusion('dance-spectacle', principalEvidence, true);
  }
  if (hasIndependentLiveMusicalPerformance(facts)) {
    return exclusion('dance-spectacle', secondaryEvidence, false, true);
  }
  return exclusion('dance-spectacle', secondaryEvidence, true);
}

function titleIdentifiesDanceOrBallet(title: string): boolean {
  if (hasWord(title, 'ballet')) return true;
  if (hasPhrase(title, 'gala de danza') || hasPhrase(title, 'espectaculo de danza')) return true;
  if (hasPhrase(title, 'compania de danza') || hasPhrase(title, 'danza contemporanea')) return true;
  return hasWord(title, 'danza') && (hasWord(title, 'gala') || hasWord(title, 'espectaculo'));
}

/**
 * Category "Danza" / "Ballet" names the spectacle. "Música y danza" is mixed
 * billing, not a dance-only identity — a concert of classical repertoire with
 * a dancer stays a concert unless title/company say otherwise.
 */
function isDanceOnlyCategory(category: string): boolean {
  if (hasWord(category, 'ballet') || hasPhrase(category, 'danza contemporanea')) return true;
  if (!hasWord(category, 'danza')) return false;
  return !hasWord(category, 'musica');
}

/**
 * A dance company is coprincipal only when the bill also has a live musical
 * performance of its own: orchestra/ensemble/musicians, or an unequivocal
 * concert/recital declaration. Named classical composers are not enough — a
 * ballet routinely plays Tchaikovsky and remains a dance spectacle.
 */
function hasIndependentLiveMusicalPerformance(facts: ObservedFacts): boolean {
  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  const series = fieldFolded(facts.seriesText);
  if (
    hasConcertOrRecitalWord(title) ||
    hasConcertOrRecitalWord(category) ||
    hasConcertOrRecitalWord(series)
  ) {
    return true;
  }
  if (classicalSeriesIdentity(facts)) return true;
  if (facts.performers.some((item) => isLiveMusicalPerformer(item))) return true;
  return hasProgrammeLinkedMusicalEnsemble(facts);
}

function isLiveMusicalPerformer(item: { name: string; roleText?: string }): boolean {
  if (isDanceCompanyName(item.name) || isDanceRole(item.roleText)) return false;
  const name = fieldFolded(item.name);
  const role = fieldFolded(item.roleText);
  return (
    hasWord(name, 'orquesta') ||
    hasWord(name, 'orchestra') ||
    hasWord(name, 'orquestra') ||
    hasWord(name, 'ensemble') ||
    hasWord(name, 'filarmonia') ||
    hasWord(name, 'filarmonica') ||
    hasWord(name, 'philharmonic') ||
    hasPhrase(name, 'banda sinfonica') ||
    hasPhrase(name, 'banda de musica') ||
    hasWord(name, 'coro') ||
    // A named quartet, quintet or trio is the musical cast. A dance company
    // that also contains "ensemble" or "ballet" already returned false above.
    hasWord(name, 'cuarteto') ||
    hasWord(name, 'quinteto') ||
    hasWord(name, 'trio') ||
    hasWord(name, 'quartet') ||
    hasWord(name, 'quintet') ||
    hasWord(role, 'orquesta') ||
    hasWord(role, 'orchestra') ||
    hasWord(role, 'orquestra') ||
    hasWord(role, 'ensemble') ||
    hasWord(role, 'coro') ||
    hasWord(role, 'choir') ||
    hasWord(role, 'cuarteto') ||
    hasWord(role, 'quinteto') ||
    hasWord(role, 'trio') ||
    hasWord(role, 'piano') ||
    hasWord(role, 'violin') ||
    hasWord(role, 'viola') ||
    hasWord(role, 'cello') ||
    hasWord(role, 'chelo') ||
    hasWord(role, 'organo') ||
    hasWord(role, 'organista') ||
    hasWord(role, 'soprano') ||
    hasWord(role, 'tenor') ||
    hasWord(role, 'baritono') ||
    hasWord(role, 'mezzosoprano') ||
    hasWord(role, 'contralto') ||
    hasWord(role, 'flauta')
  );
}

function isDanceCompanyName(name: string): boolean {
  const folded = fieldFolded(name);
  return (
    hasPhrase(folded, 'dance theater') ||
    hasPhrase(folded, 'dance project') ||
    hasWord(folded, 'ballet') ||
    hasPhrase(folded, 'compania de danza') ||
    hasWord(folded, 'danza') ||
    hasPhrase(folded, 'coreografia')
  );
}

function isDanceRole(roleText: string | undefined): boolean {
  const role = fieldFolded(roleText);
  return (
    hasWord(role, 'coreografo') ||
    hasWord(role, 'coreografia') ||
    hasWord(role, 'bailarin') ||
    hasWord(role, 'bailarina') ||
    hasWord(role, 'danza') ||
    hasWord(role, 'ballet')
  );
}

function cinemaIdentity(facts: ObservedFacts, haystack: string): Exclusion | undefined {
  const evidence = eligibilityTextFields(facts).flatMap(({ field, value }) => {
    const identity = field === 'title' || field === 'categoryText' || field === 'seriesText';
    const clauses = identity ? [value] : narrativeClauses(value);
    return clauses.filter((clause) => {
      if (!identity && isBiographicalClause(clause)) return false;
      const text = fieldFolded(clause);
      // A film activity needs an audiovisual action/context. Bare “cine” and
      // “proyección de su generación” do not describe a screening.
      const action = /\b(?:proyeccion(?:es)? (?:de|del) (?!su |sus |la carrera|una carrera|su carrera|futuro|talento|su generacion)|proyeccion(?:es)? (?:cinematografica|con musica|con acompanamiento)|ciclo de cine|sesion de cine|cine (?:de verano|familiar|infantil|mudo)|pase (?:de|del) (?:la )?(?:pelicula|film|documental|cortometraje)|se proyecta(?:ra|n)? (?:la |el |un |una )?(?:pelicula|film|documental|cortometraje))\b/.test(text);
      // An improvisation's subject can be a silent film; that does not by
      // itself identify a screening. A literal projection action still does.
      const filmContext = field !== 'programText' && /\b(?:cine mudo|pelicula muda)\b/.test(text);
      return action || filmContext
        || (identity && (hasWord(text, 'cineclasica') || /^(?:cine\s*:|cine$|proyeccion(?:es)?$)/.test(text)));
    }).map((clause) => `${field}: ${clause}`);
  });
  if (!evidence.length) return undefined;
  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  const principalScreening = /^(?:proyeccion(?:es)?\b|cine\s*:|cine (?:de verano|mudo|familiar|infantil)\b)/.test(title)
    || /^(?:proyeccion(?:es)?\b|cine(?:$|\s+(?:mudo|familiar|infantil|de |con )))/.test(category);
  if (principalScreening) return exclusion('cinema-projection', evidence, true);
  if (hasConcertIdentityBesidesOrganRole(facts, haystack)) {
    return exclusion('cinema-projection', evidence, false, true);
  }
  return exclusion('cinema-projection', evidence, true);
}

/**
 * Cinema becomes coprincipal only with positive concert identity besides an
 * organist in the cast: concert/recital/musical cycle, a named classical
 * series, or improvisation presented as the performance. Organ accompaniment
 * of a film screening stays a projection.
 */
function hasConcertIdentityBesidesOrganRole(facts: ObservedFacts, haystack: string): boolean {
  if (
    hasPhrase(haystack, 'concierto de organo') ||
    hasPhrase(haystack, 'conciertos de organo') ||
    hasPhrase(haystack, 'recital de organo') ||
    hasPhrase(haystack, 'concierto en el organo') ||
    hasPhrase(haystack, 'ciclo de organo') ||
    hasPhrase(haystack, 'ciclo internacional de organo')
  ) {
    return true;
  }

  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  const series = fieldFolded(facts.seriesText);
  if (
    hasConcertOrRecitalWord(title) ||
    hasConcertOrRecitalWord(category) ||
    hasConcertOrRecitalWord(series)
  ) {
    return true;
  }
  if (hasWord(title, 'ciclo') && hasWord(title, 'organo')) return true;
  if (classicalSeriesIdentity(facts)) return true;

  return (
    hasPhrase(haystack, 'improvisacion') &&
    (hasPhrase(haystack, 'improvisaciones sobre') ||
      hasPhrase(haystack, 'improvisacion concebida') ||
      hasWord(title, 'improvisacion') ||
      hasPhrase(haystack, 'concierto') ||
      hasPhrase(haystack, 'recital'))
  );
}

const NON_PERFORMANCE_LABELS = ['taller', 'conferencia', 'coloquio', 'charla'] as const;

function workshopIdentity(facts: ObservedFacts, category: string): Exclusion | undefined {
  const evidence = eligibilityTextFields(facts)
    .filter(({ value }) => nonPerformanceCategory(fieldFolded(activityText(value, facts))))
    .map(({ field, value }) => `${field}: ${value}`);
  const title = fieldFolded(activityText(facts.title, facts));
  const description = fieldFolded(activityText(facts.description ?? '', facts));
  const program = fieldFolded(activityText(facts.programText ?? '', facts));
  if (/^presentacion (?:del|de un|de) libro$/.test(category)) {
    return exclusion('non-performance-activity', [`categoryText: ${facts.categoryText}`], true);
  }
  if (nonPerformanceCategory(category)) {
    return exclusion('non-performance-activity', [`categoryText: ${facts.categoryText}`], true);
  }

  const titleIsActivity = titleIdentifiesNonPerformance(title);
  const concertIdentity = hasConcertOrRecitalIdentity(facts, title, category);
  const bodyIsActivity = bodyIdentifiesNonPerformance(description, program);
  const weakMention = weakNonPerformanceMention(title, description, program);
  const leadingPerformance = titleStartsWithConcertOrRecital(title);

  // A title that names the event as a talk/workshop stays exclude even when it
  // mentions a concert as the subject ("Charla sobre el concierto de…").
  // A leading recital/concert with a later talk clause is secondary, not identity.
  if (titleIsActivity && !leadingPerformance) {
    return exclusion('non-performance-activity', [`title: ${facts.title}`], true);
  }

  if (bodyIsActivity && !concertIdentity) {
    return exclusion('non-performance-activity', evidence, true);
  }

  // A real concert/recital that also mentions a talk or workshop keeps the
  // performance as the identity. Do not strong-exclude on a secondary mention.
  if (concertIdentity || leadingPerformance) return undefined;

  if (titleIsActivity || bodyIsActivity || weakMention) {
    // Related-activity footers ("Charlas previas", "Charla sobre el concierto")
    // and a listed classical programme are not coprincipal educational identity.
    if (
      weakMention &&
      !titleIsActivity &&
      !bodyIsActivity &&
      secondaryTalkDoesNotOverrideConcert(facts, description, program)
    ) {
      return undefined;
    }
    if (knownClassicalNames(facts).length > 0) {
      return exclusion('non-performance-activity', evidence, false, true);
    }
    if (titleIsActivity || bodyIsActivity) {
      return exclusion('non-performance-activity', evidence, true);
    }
  }
  return undefined;
}

/**
 * A concert page that also advertises the pre-concert talk, or that already
 * lists a classical work/composer, is still that concert. A title that *is*
 * the talk stays an activity; an ambiguous "encuentro" with no programme does
 * not use this path.
 */
function secondaryTalkDoesNotOverrideConcert(
  facts: ObservedFacts,
  description: string,
  program: string,
): boolean {
  const body = `${description} ${program}`.trim();
  if (
    hasPhrase(body, 'charla sobre el concierto') ||
    hasPhrase(body, 'charlas previas') ||
    hasPhrase(body, 'previas al ciclo de conciertos')
    || /\bcoloquio\b.*\bal finalizar la representacion\b/.test(body)
  ) {
    return true;
  }
  if (knownClassicalNames(facts).length === 0) return false;
  if (facts.works.some((work) => Boolean(work.title?.trim()))) return true;
  if (classicalSeriesIdentity(facts)) return true;
  return hasSubstantialClassicalBlock(facts);
}

function nonPerformanceCategory(category: string): boolean {
  return NON_PERFORMANCE_LABELS.some((label) => hasWord(category, label) || hasWord(category, `${label}s`)
    || (label === 'taller' && hasWord(category, 'talleres')));
}

function titleStartsWithNonPerformance(title: string): boolean {
  if (/^(charla|conferencia|coloquio)\b/.test(title)) return true;
  return /^taller\s+(de|musical|en)\b/.test(title);
}

function titleStartsWithConcertOrRecital(title: string): boolean {
  return /^(conciertos?|recitales?)\b/.test(title);
}

function titleIdentifiesNonPerformance(title: string): boolean {
  if (titleStartsWithNonPerformance(title)) return true;
  // After a separator, charla/conferencia/coloquio name the activity.
  // Bare "Taller" is not enough: "Festival: TALLER SONORO" is an ensemble.
  if (/[:·|]\s*(charla|conferencia|coloquio)\b/.test(title)) return true;
  if (hasPhrase(title, 'taller de') || hasPhrase(title, 'un taller') || hasPhrase(title, 'taller musical')) {
    return true;
  }
  if (hasPhrase(title, 'conferencia sobre') || hasPhrase(title, 'coloquio sobre')) return true;
  if (hasPhrase(title, 'charla sobre') && !/\bcon charla\b/.test(title)) return true;
  return false;
}

function bodyIdentifiesNonPerformance(description: string, program: string): boolean {
  const body = `${description} ${program}`.trim();
  return (
    hasPhrase(body, 'un taller') ||
    hasPhrase(body, 'taller de') ||
    hasPhrase(body, 'taller musical')
  );
}

function weakNonPerformanceMention(title: string, description: string, program: string): boolean {
  const haystack = `${title} ${description} ${program}`.trim();
  return NON_PERFORMANCE_LABELS.some((label) => hasWord(haystack, label));
}

function hasConcertOrRecitalIdentity(
  facts: ObservedFacts,
  title: string,
  category: string,
): boolean {
  const series = fieldFolded(facts.seriesText);
  return (
    hasConcertOrRecitalWord(title) ||
    hasConcertOrRecitalWord(category) ||
    hasConcertOrRecitalWord(series)
  );
}

function hasConcertOrRecitalWord(text: string): boolean {
  return (
    hasWord(text, 'concierto') ||
    hasWord(text, 'conciertos') ||
    hasWord(text, 'recital') ||
    hasWord(text, 'recitales')
  );
}

type LyricVocalFamily =
  | 'soprano'
  | 'mezzosoprano'
  | 'contralto'
  | 'tenor'
  | 'baritono'
  | 'bajo';

/**
 * Title, official category or series names the event as jazz/pop/flamenco/DJ/cinema.
 * Description mentions are left to collectExclusions; this helper stays conservative.
 */
function identityHasDominantNonClassicalCue(facts: ObservedFacts): boolean {
  const identity = [fieldFolded(facts.title), fieldFolded(facts.categoryText), fieldFolded(facts.seriesText)]
    .filter(Boolean)
    .join(' ');
  if (!identity) return false;
  return (
    hasWord(identity, 'jazz') ||
    hasPhrase(identity, 'cafe central') ||
    hasWord(identity, 'pop') ||
    hasPhrase(identity, 'flamenc') ||
    hasWord(identity, 'dj') ||
    hasWord(identity, 'cine') ||
    hasPhrase(identity, 'banda sonora') ||
    hasPhrase(identity, 'musica de cine')
  );
}

function lyricVocalFamily(roleText: string | undefined): LyricVocalFamily | undefined {
  const role = fieldFolded(roleText);
  if (!role || roleNamesInstrument(role)) return undefined;
  if (hasWord(role, 'mezzosoprano') || hasWord(role, 'mezzo')) return 'mezzosoprano';
  if (hasWord(role, 'soprano')) return 'soprano';
  if (hasWord(role, 'contralto')) return 'contralto';
  if (hasWord(role, 'tenor')) return 'tenor';
  if (hasWord(role, 'baritono')) return 'baritono';
  if (
    hasWord(role, 'bajo') &&
    !hasWord(role, 'contrabajo') &&
    !hasPhrase(role, 'bajo electrico')
  ) {
    return 'bajo';
  }
  return undefined;
}

/** Sax/clarinet/etc. use SATB names; those are instruments, not lyric voices. */
function roleNamesInstrument(role: string): boolean {
  return (
    hasPhrase(role, 'saxo') ||
    hasPhrase(role, 'saxof') ||
    hasWord(role, 'clarinete') ||
    hasWord(role, 'trombon') ||
    hasWord(role, 'trompeta') ||
    hasWord(role, 'fliscorno') ||
    hasWord(role, 'corno')
  );
}

function isIncompatibleVocalEnsembleAccompaniment(roleText: string | undefined): boolean {
  const role = fieldFolded(roleText);
  if (!role) return false;
  return (
    hasWord(role, 'dj') ||
    hasWord(role, 'bateria') ||
    hasPhrase(role, 'saxo') ||
    hasPhrase(role, 'saxof') ||
    hasPhrase(role, 'bajo electrico') ||
    hasWord(role, 'cante') ||
    hasWord(role, 'cantaor') ||
    hasWord(role, 'cantaora') ||
    hasPhrase(role, 'guitarra flamenca')
  );
}

function classicalVocalEnsembleEvidence(facts: ObservedFacts): string[] {
  return facts.performers
    .filter((item) => lyricVocalFamily(item.roleText))
    .map((item) => [item.name, item.roleText].filter(Boolean).join(', '));
}

function participatoryActivity(
  facts: ObservedFacts,
  title: string,
  haystack: string,
): Exclusion | undefined {
  if (
    hasPhrase(title, 'open piano') ||
    hasPhrase(haystack, 'open piano') ||
    hasPhrase(title, 'piano abierto') ||
    hasPhrase(haystack, 'piano abierto')
  ) {
    return exclusion('participatory-activity', [facts.title], true);
  }
  if (hasPhrase(haystack, 'jam participativa')) {
    return exclusion('participatory-activity', [facts.title], true);
  }
  return undefined;
}

/** Strip only the named company token, never a later workshop declaration. */
function activityText(value: string, facts: ObservedFacts): string {
  return (stripNonRepertoireEntityNames(value, facts) ?? '')
    .replace(/\b(?:c[ií]a\.?|compa[nñ][ií]a|ensemble|grupo)\s+[«“"']?taller\b/giu, 'compañía')
    .split(/(?<=[.!?;])\s+|\n+/u).filter((clause) => !isBiographicalClause(clause)).join(' ');
}

function filmMusicIdentity(facts: ObservedFacts): Exclusion | undefined {
  const evidence = repertoireExclusionEvidence(facts, (text, identity) =>
    /\b(?:bandas? sonoras?|musica (?:de|para el) cine|(?:coros|anos) de cine|film music)\b/.test(text)
    || (identity && /\b(?:homenaje|tributo|especial|universo|lo mejor de)\b.*\b(?:hans zimmer|john williams|(?:ennio )?morricone)\b/.test(text))
    || (!identity && /\b(?:john williams|hans zimmer|ennio morricone)\b/.test(text)
      && /\b(?:star wars|indiana jones|harry potter|interstellar|gladiator|la mision|the mission)\b/.test(text)),
  );
  if (!evidence.length) return undefined;
  const classicalCue = knownClassicalNames(facts).length > 0
    || eligibilityTextFields(facts).some(({ value }) => hasPhrase(fieldFolded(value), 'musica clasica'))
    || /\b(?:opera|operas|zarzuela)\b/.test(fieldFolded(facts.programText))
    || /\b(?:obertura|sinfonia|concierto|cuarteto)\s+(?:(?:n[.º°o]*|num(?:ero)?)[ .]*)?\d+\b/.test(fieldFolded(facts.programText));
  return exclusion('film-music-identity', evidence, false, classicalCue && !hasPrincipalFilmTribute(facts));
}

/** A named tribute to film composers is stronger evidence than an incidental mention of cinema. */
function hasPrincipalFilmTribute(facts: ObservedFacts): boolean {
  return repertoireExclusionEvidence(facts, (text, identity) => identity &&
    /\b(?:homenaje|tributo|especial|gala)\b.*\b(?:bandas? sonoras?|hans zimmer|john williams|(?:ennio )?morricone)\b/.test(text)).length > 0;
}

/**
 * Some listings enumerate standards without naming their genre. Require two
 * distinct, attributed standards rather than treating a crossover composer's
 * name (Weill, Gershwin etc.) or a generic song title as popular repertoire.
 * Use observed programme entries only, not credits, bios or the event title.
 */
const SONGBOOK_WORKS = [
  ['Hello Dolly', 'Jerry Herman'],
  ['Over the Rainbow', 'Harold Arlen'],
  ['Mack the Knife', 'Kurt Weill'],
  ['Cabaret', 'John Kander'],
  ['Moon River', 'Henry Mancini'],
  ['Summertime', 'George Gershwin'],
  ['Minnie the Moocher', 'Cab Calloway'],
] as const;

function songbookRepertoireEvidence(facts: ObservedFacts): string[] {
  const explicit = repertoireExclusionEvidence(facts, popularSongbookRepertoire);
  if (explicit.length) return explicit;
  const entries = [
    ...(facts.programText ?? '').split(/\n+|;\s*/).filter(Boolean).map((value) => ({ field: 'programText', value })),
    ...facts.works.filter((work) => work.composerName && work.title).map((work) => ({
      field: 'works',
      value: `${work.title}: ${work.composerName}`,
    })),
  ];
  const matched = new Map<string, string>();
  for (const { field, value } of entries) {
    if (isBiographicalClause(value)) continue;
    for (const title of attributedSongbookTitles(value)) {
      matched.set(title, `${field}: ${value}`);
    }
  }
  return matched.size >= 2 ? [...matched.values()] : [];
}

function attributedSongbookTitles(value: string): string[] {
  const folded = foldName(value);
  // Folding also handles the dotted leaders used for title–credit listings.
  return SONGBOOK_WORKS.filter(([title, composer]) =>
    hasWord(folded, foldName(`${title} ${composer}`)) ||
    hasWord(folded, foldName(`${composer} ${title}`)),
  ).map(([title]) => title);
}

function popularMusicIdentity(facts: ObservedFacts): Exclusion | undefined {
  const songbook = songbookRepertoireEvidence(facts);
  const strong = repertoireExclusionEvidence(facts, (text, identity) =>
    // Queen of the Night is an operatic aria; Abba Pater is sacred Latin.
    // Neither is evidence of the pop groups Queen/ABBA.
    /\b(?:abba|queen|beatles|broadway)\b/.test(
      text.replace(/\bqueen of (?:the )?night\b|\babba pater\b/g, ' '),
    )
    || (identity && (hasWord(text, 'pop') || hasPhrase(text, 'musicales en concierto')))
    || hasPhrase(text, 'melodias populares') || hasPhrase(text, 'villancicos mas famosos'),
  );
  if (strong.length || songbook.length) {
    // An explicitly separated classical part must be assessed as a mixed bill,
    // even when flattened credits prevent the composer extractor resolving it.
    const classicalPart = classicalProgrammePart(facts, []);
    const contradictoryClassicalIdentity = songbook.length > 0 && Boolean(explicitClassicalConcertDeclaration(facts));
    return exclusion('popular-music-identity', [...songbook, ...strong], false, classicalPart || contradictoryClassicalIdentity);
  }
  const adjacent = repertoireExclusionEvidence(facts, (text) => hasWord(text, 'pop') || popularProgramHit(text));
  if (!adjacent.length) return undefined;
  const classical = knownClassicalNames(facts).length > 0
    || hasExplicitClassicalEraCue(fieldFolded(facts.description), fieldFolded(facts.programText));
  return exclusion('popular-music-identity', adjacent, false, classical);
}

/** Match within a field/clause, never across credits, organizers or CV sentences. */
function repertoireExclusionEvidence(
  facts: ObservedFacts,
  matches: (text: string, identity: boolean) => boolean,
): string[] {
  // Explicit repertoire titles and attributions are first-class observations.
  // Do not use composers[] alone: composer credits without performed works are
  // not a declaration that those compositions belong to this programme.
  const fields = [
    ...eligibilityTextFields(facts),
    ...facts.works.filter((work) => work.title?.trim()).map((work) => ({
      field: 'works' as const,
      value: [work.composerName, work.title].filter(Boolean).join(': '),
    })),
  ];
  return fields.flatMap(({ field, value }) => {
    const identity = field === 'title' || field === 'categoryText' || field === 'seriesText';
    return (identity ? [value] : narrativeClauses(value))
      .filter((clause) => !isBiographicalClause(clause)
        && matches(fieldFolded(stripNonRepertoireEntityNames(clause, facts)), identity))
      .map((clause) => `${field}: ${clause}`);
  });
}

function hasExplicitClassicalEraCue(description: string, program: string): boolean {
  const body = `${description} ${program}`.trim();
  return (
    hasWord(body, 'renacimiento') ||
    hasWord(body, 'barroco') ||
    hasWord(body, 'clasicismo') ||
    hasWord(body, 'romanticismo')
  );
}

function popularProgramHit(text: string): boolean {
  return (
    hasWord(text, 'lennon') ||
    hasWord(text, 'sinatra') ||
    hasWord(text, 'feliciano') ||
    hasPhrase(text, 'white christmas') ||
    hasPhrase(text, 'david guetta') ||
    hasPhrase(text, 'daft punk') ||
    hasWord(text, 'avicii') ||
    hasWord(text, 'coldplay') ||
    hasPhrase(text, 'tom petty') ||
    hasPhrase(text, 'bill withers')
  );
}

/**
 * Observed classical/academic identity already recognised by the deterministic
 * policy, plus conservative interpretation phrases that are still not an
 * automatic include. Used as an AI include gate; does not invent new policy.
 * Formation-size words (quinteto, trío, dúo) are not an anchor.
 */
export function hasObservedClassicalAcademicAnchor(facts: ObservedFacts): boolean {
  const haystack = identityHaystack(facts);
  if (collectInclusions(facts, haystack).length > 0) return true;
  if (hasSubstantialClassicalBlock(facts)) return true;
  if (hasClassicalVocalEnsembleAnchor(facts)) return true;
  if (hasAttributedClassicalProgrammeAnchor(facts)) return true;
  return hasConservativeClassicalInterpretationAnchor(facts);
}

function isNumberedSymphony(title: string): boolean {
  return /^(?:sinfonia|symphony)\s+(?:(?:n\.?[º°o]?|num(?:ero)?|number)\.?\s*|#\s*)?\d+\b/.test(fieldFolded(title));
}

function hasAttributedClassicalProgrammeAnchor(facts: ObservedFacts): boolean {
  const works = facts.works.filter((work) =>
    work.composerName?.trim() && (hasClassicalWorkSignal(fieldFolded(work.title)) || isNumberedSymphony(work.title)),
  );
  if (works.length === 0) return false;
  // Structured titles are repertoire too, even when programText is absent.
  const programmeFacts = {
    ...facts,
    programText: [facts.programText, ...facts.works.map((work) => work.title)].filter(Boolean).join('\n'),
  };
  if (collectExclusions(programmeFacts, identityHaystack(facts)).length > 0) return false;

  const specificWorks = new Set(works.flatMap((work) => {
    const title = fieldFolded(work.title);
    const tonal = /\ben (?:do|re|mi|fa|sol|la|si)(?: (?:bemol|sostenido))? (?:mayor|menor)\b/.test(title);
    const catalogued = /\b(?:op\.?|opus|bwv|hwv|rv|woo|hob|d|k|kv|sz|bb|swv)\s*[.:]?\s*\d+\b/.test(title);
    return tonal || catalogued ? [`${foldName(work.composerName!)}|${foldName(work.title)}`] : [];
  }));
  if (specificWorks.size >= 2) return true;

  // Musical programme/commentary, never venue or organizer, supplies the
  // additional context for a single specific work.
  const context = fieldFolded([facts.description, facts.programText].filter(Boolean).join('\n'));
  if (specificWorks.size > 0 && (
    hasPhrase(context, 'musica de camara') ||
    hasPhrase(context, 'interpretacion historica') ||
    hasPhrase(context, 'repertorio barroco') ||
    hasPhrase(context, 'repertorio renacentista')
  )) return true;

  // A numbered symphony in a real concert by a credited orchestra or
  // concert band is a specific attributed programme, even when its author
  // is outside knowledge or its title is in English. Still an AI-only anchor:
  // a generic symphony title, ensemble alone or excluded repertoire is not.
  const concertFields = [facts.title, facts.categoryText, facts.description]
    .flatMap((field) => narrativeClauses(field ?? ''))
    .filter((clause) => !isBiographicalClause(clause));
  if (works.some((work) => isNumberedSymphony(work.title)) &&
    concertFields.some((field) => hasConcertOrRecitalWord(fieldFolded(field))) &&
    facts.performers.some((person) => {
      const name = fieldFolded(person.name);
      const role = fieldFolded(person.roleText);
      const ensemble = /\b(?:orquesta|orchestra|orquestra|banda sinfonica|banda de musica|banda musical|wind orchestra|concert band|wind band)\b/;
      const namedMembers = /\b(?:solistas?|miembros?|musicos?|director|direccion|concertino) (?:de|del)\b/;
      return (ensemble.test(name) && !namedMembers.test(name)) ||
        (ensemble.test(role) && !/\b(?:director|direccion|concertino|solista)\b/.test(role));
    })) return true;

  const program = fieldFolded(facts.programText);
  return works.some((work) => hasWord(fieldFolded(work.title), 'misa')) &&
    /\borquestas?\b/.test(program) && /\bsinfonic[ao]s?\b/.test(program) &&
    /\b(?:coros?|coral)\b/.test(program);
}

/**
 * Concert/recital with an unequivocal lyric vocal formation: at least three
 * distinct SATB-family roles, compatible accompaniment when present, and no
 * dominant jazz/pop/flamenco/DJ/cinema identity. A single soprano, or a
 * singer+piano duo, is not enough.
 */
export function hasClassicalVocalEnsembleAnchor(facts: ObservedFacts): boolean {
  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  if (!hasConcertOrRecitalIdentity(facts, title, category)) return false;
  if (identityHasDominantNonClassicalCue(facts)) return false;

  const families = new Set<LyricVocalFamily>();
  for (const performer of facts.performers) {
    const family = lyricVocalFamily(performer.roleText);
    if (family) families.add(family);
    if (isIncompatibleVocalEnsembleAccompaniment(performer.roleText)) return false;
  }
  return families.size >= 3;
}

/**
 * Evidence that a human or model may legitimately read as classical/academic
 * without it being enough, by itself, for a deterministic include.
 */
function hasConservativeClassicalInterpretationAnchor(facts: ObservedFacts): boolean {
  const haystack = fieldFolded(
    [
      facts.title,
      facts.categoryText,
      facts.seriesText,
      facts.description,
      facts.programText,
      ...facts.performers.flatMap((item) => [item.name, item.roleText]),
      ...facts.composers.map((item) => item.name),
      ...facts.works.flatMap((item) => [item.title, item.composerName]),
    ]
      .filter(Boolean)
      .join('\n'),
  );
  if (!haystack) return false;
  if (
    hasPhrase(haystack, 'musica clasica') ||
    hasPhrase(haystack, 'tradicion concertistica') ||
    hasPhrase(haystack, 'tradicion clasica') ||
    hasPhrase(haystack, 'tradicion academica') ||
    hasPhrase(haystack, 'repertorio clasico') ||
    hasPhrase(haystack, 'repertorio academico') ||
    hasPhrase(haystack, 'musica antigua') ||
    hasPhrase(haystack, 'alte musik') ||
    hasPhrase(haystack, 'historicamente informad') ||
    hasPhrase(haystack, 'clasicismo vienes') ||
    hasPhrase(haystack, 'salon vienes') ||
    hasPhrase(haystack, 'recital de piano clasico') ||
    hasPhrase(haystack, 'concierto de piano clasico') ||
    hasPhrase(haystack, 'concierto de musica de camara') ||
    hasPhrase(haystack, 'repertorio esencial de camara') ||
    hasPhrase(haystack, 'repertorio de camara') ||
    hasPhrase(haystack, 'festival internacional de organo') ||
    hasPhrase(haystack, 'festival de organo') ||
    hasPhrase(haystack, 'ciclo internacional de organo')
  ) {
    return true;
  }
  if (
    hasPhrase(haystack, 'interpretacion historica') &&
    (hasWord(haystack, 'renacimiento') ||
      hasWord(haystack, 'barroco') ||
      hasWord(haystack, 'clasicismo') ||
      hasPhrase(haystack, 'repertorio antiguo') ||
      hasPhrase(haystack, 'musica antigua'))
  ) {
    return true;
  }
  if (!hasPhrase(haystack, 'musica de camara')) return false;
  return (
    hasPhrase(haystack, 'clasicismo') ||
    hasPhrase(haystack, 'romanticismo') ||
    hasPhrase(haystack, 'barroco') ||
    hasPhrase(haystack, 'renacimiento') ||
    hasPhrase(haystack, 'clasica')
  );
}

/**
 * Mixed programmes are include only when classical is a listed block, not one
 * named composer inside an otherwise popular bill.
 */
export function hasSubstantialClassicalBlock(facts: ObservedFacts): boolean {
  const known = knownClassicalNames(facts);
  const songbook = songbookRepertoireEvidence(facts).length > 0;
  // A film tribute or songbook may include scores/songs by otherwise eligible
  // composers. Counting those titles as classical merely because their authors
  // are known is circular. In these bills require actual concert-work evidence.
  const requiresConcertWork = songbook || hasPrincipalFilmTribute(facts);
  // Credits in composers[] do not prove these authors' music is played.
  // Use repertoire surfaces (works[] or the actual programme), not biography,
  // and require more than an isolated classical reference in a pop/film bill.
  const programme = fieldFolded(facts.programText);
  const repertoireFacts = { ...facts, composers: [], title: '', description: undefined, seriesText: undefined };
  const programmeKnown = knownClassicalNames(repertoireFacts);
  const classicalWorks = facts.works.filter((work) => Boolean(
    work.title?.trim() && work.composerName && matchComposer(work.composerName)
      && (!requiresConcertWork || hasClassicalWorkSignal(fieldFolded(work.title), false)),
  ));
  const otherWorks = facts.works.filter((work) => work.title?.trim() && !classicalWorks.includes(work));
  const distinctClassicalWorks = new Set(classicalWorks.map((work) =>
    `${foldName(work.composerName!)}|${foldName(work.title)}`,
  ));
  const structuredBlock = distinctClassicalWorks.size >= 2 && classicalWorks.length >= otherWorks.length;
  const explicitlyListedAuthors = programmeKnown.filter((name) =>
    hasPhrase(programme, foldName(name)) ||
    hasWord(programme, foldName(name).split(' ').at(-1) ?? ''),
  );
  const textualBlock = explicitlyListedAuthors.length >= 2 &&
    (hasClassicalWorkSignal(programme, !requiresConcertWork) || /\b(?:arias?|romanzas?|opera|zarzuela)\b/.test(programme));

  // Short listings from concert series may give the performed repertoire as
  // "Obras de X, Y, Z" in description, without individual works[]. The
  // biography guard prevents an artist's career credits from becoming a block.
  const liveDescription = narrativeClauses(facts.description ?? '')
    .filter((clause) => !isBiographicalClause(clause)).join(' ');
  const narrativeKnown = knownClassicalNames({
    ...facts, composers: [], works: [], programText: undefined,
    title: '', seriesText: undefined, description: liveDescription,
  });
  const officialCycle = fieldFolded([facts.categoryText, facts.seriesText].filter(Boolean).join(' '));
  const declaredChamberCycle = hasWord(officialCycle, 'ciclo') &&
    hasPhrase(officialCycle, 'musica de camara');
  const describedProgrammeBlock = /\bobras de\b/.test(fieldFolded(liveDescription))
    && narrativeKnown.length >= 2
    && (Boolean(classicalSeriesIdentity(facts)) || declaredChamberCycle)
    && facts.performers.length > 0;

  // Several independently identified sonatas are a substantial programme,
  // even when the adapter describes them together under one composer.
  const multipleConcertWorks = /(?<![\w/])(?:[2-9]|[1-9]\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(?:sonatas?|suites?|cuartetos?|conciertos?|motetes?)\b/.test(programme);
  const liveMusicians = facts.performers.some((person) =>
    /\b(?:orquesta|orchestra|ensemble|cuarteto|quartet|filarmonica|solista)\b/.test(
      fieldFolded([person.name, person.roleText].filter(Boolean).join(' ')),
    ));
  if (structuredBlock || textualBlock || describedProgrammeBlock ||
    (multipleConcertWorks && known.length > 0 && liveMusicians)) return true;
  // Several catalogued works listed in the programme are that programme.
  // One citation, or the same listing beside pop, film, jazz, flamenco or
  // songbook repertoire, is not. A separated classical half stays on
  // classicalProgrammePart, including when this gate declines.
  if (listedCataloguedProgramme(facts, known)) return true;
  const haystack = identityHaystack(facts);
  // Organ accompaniment alone is not a block of classical repertoire.
  // A concert presenting improvisation over a film is a musical performance.
  if (liveOrganPerformance(facts, haystack)
    && hasConcertIdentityBesidesOrganRole(facts, haystack)
    && (hasPhrase(haystack, 'improvisaciones sobre')
      || hasPhrase(haystack, 'improvisacion concebida'))) return true;
  if (describedConcertWithUnequivocalClassicalRepertoire(facts)) return true;
  if (known.length === 0) return false;
  if (classicalProgrammePart(facts, known)) return true;
  // A single isolated suite, quartet or composer in a pop/film bill is not
  // evidence of an autonomous classical block. A complete long-form work can
  // qualify only if its independent performance is explicit in the programme.
  const completeWork = /\b(?:obra completa|interpretacion integra|version integra|sinfonia completa|opera completa)\b/.test(programme);
  return completeWork && (explicitListedClassicalWork(facts, known) ||
    listedWorkWithClassicalSignal(facts, known));
}

const CLASSICAL_WORK_NOUNS = [
  'sonata',
  'sonatas',
  'sinfonia',
  'sinfonias',
  'concierto',
  'conciertos',
  'concerti',
  'concerto',
  'suite',
  'suites',
  'misa',
  'requiem',
  'toccata',
  'fuga',
  'cuarteto',
  'quinteto',
  'oratorio',
  'cantata',
  'obertura',
  'preludio',
  'nocturno',
  'partita',
  'opera',
  'zarzuela',
  'pasion',
  'passion',
  'motete',
  'magnificat',
];

/**
 * The programme itself lists at least two catalogued works of a known
 * composer. Dance sharing the bill does not remove that listing. Pop, film,
 * jazz, flamenco, DJ and songbook repertoire does: an arrangement or a
 * citation inside that bill is not an autonomous block.
 */
function listedCataloguedProgramme(facts: ObservedFacts, known: string[]): boolean {
  if (known.length === 0) return false;
  if (excludedRepertoireSharesTheBill(facts)) return false;
  // Keep entry boundaries: folding the whole field would turn an editorial
  // repetition of a catalogue number into a second performed work.
  const entries = decodeHtmlEntities(facts.programText ?? '').split(/\n+|;\s*|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚ])/u);
  const titles = new Set<string>();
  const catalogs = new Set<string>();
  let composer: string | undefined;
  for (const entry of entries) {
    let line = entry.trim();
    const heading = matchComposer(stripTrailingBiographicalYears(line.replace(/:\s*$/, '')));
    if (heading) {
      composer = heading.canonicalName;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon >= 0) {
      // An explicit author starts a new group. Unknown authors and labels
      // cannot borrow the preceding composer's attribution.
      composer = matchComposer(stripTrailingBiographicalYears(line.slice(0, colon).trim()))?.canonicalName;
      line = line.slice(colon + 1).trim();
    }
    if (!composer) continue;
    const folded = fieldFolded(line);
    const references = [...folded.matchAll(/\b(?:opus|op|bwv|hwv|rv|jw|woo|hob|kv|sz|swv)\.?\s*(?:[ivxlcdm]+\s*\/\s*)?\d+(?:[a-z]|\/\d+)?/g)];
    if (references.length !== 1) {
      composer = undefined;
      continue;
    }
    const reference = references[0]!;
    const title = folded.slice(0, reference.index).replace(/[\s,.:–—-]+$/, '');
    const suffix = folded.slice(reference.index + reference[0].length);
    if (!/\p{L}/u.test(title) || !/^[\s.,]*(?:\(\d{4}(?:-\d{2,4})?\))?[\s.,]*$/.test(suffix)) continue;
    if (/^(?:notas?|referencias?|vease|catalogo|comentarios?|ejemplos?|estrenad|nueva produccion|ciclo de canciones)\b/.test(title)) continue;
    const titleKey = `${composer}|${foldName(title)}`;
    const catalogKey = `${composer}|${reference[0].replace(/opus/, 'op').replace(/[.\s]/g, '')}`;
    if (titles.has(titleKey) || catalogs.has(catalogKey)) continue;
    titles.add(titleKey);
    catalogs.add(catalogKey);
  }
  return titles.size >= 2;
}

function excludedRepertoireSharesTheBill(facts: ObservedFacts): boolean {
  if (songbookRepertoireEvidence(facts).length > 0) return true;
  if (repertoireExclusionEvidence(facts, (text) =>
    /\b(?:abba|queen|beatles|broadway)\b/.test(
      text.replace(/\bqueen of (?:the )?night\b|\babba pater\b/g, ' '),
    )
    || /\b(?:bandas? sonoras?|musica (?:de|para el) cine|film music)\b/.test(text)
    || /\b(?:homenaje|tributo)\b.*\b(?:hans zimmer|john williams|ennio morricone)\b/.test(text)
  ).length > 0) return true;
  const haystack = identityHaystack(facts);
  if (hasWord(haystack, 'jazz') || hasWord(haystack, 'dj')) return true;
  return hasMusicalFlamencoIdentity(facts, haystack);
}

function explicitListedClassicalWork(facts: ObservedFacts, known: string[]): boolean {
  const program = fieldFolded(facts.programText);
  if (!program) return false;
  if (!known.some((name) => hasPhrase(program, name))) return false;
  return hasClassicalWorkSignal(program);
}

/**
 * One listed concert work by a known composer is a classical block: a Handel
 * opera or Bach passion is the programme, not an isolated popular-bill citation.
 * A work title without a concert-work signal (e.g. "Le cygne") is not.
 */
function listedWorkWithClassicalSignal(facts: ObservedFacts, known: string[]): boolean {
  if (known.length === 0) return false;
  return facts.works.some((work) => {
    const composer = fieldFolded(work.composerName);
    const composerKnown =
      Boolean(work.composerName && matchComposer(work.composerName)) ||
      known.some((name) => Boolean(composer && hasPhrase(composer, foldName(name))));
    if (!composerKnown) return false;
    return hasClassicalWorkSignal(fieldFolded(work.title));
  });
}

function hasClassicalWorkSignal(text: string, allowConcertHeading = true): boolean {
  if (!text) return false;
  if (CLASSICAL_WORK_NOUNS.some((noun) =>
    (allowConcertHeading || !['concierto', 'conciertos'].includes(noun)) && hasWord(text, noun),
  )) return true;
  // In an explicitly popular bill, "concierto" can name the event itself.
  // A numbered/instrumental concerto still supplies a performed-work signal.
  if (!allowConcertHeading && /\bconcierto\s+(?:para\b|en\b|n[.º°o]*\s*\d|num(?:ero)?\.?\s*\d)/.test(text)) return true;
  return /\bbwv\b|\bhwv\b|\brv\b/.test(text);
}

function organConcertInclusion(facts: ObservedFacts, haystack: string): boolean {
  if (
    hasPhrase(haystack, 'conciertos de organo') ||
    hasPhrase(haystack, 'concierto de organo') ||
    hasPhrase(haystack, 'recital de organo') ||
    hasPhrase(haystack, 'concierto en el organo')
  ) {
    return true;
  }
  return facts.performers.some((item) => {
    const role = fieldFolded(item.roleText);
    const name = fieldFolded(item.name);
    return hasWord(role, 'organo') || hasWord(role, 'organista') || hasWord(name, 'organista');
  });
}

function liveOrganPerformance(facts: ObservedFacts, haystack: string): boolean {
  if (organConcertInclusion(facts, haystack)) return true;
  if (
    hasPhrase(haystack, 'ciclo de organo') ||
    hasPhrase(haystack, 'ciclo internacional de organo')
  ) {
    return true;
  }
  return (
    hasWord(haystack, 'organo') &&
    (hasPhrase(haystack, 'improvisacion') || hasPhrase(haystack, 'musica en directo'))
  );
}

function classicalProgrammePart(facts: ObservedFacts, known: string[]): boolean {
  const program = facts.programText || facts.description || '';
  const first = /\b(?:primera\s+parte|1\.?\s*[aª]\.?\s*parte|first\s+half)\b/i.exec(program);
  if (!first) return false;
  const rest = program.slice(first.index + first[0].length);
  const second = /\b(?:segunda\s+parte|2\.?\s*[aª]\.?\s*parte|second\s+half)\b/i.exec(rest);
  const firstPart = second ? rest.slice(0, second.index) : rest;
  const requiresConcertWork = songbookRepertoireEvidence(facts).length > 0 || hasPrincipalFilmTribute(facts);
  const hasKnownAuthor = (block: string) =>
    findKnownComposersInText(block).length > 0 || known.some((name) => hasPhrase(fieldFolded(block), name));
  if (!requiresConcertWork) return hasKnownAuthor(firstPart);

  const parts = second ? [firstPart, rest.slice(second.index + second[0].length)] : [firstPart];
  return parts.some((part) => {
    const folded = fieldFolded(part);
    if (attributedSongbookTitles(part).length || popularSongbookRepertoire(folded, false) ||
      /\b(?:bandas? sonoras?|musica (?:de|para el) cine|film music)\b/.test(folded)) return false;
    if (hasClassicalWorkSignal(folded, false) && hasKnownAuthor(part)) return true;
    // A genuinely separate programme part may contain concert works whose
    // titles have no genre noun (e.g. Bolero or Clair de lune). Require an
    // actual two-part programme and independently attributed repertoire,
    // not the mere mention of composers in a description or a film bill.
    return Boolean(second && facts.programText && hasAttributedClassicalPart(part));
  });
}

/** A self-contained part with at least two distinct known authors and explicit
 * work credits throughout. Unresolved entries or observed non-classical
 * repertoire prevent treating the whole part as an autonomous classical block. */
function hasAttributedClassicalPart(part: string): boolean {
  const entries = part.replace(/^[\s:–—-]+/, '').split(/\n+|;\s*/).map((entry) => entry.trim()).filter(Boolean);
  const authors = new Set<string>();
  for (const entry of entries) {
    if (isBiographicalClause(entry)) return false;
    const pair = /^(.+?)(?:\s+[–—-]\s+|:\s*|,\s*|\.{2,}\s*)(.+)$/.exec(entry);
    if (!pair) return false;
    const left = matchComposer(stripTrailingBiographicalYears(pair[1]!.trim()));
    const right = matchComposer(stripTrailingBiographicalYears(pair[2]!.trim().replace(/[.;]+$/, '')));
    if (Boolean(left) === Boolean(right)) return false;
    authors.add((left ?? right)!.canonicalName);
  }
  return authors.size >= 2;
}

function explicitClassicalConcertDeclaration(facts: ObservedFacts): Inclusion | undefined {
  const category = fieldFolded(facts.categoryText);
  const categoryName = foldName(facts.categoryText ?? '');
  if (
    categoryName === 'musica clasica' ||
    (hasWord(category, 'concierto') && hasPhrase(category, 'musica clasica'))
  ) {
    return {
      ruleId: 'explicit-classical-concert',
      evidence: [facts.categoryText ?? ''],
    };
  }
  const fields = [facts.description, facts.programText, facts.categoryText];
  for (const field of fields) {
    const folded = fieldFolded(field);
    if (!folded) continue;
    if (
      hasPhrase(folded, 'concierto de musica clasica') ||
      hasPhrase(folded, 'concierto de musica clasica espanola')
    ) {
      return {
        ruleId: 'explicit-classical-concert',
        evidence: [field ?? ''],
      };
    }
  }
  return undefined;
}

function describedClassicalPerformance(facts: ObservedFacts, _haystack: string): boolean {
  return (
    describedLyricPerformance(facts) ||
    describedConcertWithUnequivocalClassicalRepertoire(facts) ||
    lyricConcertWithExplicitCast(facts)
  );
}

/**
 * A concert/recital whose own ficha shows, together, a live performance,
 * explicit vocal or instrumental performers, and unequivocal opera and/or
 * zarzuela repertoire. Formation, a classical instrument or an evocative title
 * is not enough. Not a mixed-programme block: a coprincipal exclusion still
 * stays uncertain.
 */
function lyricConcertWithExplicitCast(facts: ObservedFacts): boolean {
  const programme = eventProgrammeText(facts);
  if (!hasUnequivocalLyricProgramme(programme)) return false;
  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  if (!hasConcertOrRecitalWord(programme) && !hasConcertOrRecitalIdentity(facts, title, category)) {
    return false;
  }
  return facts.performers.some((item) => isExplicitVocalOrInstrumentRole(item.roleText));
}

function hasUnequivocalLyricProgramme(programme: string): boolean {
  if (!programme) return false;
  if (hasPhrase(programme, 'arias de opera') || hasPhrase(programme, 'romanzas de zarzuela')) return true;
  if (hasPhrase(programme, 'fragmentos de operas') || hasPhrase(programme, 'fragmentos de opera')) return true;
  if (
    hasPhrase(programme, 'temas de zarzuela') ||
    hasPhrase(programme, 'piezas de zarzuela') ||
    hasPhrase(programme, 'selecciones de zarzuela')
  ) return true;
  return (
    hasWord(programme, 'opera') &&
    hasWord(programme, 'zarzuela') &&
    hasConcertOrRecitalWord(programme)
  );
}

/** A narrated performance is not a theatrical musical just because the venue
 * uses a broad category. Require positive concert/performance, narration,
 * musical cast and attributed repertoire of this event, not an actor or a
 * classical soundtrack. Explicit dance/musical identities still override. */
function hasNarratedClassicalConcert(facts: ObservedFacts): boolean {
  const programme = eventProgrammeText(facts);
  const narration = /\b(?:narracion|narrador(?:a|es|as)?|narrad[oa]s?)\b/;
  if (!narration.test(programme) && !facts.performers.some((person) => narration.test(fieldFolded(person.roleText)))) {
    return false;
  }
  const livePerformance = /\b(?:interpreta(?:n|ra|ran)?|interpretacion)\s+(?:(?:integra|integral)\s+)?(?:en directo|en vivo)\b/.test(programme);
  if (!livePerformance && (!hasConcertOrRecitalWord(programme) || hasAccompanimentFraming(programme))) return false;
  if (!hasProgrammeLinkedMusicalEnsemble(facts)) return false;
  return knownClassicalNames({
    ...facts, title: '', seriesText: undefined, composers: [],
    description: narrativeClauses(facts.description ?? '').filter((clause) => !isBiographicalClause(clause)).join(' '),
  }).length > 0;
}

function isExplicitVocalOrInstrumentRole(roleText: string | undefined): boolean {
  if (lyricVocalFamily(roleText)) return true;
  const role = fieldFolded(roleText);
  if (!role) return false;
  return (
    hasWord(role, 'piano') ||
    hasWord(role, 'pianista') ||
    hasWord(role, 'violin') ||
    hasWord(role, 'violinista') ||
    hasWord(role, 'viola') ||
    hasWord(role, 'violonchelo') ||
    hasWord(role, 'chelo') ||
    hasWord(role, 'cello') ||
    hasWord(role, 'flauta') ||
    hasWord(role, 'clarinete') ||
    hasWord(role, 'marimba') ||
    hasWord(role, 'trombon') ||
    hasWord(role, 'guitarra') ||
    hasWord(role, 'clave')
  );
}

function describedLyricPerformance(facts: ObservedFacts): boolean {
  const programme = eventProgrammeText(facts);
  if (!programme) return false;
  const performs = /interpreta/.test(programme);
  const lyricRepertoire =
    hasWord(programme, 'opera') ||
    hasWord(programme, 'zarzuela') ||
    hasPhrase(programme, 'temas de zarzuela');
  return performs && lyricRepertoire;
}

/**
 * Concert of THIS event: performance declaration + the musicians who play it +
 * unequivocal classical repertoire. Used both as an inclusion and as a
 * substantial classical block. A passing lyric mention in a mixed bill is not
 * enough — that stays on describedLyricPerformance, which does not count as a
 * mixed-programme block.
 */
function describedConcertWithUnequivocalClassicalRepertoire(facts: ObservedFacts): boolean {
  return (
    hasThisEventPerformanceDeclaration(facts) &&
    hasProgrammeLinkedMusicalEnsemble(facts) &&
    hasUnequivocalClassicalRepertoireOfThisEvent(facts)
  );
}

function eventProgrammeText(facts: ObservedFacts): string {
  return `${fieldFolded(facts.programText)} ${fieldFolded(narrativeClauses(facts.description ?? '').filter((clause) => !isBiographicalClause(clause)).join(' '))}`
    .replace(/\bteatro (?:de la )?zarzuela\b/g, '')
    .trim();
}

function hasThisEventPerformanceDeclaration(facts: ObservedFacts): boolean {
  const title = fieldFolded(facts.title);
  const category = fieldFolded(facts.categoryText);
  if (hasConcertOrRecitalIdentity(facts, title, category)) return true;
  const programme = eventProgrammeText(facts);
  return hasPhrase(programme, 'interpretado por') || hasPhrase(programme, 'repertorio de');
}

/**
 * Ensemble or musicians performing THIS event. Structured performers[] when
 * the adapter extracted them; otherwise programme language that names the
 * formation as the one interpreting the concert. Bare "orquesta", "cuerdas"
 * or "piano", and accompaniment framing ("acompañado por"), are not enough.
 */
function hasProgrammeLinkedMusicalEnsemble(facts: ObservedFacts): boolean {
  if (facts.performers.some((item) => isLiveMusicalPerformer(item))) return true;
  const programme = eventProgrammeText(facts);
  if (!programme) return false;
  if (hasAccompanimentFraming(programme) && !hasPhrase(programme, 'interpretado por')) {
    return false;
  }
  if (hasPhrase(programme, 'cuarteto de cuerdas')) return true;
  if (hasPhrase(programme, 'solistas de la orquesta')) return true;
  return hasPhrase(programme, 'interpretado por') && hasConcertEnsembleNoun(programme);
}

function hasAccompanimentFraming(programme: string): boolean {
  return (
    hasPhrase(programme, 'acompanad') ||
    hasPhrase(programme, 'acompanamiento') ||
    hasPhrase(programme, 'en el foso')
  );
}

function hasConcertEnsembleNoun(programme: string): boolean {
  return (
    hasWord(programme, 'orquesta') ||
    hasWord(programme, 'cuarteto') ||
    hasWord(programme, 'solistas') ||
    hasWord(programme, 'ensemble') ||
    hasWord(programme, 'filarmonica') ||
    hasWord(programme, 'octeto') ||
    hasWord(programme, 'quinteto')
  );
}

/**
 * Repertoire of THIS concert, not a biographical aside. Viennese New Year
 * programmes name the dance-music forms and the salon tradition without
 * listing Strauss; that block is still unequivocal classical repertoire.
 */
function hasUnequivocalClassicalRepertoireOfThisEvent(facts: ObservedFacts): boolean {
  const programme = eventProgrammeText(facts);
  if (!programme) return false;
  if (hasUnequivocalLyricProgramme(programme)) return true;
  const vienneseForms =
    (hasWord(programme, 'valses') || hasWord(programme, 'vals') || hasWord(programme, 'walzer')) &&
    (hasWord(programme, 'mazurkas') ||
      hasWord(programme, 'mazurcas') ||
      hasWord(programme, 'polkas') ||
      hasWord(programme, 'polcas'));
  const vienneseTradition =
    hasWord(programme, 'viena') ||
    hasPhrase(programme, 'salon vienes') ||
    hasPhrase(programme, 'salones vieneses') ||
    hasWord(programme, 'vieneses') ||
    hasWord(programme, 'vienes');
  const presentedAsProgramme =
    hasPhrase(programme, 'repertorio de') ||
    hasPhrase(programme, 'interpretado por') ||
    hasWord(programme, 'protagonistas');
  return vienneseForms && vienneseTradition && presentedAsProgramme;
}

function academicContemporary(facts: ObservedFacts, haystack: string): boolean {
  const title = foldName(facts.title);
  if (
    hasPhrase(haystack, 'festival coma') ||
    hasPhrase(title, 'coma 26')
  ) {
    return true;
  }
  const category = fieldFolded(facts.categoryText);
  const contemporary =
    hasPhrase(category, 'musica contemporanea') || hasPhrase(haystack, 'repertorio musical contemporaneo');
  if (!contemporary) return false;
  return (
    hasWord(haystack, 'ensemble') ||
    hasWord(haystack, 'festival') ||
    hasWord(haystack, 'estreno') ||
    hasPhrase(haystack, 'nuevas obras')
  );
}

function classicalConcertSeries(facts: ObservedFacts, haystack: string): Inclusion | undefined {
  const title = fieldFolded(facts.title);
  const description = fieldFolded(facts.description);
  const namedCycle = classicalSeriesIdentity(facts);
  const chamberCycle = chamberMusicConcertCycle(title, haystack);
  const historicalCycle = historicalPerformanceConcertCycle(facts, title, haystack);
  const concertCue =
    hasConcertOrRecitalWord(title) ||
    hasPhrase(haystack, 'serie de conciertos') ||
    (description.length > 0 && hasConcertOrRecitalWord(description)) ||
    Boolean(namedCycle) ||
    chamberCycle ||
    historicalCycle;
  if (!concertCue) return undefined;

  const seriesCue =
    Boolean(namedCycle) ||
    chamberCycle ||
    historicalCycle ||
    hasPhrase(haystack, 'domingos de camara') ||
    hasPhrase(haystack, 'liceo de camara') ||
    hasPhrase(haystack, 'musica de camara') ||
    hasPhrase(haystack, 'festival de piano') ||
    hasPhrase(haystack, 'festival internacional de piano') ||
    hasPhrase(haystack, 'ciclo de organo') ||
    hasPhrase(haystack, 'conciertos de organo') ||
    hasPhrase(haystack, 'ciclo internacional de organo') ||
    hasPhrase(haystack, 'ciclo de grandes autores');
  if (!seriesCue) return undefined;

  return {
    ruleId: 'classical-concert-series',
    evidence: [
      namedCycle
      ?? (historicalCycle ? (facts.seriesText ?? facts.title) : undefined)
      ?? facts.seriesText
      ?? facts.categoryText
      ?? facts.title,
    ],
  };
}

/**
 * Auditorio listings put the cycle in the event title and leave seriesText empty.
 * Only named classical cycles, never season codes (OCNE. Sinfónico 01) or
 * mixed series (Impacta, CNDM, La Filarmónica). Not description: a talk may
 * mention Universo Barroco.
 */
const TITLE_CLASSICAL_CYCLES = [
  'ibermusica',
  'fundacion scherzo',
  'festival alicia de larrocha',
  'festival internacional de piano',
];

function classicalSeriesIdentity(facts: ObservedFacts): string | undefined {
  const seriesFields = [facts.seriesText, facts.categoryText].filter(Boolean) as string[];
  for (const field of seriesFields) {
    const folded = fieldFolded(field);
    if (
      hasPhrase(folded, 'universo barroco') ||
      hasPhrase(folded, 'universo beethoven') ||
      hasPhrase(folded, 'series 20/21') ||
      hasPhrase(folded, 'series 20 21') ||
      hasPhrase(folded, 'liceo de camara') ||
      hasPhrase(folded, 'en clave de concierto') ||
      hasPhrase(folded, 'ciclo de lied') ||
      hasPhrase(folded, 'generacion musical del 27') ||
      hasPhrase(folded, 'bach vermut') ||
      hasPhrase(folded, 'les arts en madrid') ||
      hasPhrase(folded, 'fronteras') ||
      folded === 'lied' ||
      officialSchoolConcertCycle(field) ||
      matchesTitleClassicalCycle(field)
    ) {
      return field;
    }
  }
  if (facts.title) {
    const title = foldName(facts.title);
    if (
      matchesTitleClassicalCycle(facts.title) ||
      officialSchoolConcertCycle(facts.title) ||
      hasPhrase(title, 'miniclasica descubriendo el clasicismo') ||
      hasPhrase(title, 'miniclasica descubriendo la musica antigua')
    ) {
      return facts.seriesText && officialSchoolConcertCycle(facts.seriesText)
        ? facts.seriesText
        : facts.title;
    }
  }
  return undefined;
}

/**
 * Named concert cycles whose official identity is itself classical/academic.
 * Matching is prefix/exact on the cycle name, not a venue or source shortcut.
 *
 * - Da Camera: monthly chamber-music concerts of the school's chamber institute.
 * - Solistas del Siglo XXI: Radio Clásica recital series of the school.
 * - Interpretación Histórica: HIP concert cycle (Renaissance / Baroque / Classicism).
 */
function officialSchoolConcertCycle(text: string): boolean {
  const named = foldName(text);
  return (
    named === 'da camera' ||
    named.startsWith('ciclo da camera') ||
    named.startsWith('da camera ') ||
    named.startsWith('solistas del siglo xxi') ||
    named.startsWith('interpretacion historica')
  );
}

function chamberMusicConcertCycle(title: string, haystack: string): boolean {
  const cycle =
    hasWord(title, 'ciclo') ||
    hasPhrase(haystack, 'un ciclo para') ||
    hasPhrase(haystack, 'ciclo de conciertos');
  if (!cycle) return false;
  return (
    hasPhrase(haystack, 'musica de camara') ||
    hasPhrase(haystack, 'repertorio esencial de camara') ||
    hasPhrase(haystack, 'repertorio de camara') ||
    hasPhrase(haystack, 'formaciones de camara')
  );
}

function historicalPerformanceConcertCycle(
  facts: ObservedFacts,
  title: string,
  haystack: string,
): boolean {
  const identity = `${title} ${fieldFolded(facts.seriesText)} ${fieldFolded(facts.categoryText)}`;
  if (!hasPhrase(identity, 'interpretacion historica') && !hasPhrase(haystack, 'interpretacion historica')) {
    return false;
  }
  const era =
    hasWord(haystack, 'renacimiento') ||
    hasWord(haystack, 'barroco') ||
    hasWord(haystack, 'clasicismo') ||
    hasPhrase(haystack, 'repertorio antiguo') ||
    hasPhrase(haystack, 'musica antigua');
  if (!era) return false;
  return (
    hasConcertOrRecitalWord(haystack) ||
    hasPhrase(haystack, 'ciclo de conciertos') ||
    hasWord(title, 'conjuntos')
  );
}

function matchesTitleClassicalCycle(text: string): boolean {
  const named = foldName(text);
  return TITLE_CLASSICAL_CYCLES.some((cycle) => named.includes(foldName(cycle)));
}

function titleNamesZarzuela(title: string): boolean {
  return hasWord(title, 'zarzuela') || hasWord(title, 'zarzuelita');
}

function knownClassicalNames(facts: ObservedFacts): string[] {
  const names = [
    ...facts.composers.map((item) => item.name),
    ...facts.works.flatMap((item) => (item.composerName ? [item.composerName] : [])),
  ];
  const matched: string[] = [];
  for (const name of names) {
    const hit = matchComposer(name);
    if (hit) matched.push(hit.canonicalName);
  }
  // Explicit work attribution is the authoritative repertoire surface.
  // Historical references inside the commentary or a work title cannot add
  // different authors to the classification evidence.
  if (facts.works.some((work) => work.composerName) && matched.length) return [...new Set(matched)];
  const description = stripNonRepertoireEntityNames(
    facts.description?.replace(
      /[»”"]\s*,?\s*(?:de|by\s+)?[\p{Lu}][\p{L}’'-]+\s+[\p{Lu}][\p{L}’'-]+(?=[.;]|$)/gu,
      '',
    ),
    facts,
  );
  const educationalBrandWithoutRepertoire =
    names.length === 0 &&
    !facts.programText?.trim() &&
    Boolean(
      description &&
      (
        hasPhrase(fieldFolded(description), 'programa educativo') ||
        hasPhrase(fieldFolded(description), 'titulo identifica el programa')
      ) &&
      (
        hasPhrase(fieldFolded(description), 'no declara obras') ||
        hasPhrase(fieldFolded(description), 'no incluye obras') ||
        hasPhrase(fieldFolded(description), 'sin obras de')
      )
    );
  for (const item of findKnownComposersInText(facts.programText ?? '', 'program')) {
    matched.push(item.canonicalName);
  }
  const editorial = [
    educationalBrandWithoutRepertoire ? undefined : description,
    educationalBrandWithoutRepertoire ? undefined : stripNonRepertoireEntityNames(facts.title, facts),
    educationalBrandWithoutRepertoire ? undefined : facts.seriesText,
  ];
  for (const text of editorial) {
    if (!text) continue;
    for (const item of findKnownComposersInText(text, 'narrative')) matched.push(item.canonicalName);
  }
  return [...new Set(matched)];
}

function stripNonRepertoireEntityNames(
  text: string | undefined,
  facts: ObservedFacts,
): string | undefined {
  if (!text) return text;
  const entityNames = [
    ...facts.performers.map((item) => item.name),
    facts.organizerText,
    facts.venueText,
  ]
    .filter((value): value is string => Boolean(value?.trim()))
    .sort((left, right) => right.length - left.length);

  let cleaned = text;
  for (const entityName of entityNames) {
    const name = entityName.trim();
    if (name.length < 4) continue;
    cleaned = cleaned.replaceAll(name, ' ');
  }
  return cleaned;
}

function hasFlamencoPalo(haystack: string): boolean {
  return (
    hasWord(haystack, 'bulerias') ||
    hasWord(haystack, 'rondeña') ||
    hasWord(haystack, 'rondena') ||
    hasWord(haystack, 'farruca') ||
    hasWord(haystack, 'seguiriyas') ||
    hasWord(haystack, 'seguiriya') ||
    hasWord(haystack, 'minera') ||
    hasWord(haystack, 'solea') ||
    hasWord(haystack, 'taranta')
  );
}

function exclusion(
  ruleId: string,
  evidence: string[],
  overridesClassical: boolean,
  coprincipal = false,
): Exclusion {
  return { ruleId, evidence: evidence.filter(Boolean), overridesClassical, coprincipal };
}

function classicalProgrammeEvidence(facts: ObservedFacts): string[] {
  return [
    ...(facts.programText ? [`programText: ${facts.programText}`] : []),
    ...facts.works.map((work) => `works: ${[work.composerName, work.title].filter(Boolean).join(': ')}`),
  ];
}

function flattenEvidence(items: Array<{ evidence: string[] }>): string[] {
  return [...new Set(items.flatMap((item) => item.evidence).filter(Boolean))];
}

function resolution(
  value: Eligibility,
  method: Resolution<Eligibility>['method'],
  ruleId: string,
  evidence: string[],
): Resolution<Eligibility> {
  return { value, method, ruleId, evidence };
}
