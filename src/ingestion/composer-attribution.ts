import { CONTEXTUAL_COMPOSER_RELATIONS } from './contextual-composer-relations.ts';
import { collapseWhitespace } from './html.ts';
import {
  composerIdentityKeys,
  matchesIdentitySet,
} from './composer-lists.ts';
import {
  findKnownComposersInText,
  matchComposer,
  stripTrailingBiographicalYears,
  type ComposerKnowledge,
} from './knowledge/composers.ts';
import type { ObservedComposer } from './observed.ts';
import {
  isEditorialNoteLegend,
  looksLikeComposerLine,
  looksLikeEnsembleName,
  looksLikeInstrumentOnly,
  looksLikeMovementLine,
  looksLikeNonWorkCredit,
  isUnreliableComposerName,
  looksLikeTextCredit,
  looksLikeUnequivocalWorkLine,
  parseExplicitTitleAuthorWork,
} from './observed-cleanup.ts';

/**
 * Conservative attribution of a name to the repertoire of the current event.
 *
 * A known composer appearing somewhere in `programText` is not enough.
 * Enrichment and composer-AI share this helper so they cannot drift:
 * only names in an attribution frame of the current programme are promoted.
 */

/** Structural provenance of an attributed name. Used internally to require
 * stronger evidence for unknown spellings than for knowledge-base hits. */
export type AttributionFrame =
  | 'labelled-credit'
  | 'repertoire-list'
  | 'composer-heading'
  | 'quoted-work-de'
  | 'work-de'
  | 'dash-name-work'
  | 'colon-name-work';

export type AttributedComposerName = {
  name: string;
  evidence: string;
  frame: AttributionFrame;
};

/** Where the text came from. Editorial titles are not programme copy. */
export type AttributionSurface = 'programme' | 'title';

/**
 * `obras de X` is a credit even after `de` (`transcripciones … de obras de`).
 * `Música de X` is a credit; `Conservatorio … de Música de Madrid` is not.
 */
const OBRAS_CREDIT = /\bobras?\s+(?:de|del|:)\s*:?\s*([^;\n]+)/giu;
const MUSICA_CREDIT =
  /(?<!\bde\s)\bm[uú]sica(?:\s+y\s+(?:libreto|texto|letra))?\s+(?:de|del|:)\s*:?\s*([^;\n]+)/giu;
const COMPOSICION_CREDIT = /\bcomposici[oó]n(?:es)?\s+(?:de|del|:)\s*:?\s*([^;\n]+)/giu;
const NAME_WORK_SEPARATOR =
  /(?:^|[\n;]|[.!?]\s)([^\n;]{2,80}?)(\s+(?:—|–|\s-\s)|\s*(?<!\d):(?!\d))\s+([^\n]+?)(?=\.(?:\s+\p{Lu})|$)/gmu;
const COMPOSER_LABEL = /\bcompositor(?:a|es)?\s*:\s*([^.\n]+)/giu;
const AUTORES_COMO =
  /\b(?:autores?|compositores?)\b(?:(?![.]).){0,80}?\bcomo\s+([^\n]+?)(?:\s*,\s*cuyas|\s*,\s*que|$)/gimu;
const SENTENCE_AFTER_WORD = /(?<=\p{L}{2,}|\))[.…](?=\s+\p{Lu})/u;
const ATTRIBUTION_FRAME_LEFT =
  /\b(?:obras?|m[uú]sica|composici[oó]n(?:es)?|compositores?|autores?)\s+(?:de|del|:)\s*$/iu;
const NON_PERSON_HEAD =
  /^(?:festival|festivales|certamen|ciclo|temporada|encuentro|encuentros|jornadas|concurso|muestra|plaza|calle|avenida|paseo|metro|estacion|sala|hall|teatro|auditorio|iglesia|basilica|conservatorio|escuela|instituto|universidad|fundacion|real)\b/i;
const ORDINAL_FESTIVAL = /^(?:x{0,3}(?:ix|iv|v?i{0,3})|\d{1,2}(?:[ªºo]|er|o)?)\s+festival\b/i;
const LIST_SPLIT = /\s*[-–—·•]\s*/u;
const NAME_LIST_SPLIT = /\s*,\s*|\s+y\s+|\s+e\s+(?=\p{Lu})/u;
const NAME_PARTICLE = /^(?:de|del|des|la|las|los|le|van|von|di|da|el)$/i;
/** Generic tokens that can appear capitalized in `Obras de …` without being people. */
const LABELLED_LIST_GENERIC =
  /^(?:otros|otras|autores?|compositores?|espa[ñn]oles?|frances[ea]s?|italian[oa]s?|alemanes?|ingles[ea]s?|m[uú]sica|c[aá]mara|cl[aá]sica|contempor[aá]nea|barroca|rom[aá]ntica|programa|obras?|ciclo|temporada|festival|varios)$/iu;
const WORK_GENRE =
  /\b(?:concierto|concerto|sinfon[ií]a|symphony|sonata|suite|quinteto|cuarteto|tr[ií]o|obertura|ouverture|r[eé]quiem|misa|invitatorio|toccata|fuga|preludio|nocturne|mazurka|scherzo|impromptu|variaciones|cantata|oratorio|fantas[ií]a)\b/i;
const ENSEMBLE_TAIL =
  /\b(?:orquesta|orquestra|orchestra|orchester|coro|choir|filarm[oó]nica|ensemble|ensamble|camerata|cuarteto|quinteto|tr[ií]o)\s*$/i;
const LEADING_ARTICLE = /^(?:el|la|los|las|le|les|the|a|an|un|una|der|die|das)$/i;
const BARE_ARTICLE = /^(?:el|la|los|las)$/i;
const CATALOG = /\b(?:bwv|hwv|hob\.?|op\.?\s*\d|opus\s+\d|d\s*\d{2,}|k\.?\s*\d|kv\.?\s*\d)\b/i;
const MASKED_WORK_TITLE = '[obra observada]';

const NON_COMPOSER_ROLES = [
  'director', 'directora', 'director musical', 'direccion musical', 'solista',
  'interprete', 'piano', 'pianista', 'violin', 'violinista', 'viola',
  'violonchelo', 'cello', 'clave', 'clavecin', 'organista', 'organo',
  'soprano', 'tenor', 'baritono', 'mezzosoprano', 'flauta', 'oboe',
  'clarinete', 'guitarra', 'arreglista', 'arreglos', 'arranger',
] as const;

const CONTEXTUAL_PREFIXES = [
  ...CONTEXTUAL_COMPOSER_RELATIONS,
  'libreto de', 'libreto', 'texto de', 'texto del', 'textos de', 'letra de',
  'poema de', 'poemas de', 'poesia de', 'poesias de', 'version de', 'adaptacion de',
  'transcripcion para piano solo de', 'transcripcion para piano de',
  'realizadas por', 'realizado por', 'transcripcion de', 'transcripciones de',
  'arreglo de', 'arreglos de', 'orquestacion de',
  'trabajo con', 'colaboro con', 'estudio con', 'alumno de', 'alumna de',
  'contemporaneo de', 'contemporanea de', 'rival de',
  'influido por', 'influida por',
] as const;

const CAREER_WORK_PREFIX =
  /(?:^| )(?:(?:ha|habia|habiendo) )?(?:estreno|estrenado|interpreto|interpretado|encargo|encargado)(?: una| varias)?$/u;
const INLINE_NON_MUSIC_CREDIT =
  /(?:,?\s+(?:junto\s+a\s+)?)(?=libreto\b|textos?\b|letra\b|poemas?\b|poes[ií]a\b|versi[oó]n\b|adaptaci[oó]n\b|premio\b)/i;
const TITLE_CONTEXTUAL_DE =
  /(?:tema|un tema|sobre un tema|basad[oa]|inspirad[oa]|homenaje)\s+$/iu;
/** Prose/institutional constructions where the final "de X" is not authorship. */
const WORK_DE_EDITORIAL_CONTEXT =
  /\b(?:colaboraci[oó]n\s+con|instituto|fundaci[oó]n|centro\s+cultural|ministerio)\b/iu;
const CREDIT_LABEL_TITLE =
  /^(?:libreto|textos?(?:\s+del)?|letra|poemas?|poes[ií]as?|versi[oó]n|adaptaci[oó]n|transcripci[oó]n(?:es)?|arreglos?|orquestaci[oó]n)\b/i;
const PERFORMER_LINE =
  /^(?:solistas?|directora?|director\s*\/\s*concertino|actor(?:\s+y\s+solista)?|int[ée]rpretes?)\s*:/i;
const WORK_ANNOTATION =
  /\s*\((?:(?:obra de )?estreno|versi[oó]n|adaptaci[oó]n)[^)]*\)\s*$/iu;
const BARE_WORK_LABEL =
  /^(?:(?:el|la|los|las|un|una)\s+)?(?:concierto|concerto|recital|audici[oó]n|sesi[oó]n|gala|ciclo|programa|sinfon[ií]a|symphony|sonata|suite|quinteto|cuarteto|tr[ií]o|obertura|ouverture|r[eé]quiem|misa|invitatorio|toccata|fuga|preludio|nocturne|mazurka|scherzo|impromptu|variaciones|cantata|oratorio|fantas[ií]a)(?:\s+(?:de(?:l|\s+(?:la|los|las))?|by))?$/i;

/**
 * Names that sit in a current-programme attribution frame.
 * Unknown spellings are kept so composer AI can complete them; known aliases
 * are resolved by `findAttributedKnownComposers`.
 */
export function extractAttributedComposerNames(
  text: string,
  surface: AttributionSurface = 'programme',
): AttributedComposerName[] {
  const source = text.replace(/\r\n/g, '\n');
  if (!source.trim()) return [];
  const found: AttributedComposerName[] = [
    ...fromRepertoireLists(source),
    ...fromLabelledCredits(source),
    ...fromWorkDeComposer(source, surface),
    ...fromNameWorkSeparators(source, surface),
    ...fromComposerHeadings(source),
  ];
  return uniqueAttributedNames(found);
}

/** Known composers whose mention is attributed to this event's repertoire. */
export function findAttributedKnownComposers(
  text: string,
  surface: AttributionSurface = 'programme',
): ComposerKnowledge[] {
  const found: ComposerKnowledge[] = [];
  const seen = new Set<string>();
  for (const item of attributedProgrammeComposers(text, surface)) {
    const known = matchComposer(item.name);
    if (!known || seen.has(known.canonicalName)) continue;
    seen.add(known.canonicalName);
    found.push(known);
  }
  return found;
}

/**
 * Names attributed to the current programme. Known aliases become the
 * canonical knowledge spelling; unknown spellings in a strong frame keep
 * the source form so enrichment can complete a list without inventing.
 */
export function attributedProgrammeComposers(
  text: string,
  surface: AttributionSurface = 'programme',
): ObservedComposer[] {
  const found: ObservedComposer[] = [];
  const seen = new Set<string>();
  for (const span of extractAttributedComposerNames(text, surface)) {
    if (clearlyNonComposerContext(span.name, span.evidence)) continue;
    const known = composersMentionedInNameSlot(span.name);
    if (known.length > 0) {
      for (const knowledge of known) {
        if (seen.has(knowledge.canonicalName)) continue;
        seen.add(knowledge.canonicalName);
        found.push({ name: knowledge.canonicalName });
      }
      continue;
    }
    const name = collapseWhitespace(stripTrailingBiographicalYears(span.name) || span.name);
    if (span.frame === 'colon-name-work') continue;
    if (span.frame === 'work-de' && !matchComposer(name) && name.split(/\s+/).length === 1) continue;
    if (!looksLikePromotableUnknownName(name, span.evidence, span.frame)) continue;
    const key = foldName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    found.push({ name });
  }
  return found;
}

/**
 * An AI evidence span must itself show that `name` is attributed to the
 * current programme. A bare mention, a libretto credit, or a biographical
 * aside is not enough even if the same name exists in the knowledge base.
 */
export function isComposerMentionAttributed(name: string, evidence: string): boolean {
  // Preserve block/line boundaries: flattening would join a musical credit
  // to a later libretto/poem and manufacture a new WORK de AUTHOR reading.
  const sourceEvidence = evidence.trim();
  if (!name.trim() || !sourceEvidence) return false;
  if (clearlyNonComposerContext(name, sourceEvidence)) return false;
  return attributedProgrammeComposers(sourceEvidence).some((item) => sameComposerMention(name, item.name));
}

export function clearlyNonComposerContext(name: string, evidence: string): boolean {
  const foldedEvidence = foldName(evidence);
  const aliases = matchComposer(name)?.aliases ?? [name];
  let contextual = false;
  for (const alias of aliases) {
    const foldedAlias = foldName(alias);
    if (!foldedAlias) continue;
    const padded = ` ${foldedEvidence} `;
    let start = 0;
    while (start < padded.length) {
      const index = padded.indexOf(` ${foldedAlias} `, start);
      if (index < 0) break;
      start = index + foldedAlias.length + 1;
      const before = foldedEvidence.slice(0, Math.max(0, index)).trimEnd();
      const after = foldedEvidence.slice(index + foldedAlias.length).trimStart();
      const nonMusical = CONTEXTUAL_PREFIXES.some((prefix) => before.endsWith(foldName(prefix))) ||
        CAREER_WORK_PREFIX.test(before) || NON_COMPOSER_ROLES.some((role) => after === foldName(role));
      // Role evidence belongs to this mention, never to the person globally.
      if (!nonMusical) return false;
      contextual = true;
    }
  }
  return contextual;
}

function fromLabelledCredits(text: string): AttributedComposerName[] {
  const found: AttributedComposerName[] = [];
  for (const pattern of [OBRAS_CREDIT, MUSICA_CREDIT, COMPOSICION_CREDIT, COMPOSER_LABEL, AUTORES_COMO]) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const matchEnd = (match.index ?? 0) + match[0].length;
      const rawList = clipLabelledList(
        extendLabelledListAcrossLines(text, matchEnd, match[1] ?? ''),
      );
      // “Música de Cámara y Canción” describes genres, not author slots.
      // Reject the frame at its head so a later capitalized genre cannot
      // re-enter it as an unknown surname.
      if (pattern === MUSICA_CREDIT && /^(?:c[aá]mara|canci[oó]n|ballet|[oó]pera|zarzuela|cine)\b/iu.test(rawList)) continue;
      const evidence = collapseWhitespace(rawList) || collapseWhitespace(match[0] ?? '');
      if (!rawList.trim() || !evidence) continue;
      if (careerPrefixBefore(text, match.index ?? 0)) continue;
      if (nonMusicCreditBefore(text, match.index ?? 0)) continue;
      const repertoire = parseRepertoireList(rawList);
      if (repertoire) {
        const listEvidence = collapseWhitespace(rawList);
        for (const name of repertoire) found.push({ name, evidence: listEvidence || evidence, frame: 'labelled-credit' });
        continue;
      }
      for (const name of contiguousCreditNames(rawList)) {
        found.push({ name, evidence, frame: 'labelled-credit' });
      }
    }
  }
  return found;
}

function fromWorkDeComposer(
  text: string,
  surface: AttributionSurface,
): AttributedComposerName[] {
  if (surface === 'title') return [];
  const found: AttributedComposerName[] = [];
  for (const line of programmeLines(text)) {
    if (
      PERFORMER_LINE.test(line) ||
      looksLikeTextCredit(line) ||
      looksLikeNonWorkCredit(line.replace(/^\*+\s*/, '')) ||
      isEditorialNoteLegend(line)
    ) {
      continue;
    }
    if (isLabelledCreditLine(line)) continue;
    // A later sentence labelled as libretto/poetry is a different credit.
    // Do not split arbitrary dots: they also belong to initials and movements.
    const musicalPart = line.split(/[.;]\s+(?=(?:libreto|textos?|letra|poemas?|poes[ií]a|arreglos?)\s+(?:de|del|:))/iu)[0] ?? line;
    const parsed = parseWorkDeComposerLine(musicalPart);
    if (!parsed) continue;
    found.push({
      name: parsed.composerName,
      evidence: line,
      frame: parsed.quoted ? 'quoted-work-de' : 'work-de',
    });
  }
  return found;
}

function isLabelledCreditLine(line: string): boolean {
  return (
    /^(?:obras?|m[uú]sica(?:\s+y\s+(?:libreto|texto|letra))?|composici[oó]n(?:es)?)\s+(?:de|del|:)/i.test(line)
    || /^compositor(?:a|es)?\s*:/i.test(line)
  );
}

function parseWorkDeComposerLine(
  line: string,
): { title: string; composerName: string; quoted: boolean } | undefined {
  const cleaned = stripTrailingWorkAnnotation(line);
  if (!cleaned) return undefined;
  const quoted = parseQuotedWorkDeAuthor(cleaned);
  if (quoted) return { ...quoted, quoted: true };
  const known = parseExplicitTitleAuthorWork(cleaned);
  if (known) return { ...known, quoted: false };
  const unknown = parseUnknownWorkDeAuthor(cleaned);
  return unknown ? { ...unknown, quoted: false } : undefined;
}

function parseQuotedWorkDeAuthor(line: string): { title: string; composerName: string } | undefined {
  const match = /^\s*[«“”"'](.+?)[»“”"']\s+(?:de|by)\s+(.+?)\s*$/u.exec(line);
  if (!match?.[1] || !match[2]) return undefined;
  const title = collapseWhitespace(match[1]);
  const composerName = collapseWhitespace(stripTrailingWorkAnnotation(match[2]));
  if (!title || !composerName) return undefined;
  if (clearlyNonComposerContext(composerName, line)) return undefined;
  if (looksLikeEditorialMaterial(composerName) || looksLikeWorkTitle(composerName)) return undefined;
  const known = matchComposer(composerName);
  const words = composerName.split(/\s+/).filter(Boolean);
  // In the ambiguous quoted "WORK de X" frame, an unknown capitalized phrase
  // beginning with an article is more likely to be another work title
  // ("La Vida Breve") than a person. Known composers remain admissible.
  if (!known && LEADING_ARTICLE.test(words[0] ?? '')) return undefined;
  if (!known && !looksLikePromotableUnknownName(composerName, line)) return undefined;
  if (words.filter((word) => !NAME_PARTICLE.test(word)).length < 2 && !known) {
    return undefined;
  }
  return { title, composerName };
}

function parseUnknownWorkDeAuthor(line: string): { title: string; composerName: string } | undefined {
  const matches = [...line.matchAll(/\s+(?:de|by)\s+/gi)];
  let best: { title: string; composerName: string; score: number } | undefined;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index]!;
    if (match.index === undefined) continue;
    const rawTitle = collapseWhitespace(line.slice(0, match.index));
    const rawAuthor = collapseWhitespace(stripTrailingWorkAnnotation(line.slice(match.index + match[0].length)));
    if (!rawTitle || !rawAuthor) continue;
    // "Obra conservada en Cancionero Musical de Palacio" names a source, not a person.
    if (/\bconservad[oa]s?\s+en\b/iu.test(rawTitle)) continue;
    if (/(?<!\d):\s+\S/.test(rawTitle)) continue;
    if (TITLE_CONTEXTUAL_DE.test(`${rawTitle} `)) continue;
    if (looksLikeMovementLine(rawTitle)) continue;
    if (WORK_DE_EDITORIAL_CONTEXT.test(rawTitle)) continue;
    if (CREDIT_LABEL_TITLE.test(rawTitle) || looksLikeEditorialMaterial(rawTitle)) continue;
    if (looksLikeEditorialMaterial(rawAuthor) || looksLikeWorkTitle(rawAuthor)) continue;

    const completed = completeAuthorFromTitle(rawTitle, rawAuthor);
    const title = completed.title;
    const composerName = completed.author;
    if (!title || !composerName) continue;
    if (CREDIT_LABEL_TITLE.test(title) || looksLikeEditorialMaterial(title)) continue;
    // Completing a particle-name can leave "Concierto del". That is
    // still a bare format label, not a work attributed to Día de Europa.
    if (BARE_WORK_LABEL.test(title)) continue;
    if (looksLikeEnsembleName(composerName)) continue;
    if (clearlyNonComposerContext(composerName, line)) continue;

    const strongWork = looksLikeUnequivocalWorkLine(title) || looksLikeWorkTitle(title);
    if (!strongWork) continue;
    if (
      !matchComposer(composerName)
      && !looksLikePromotableUnknownName(composerName, `${title} de ${composerName}`)
    ) continue;

    const contentWords = composerName.split(/\s+/).filter((word) => !NAME_PARTICLE.test(word));
    if (!matchComposer(composerName) && contentWords.length < 2 && /\s+(?:de|by)\s+/i.test(title)) {
      continue;
    }

    const score = matchComposer(composerName) ? 3 : contentWords.length >= 2 ? 2 : 1;
    if (!best || score > best.score) best = { title, composerName, score };
    if (score >= 2) break;
  }
  return best ? { title: best.title, composerName: best.composerName } : undefined;
}

function completeAuthorFromTitle(title: string, author: string): { title: string; author: string } {
  const titleWords = title.split(/\s+/).filter(Boolean);
  const authorWords = author.split(/\s+/).filter(Boolean);
  if (titleWords.length === 0 || authorWords.length === 0) return { title, author };

  let end = titleWords.length - 1;
  const particles: string[] = [];
  while (end >= 0 && NAME_PARTICLE.test(titleWords[end]!)) {
    particles.unshift(titleWords[end]!);
    end -= 1;
  }
  const given = end >= 0 ? titleWords[end] : undefined;
  if (!given || !looksLikeAbsorbableGivenName(given)) return { title, author };
  const remainderTitle = titleWords.slice(0, end).join(' ');
  if (!remainderTitle) return { title, author };
  if (!looksLikeUnequivocalWorkLine(remainderTitle) && !looksLikeWorkTitle(remainderTitle)) {
    return { title, author };
  }
  if (looksLikeEnsembleName(remainderTitle) || ENSEMBLE_TAIL.test(remainderTitle)) {
    return { title, author };
  }
  const authorWithGiven = particles.length > 0
    ? [given, ...particles, ...authorWords].join(' ')
    : [given, 'de', ...authorWords].join(' ');
  return { title: remainderTitle, author: authorWithGiven };
}

function looksLikeAbsorbableGivenName(word: string): boolean {
  if (WORK_GENRE.test(word) || looksLikeWorkTitle(word) || looksLikeEditorialMaterial(word)) return false;
  if (CREDIT_LABEL_TITLE.test(word) || looksLikeNonWorkCredit(word) || looksLikeInstrumentOnly(word)) return false;
  if (isNameInitialToken(word)) return true;
  return /^\p{Lu}[\p{Ll}’'-]{1,19}$/u.test(word);
}

function stripTrailingWorkAnnotation(value: string): string {
  return collapseWhitespace(value.replace(WORK_ANNOTATION, '').replace(/[.;,]+$/u, ''));
}

function extendLabelledListAcrossLines(text: string, matchEnd: number, rawList: string): string {
  const start = collapseWhitespace(rawList);
  if (!start || !isOpenNameList(start)) return start;
  const parts = [start];
  for (const line of text.slice(matchEnd).split('\n')) {
    const trimmed = collapseWhitespace(line);
    if (!trimmed) continue;
    if (!looksLikeNameListContinuation(trimmed)) break;
    parts.push(trimmed);
    if (/\bentre otros\b/i.test(trimmed) || !isOpenNameList(trimmed)) break;
  }
  return parts.join(' ');
}

function isOpenNameList(value: string): boolean {
  return /[,;]\s*$/.test(value) || /\b(?:y|e)\s*$/i.test(value);
}

function looksLikeNameListContinuation(line: string): boolean {
  if (looksLikeUnequivocalWorkLine(line) || looksLikeTextCredit(line) || looksLikeNonWorkCredit(line)) {
    return false;
  }
  if (PERFORMER_LINE.test(line) || looksLikeEditorialMaterial(line)) return false;
  return /^(?:\p{Lu}|[«“"'])/u.test(line);
}

function fromNameWorkSeparators(
  text: string,
  surface: AttributionSurface,
): AttributedComposerName[] {
  const found: AttributedComposerName[] = [];
  NAME_WORK_SEPARATOR.lastIndex = 0;
  for (const match of text.matchAll(NAME_WORK_SEPARATOR)) {
    const left = collapseWhitespace(match[1] ?? '').replace(
      /^(?:programa|repertorio|obras?)\s*:\s*/i,
      '',
    );
    const separator = match[2] ?? '';
    const right = collapseWhitespace(match[3] ?? '');
    if (!left || !right) continue;
    // Honorific and institutional heads cannot be composer credits simply
    // because a dash is followed by repertoire-looking text.
    if (/^(?:don|do[ñn]a)\s+/iu.test(left) || /\b(?:cultura|cultural|ministerio)\b/iu.test(left)) continue;
    if (/^[«“"'‘]/u.test(left) || /\s+\/\s+/.test(right)) continue;
    if (looksLikeMovementLine(left)) continue;
    const evidence = collapseWhitespace(match[0] ?? '');
    const frame: AttributionFrame = /:/.test(separator) ? 'colon-name-work' : 'dash-name-work';
    if (isAttributionFrameLeft(left)) {
      found.push(...namesFromLabelledRight(right, evidence));
      continue;
    }
    if (parseRepertoireList(`${left} — ${right}`)) continue;
    if (clearlyNonComposerContext(left, evidence)) continue;
    if (isPerformerRole(left) || isPerformerRole(right)) continue;
    if (!matchComposer(left) && !acceptableUnknownNameWork(left, right, surface, frame)) continue;
    found.push({ name: stripTrailingBiographicalYears(left) || left, evidence, frame });
  }
  return found;
}

function namesFromLabelledRight(rawList: string, evidence: string): AttributedComposerName[] {
  const repertoire = parseRepertoireList(rawList);
  if (repertoire) {
    const listEvidence = collapseWhitespace(rawList);
    return repertoire.map((name) => ({ name, evidence: listEvidence || evidence, frame: 'labelled-credit' }));
  }
  return splitNameList(clipLabelledList(rawList)).map((name) => ({ name, evidence, frame: 'labelled-credit' }));
}

/**
 * Unknown `X — Y` is a composer-work pair only with a person-like left and a
 * repertoire-like right. A generic `X: Y` is too ambiguous (character:cast,
 * work:composer reversed, labelled credits) to invent an unknown name.
 * Known names (`Bach: Suite`) stay attributed via `matchComposer`.
 */
function acceptableUnknownNameWork(
  left: string,
  right: string,
  surface: AttributionSurface,
  frame: AttributionFrame,
): boolean {
  if (surface === 'title') return false;
  if (frame === 'colon-name-work') return false;
  if (looksLikeEditorialMaterial(left) || looksLikeEditorialMaterial(right)) return false;
  if (!looksLikeRepertoireRightHand(right)) return false;
  return looksLikePromotableUnknownName(left, `${left} — ${right}`);
}

function looksLikeRepertoireRightHand(right: string): boolean {
  if (looksLikeUnequivocalWorkLine(right) || looksLikeWorkTitle(right)) return true;
  if (parseRepertoireList(right)) return true;
  const words = collapseWhitespace(right).split(/\s+/).filter(Boolean);
  if (words.length < 2 || isPerformerRole(right) || looksLikePersonNameSlot(right)) return false;
  return true;
}

function looksLikeEditorialMaterial(value: string): boolean {
  const folded = foldName(value);
  if (!folded) return true;
  if (NON_PERSON_HEAD.test(folded) || ORDINAL_FESTIVAL.test(folded)) return true;
  if (/^(?:funciones|duracion|precio|edad recomendada|abonos|entradas|produccion|encargo|estreno)\b/.test(folded)) {
    return true;
  }
  return false;
}

function isAttributionFrameLeft(left: string): boolean {
  return ATTRIBUTION_FRAME_LEFT.test(left);
}

function fromRepertoireLists(text: string): AttributedComposerName[] {
  const found: AttributedComposerName[] = [];
  for (const line of programmeLines(text)) {
    const names = parseRepertoireList(line);
    if (!names) continue;
    const evidence = collapseWhitespace(line);
    for (const name of names) found.push({ name, evidence, frame: 'repertoire-list' });
  }
  return found;
}

function fromComposerHeadings(text: string): AttributedComposerName[] {
  const lines = text.split('\n').map((line) => collapseWhitespace(line)).filter(Boolean);
  const found: AttributedComposerName[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const next = lines[index + 1];
    if (!next || (!looksLikeUnequivocalWorkLine(next) && !next.includes(MASKED_WORK_TITLE))) continue;
    if (!looksLikeComposerLine(line) && !matchComposer(stripTrailingBiographicalYears(line))) continue;
    const name = stripTrailingBiographicalYears(line) || line;
    found.push({ name, evidence: `${line} ${next}`, frame: 'composer-heading' });
  }
  return found;
}

function parseRepertoireList(text: string): string[] | undefined {
  const cleaned = collapseWhitespace(text);
  if (!LIST_SPLIT.test(cleaned)) return undefined;
  const parts = cleaned.split(LIST_SPLIT).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return undefined;
  if (parts.some((part) => part.length > 40 || /[.!?¡¿:]/.test(part) || looksLikeWorkTitle(part))) {
    return undefined;
  }
  const knownCount = parts.filter((part) => Boolean(matchComposer(part))).length;
  if (knownCount < 1) return undefined;
  if (parts.length === 2 && knownCount < 2) return undefined;
  if (parts.length >= 3 && knownCount < 1) return undefined;
  if (!parts.every((part) => looksLikeRepertoirePerson(part, knownCount >= 2))) return undefined;
  return parts;
}

function looksLikeRepertoirePerson(value: string, allowUnknownSurname: boolean): boolean {
  if (matchComposer(value)) return true;
  if (looksLikeWorkTitle(value)) return false;
  const words = value.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;
  if (words.length === 1 && !allowUnknownSurname) return false;
  return words.every((word, index) => {
    if (NAME_PARTICLE.test(word) && index > 0) return true;
    return /^\p{Lu}[\p{L}.'’\-]*$/u.test(word);
  });
}

function looksLikeWorkTitle(value: string): boolean {
  return WORK_GENRE.test(value) || CATALOG.test(value) || /\[[^\]]+\]/.test(value);
}

function looksLikePromotableUnknownName(
  name: string,
  evidence: string,
  frame?: AttributionFrame,
): boolean {
  if (!name || isUnreliableComposerName(name) || isPerformerRole(name) || looksLikeWorkTitle(name)) return false;
  if (looksLikeEditorialMaterial(name) || looksLikeInstrumentOnly(name) || looksLikeEnsembleName(name)) {
    return false;
  }
  if (ATTRIBUTION_FRAME_LEFT.test(name) || LABELLED_LIST_GENERIC.test(name)) return false;
  if (/^(?:y|e)\s+/i.test(name)) return false;
  if (looksLikeArticleWorkTitle(name) || looksLikeSaintPlaceName(name) || hasBareArticleParticle(name)) {
    return false;
  }
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 6) return false;
  const nameLike = words.every((word, index) => {
    if (NAME_PARTICLE.test(word) && index > 0) return true;
    if (isNameInitialToken(word)) return true;
    if (/\.$/u.test(word)) return false;
    return /^\p{Lu}[\p{L}.'’\-]*$/u.test(word);
  });
  if (!nameLike) return false;
  if (words.length >= 2) return true;
  return name.length >= 4 && (
    Boolean(parseRepertoireList(evidence)) ||
    strongWorkDeComposerSurname(evidence, name) ||
    (frame === 'labelled-credit' && labelledCreditListHasMultipleNames(evidence))
  );
}

/**
 * `Obras de X, Y y Z` is an explicit composer credit. A single unknown
 * surname is still too weak (`Obras de Moszkowski`); a comma/`y` list of
 * name-like tokens may keep source spellings that knowledge does not yet
 * know. Weak frames (bare mentions, `X: Y`, biography) do not use this.
 */
function labelledCreditListHasMultipleNames(evidence: string): boolean {
  return splitNameList(evidence).length >= 2;
}

function looksLikePersonNameSlot(value: string): boolean {
  if (looksLikeWorkTitle(value) || looksLikeUnequivocalWorkLine(value) || looksLikeEditorialMaterial(value)) {
    return false;
  }
  const words = collapseWhitespace(value).split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((word, index) => {
    if (NAME_PARTICLE.test(word) && index > 0) return true;
    if (isNameInitialToken(word)) return true;
    return /^\p{Lu}[\p{L}.'’\-]*$/u.test(word);
  });
}

function looksLikeArticleWorkTitle(name: string): boolean {
  const words = name.split(/\s+/).filter(Boolean);
  return words.length === 2 && LEADING_ARTICLE.test(words[0] ?? '');
}

function looksLikeSaintPlaceName(name: string): boolean {
  return /^sant[ao]s?\b/iu.test(name) && /\b(?:de|del|de\s+la|de\s+los|de\s+las)\b/iu.test(name);
}

function hasBareArticleParticle(name: string): boolean {
  const words = name.split(/\s+/).filter(Boolean);
  for (let index = 1; index < words.length; index += 1) {
    if (!BARE_ARTICLE.test(words[index] ?? '')) continue;
    if (!/^(?:de|del)$/i.test(words[index - 1] ?? '')) return true;
  }
  return false;
}

function isNameInitialToken(word: string): boolean {
  return /^(?:\p{Lu}\.){1,3}$/u.test(word) || /^\p{Lu}\p{Ll}{1,2}\.$/u.test(word);
}

function strongWorkDeComposerSurname(evidence: string, name: string): boolean {
  const source = collapseWhitespace(evidence);
  const pattern = new RegExp(`\\s+(?:de|by)\\s+${escapeRegExp(name)}\\s*$`, 'iu');
  if (!pattern.test(source)) return false;
  const title = source.replace(pattern, '');
  if (BARE_WORK_LABEL.test(title)) return false;
  return looksLikeUnequivocalWorkLine(title) || looksLikeWorkTitle(title);
}

/** Stop at the first prose/work fragment: a later capitalized token cannot
 * re-enter the author list after its attribution frame has ended. */
function contiguousCreditNames(raw: string): string[] {
  const names: string[] = [];
  for (const name of splitNameList(raw)) {
    if (!matchComposer(name) && !looksLikePersonNameSlot(name) &&
        !/^\p{Lu}[\p{L}’'-]{3,}$/u.test(name)) break;
    names.push(name);
  }
  return names;
}

/** Structured titles, including anonymous works, are not author slots.
 * Keep a work-shaped marker so explicit credits outside the title survive
 * (`TITLE de AUTHOR`, `AUTHOR — TITLE`) without reparsing its internal dashes.
 * The marker is internal to attribution, never published as source evidence. */
export function maskObservedWorkTitles(
  text: string,
  works: readonly { title: string; composerName?: string }[],
): string {
  let remainder = text;
  for (const work of works) {
    if (!work.title.trim()) continue;
    const pattern = escapeRegExp(work.title).replace(/\s+/g, '\\s+');
    remainder = remainder.replace(new RegExp(pattern, 'giu'), MASKED_WORK_TITLE);
  }
  return remainder;
}

function clipLabelledList(raw: string): string {
  const sentence = raw.split(SENTENCE_AFTER_WORD)[0] ?? raw;
  const withoutOthers = sentence.split(/,?\s*entre otros\b/iu)[0] ?? '';
  return withoutOthers.split(INLINE_NON_MUSIC_CREDIT)[0] ?? '';
}

function splitNameList(value: string): string[] {
  const parts = collapseWhitespace(value)
    .replace(/[.;:]+$/u, '')
    .split(NAME_LIST_SPLIT)
    .map((part) => collapseWhitespace(part))
    .map((part) => stripTrailingBiographicalYears(part) || part)
    .filter((part) => part.length >= 3 && part.length <= 80);
  // In a coordinated name such as "Lili y Nadia Boulanger", the shared
  // surname belongs to both people. Only complete known identities are used.
  if (parts.length === 2 && /^\p{Lu}[\p{L}'’-]+$/u.test(parts[0] ?? '')) {
    const surname = parts[1]?.split(/\s+/).slice(1).join(' ');
    if (surname && matchComposer(`${parts[0]} ${surname}`)) parts[0] = `${parts[0]} ${surname}`;
  }
  return parts;
}

function composersMentionedInNameSlot(slot: string): ComposerKnowledge[] {
  const direct = matchComposer(slot);
  const fromText = findKnownComposersInText(slot);
  if (!direct) return fromText;
  if (fromText.some((item) => item.canonicalName === direct.canonicalName)) return fromText;
  return [direct, ...fromText];
}

function sameComposerMention(left: string, right: string): boolean {
  const keys = new Set(composerIdentityKeys(right));
  if (matchesIdentitySet(left, keys)) return true;
  const known = matchComposer(left);
  if (known && matchesIdentitySet(known.canonicalName, keys)) return true;
  return composerIdentityKeys(left).some((key) => keys.has(key));
}

function careerPrefixBefore(text: string, index: number): boolean {
  const before = foldName(text.slice(Math.max(0, index - 80), index));
  return CAREER_WORK_PREFIX.test(before);
}

function nonMusicCreditBefore(text: string, index: number): boolean {
  const before = foldName(text.slice(Math.max(0, index - 40), index));
  return CONTEXTUAL_PREFIXES.some((prefix) => before.endsWith(foldName(prefix)));
}

function isPerformerRole(value: string): boolean {
  const folded = foldName(value);
  return NON_COMPOSER_ROLES.some((role) => folded === foldName(role));
}

function programmeLines(text: string): string[] {
  const lines = text.split('\n').map((line) => collapseWhitespace(line)).filter(Boolean);
  return lines.length > 0 ? lines : [collapseWhitespace(text)].filter(Boolean);
}

function uniqueAttributedNames(items: AttributedComposerName[]): AttributedComposerName[] {
  const seen = new Set<string>();
  const result: AttributedComposerName[] = [];
  for (const item of items) {
    const key = `${foldName(item.name)}|${foldName(item.evidence)}`;
    if (!key.startsWith('|') && seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function foldName(value: string): string {
  return collapseWhitespace(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
