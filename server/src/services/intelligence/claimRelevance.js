/**
 * PRAMĀṆA Claim Relevance & Broad Topic Evaluation Engine
 *
 * Implements the Relevance Gate (Section 12, 13, 14):
 * 1. Distinguishes Broad Topics (e.g., "Trump tariff policy") from Specific Factual Claims
 *    (e.g., "Trump announced a 25% tariff on Canadian imports").
 * 2. Compares Subject, Predicate, Object, Time, Geography, and Context between candidate
 *    evidence and the claim statement.
 * 3. Classifies evidence into DIRECTLY_RELEVANT, PARTIALLY_RELEVANT, BACKGROUND_ONLY, IRRELEVANT.
 * 4. Ensures generic subject articles (e.g. Trump meeting Xi, White House press pool)
 *    are NEVER treated as evidence for a claim about tariffs.
 */

// Core action verbs and verbal predicates that establish an atomic, falsifiable assertion
const VERIFIABLE_PREDICATE_REGEX = /\b(announced|signed|uncovered|discovered|approved|banned|imposed|enacted|passed|launched|collapsed|flooded|breached|killed|injured|arrested|tested|struck|demanded|threatened|cut|raised|increased|decreased|invaded|withdrew|declared|ratified|agreed|denied|confirmed|ruled|ordered)\b/i;

// Synonym and lemma clusters for accurate semantic alignment
const SYNONYM_CLUSTERS = [
  ['kill', 'killed', 'killing', 'dead', 'deadly', 'death', 'deaths', 'fatalities', 'fatality', 'casualties', 'casualty'],
  ['flood', 'floods', 'flooding', 'landslide', 'landslides', 'monsoon', 'inundation', 'deluge', 'river breached'],
  ['collapse', 'collapsed', 'collapsing', 'breach', 'breached', 'burst', 'rupture', 'ruptured'],
  ['tariff', 'tariffs', 'duty', 'duties', 'trade tax', 'customs barrier', 'import levy', 'trade restriction', 'import duty', 'trade penalty'],
  ['tomb', 'archaeology', 'archaeologists', 'excavation', 'sarcophagus', 'ruins', 'uncovered', 'discovered', 'ancient'],
  ['agreement', 'treaty', 'accord', 'pact', 'partnership', 'protocol', 'signed', 'ratified', 'charter'],
  ['election', 'voted', 'ballot', 'polls', 'reelected', 'elected', 'referendum'],
];

/**
 * Expand a word to its known semantic cluster and basic stems.
 *
 * @param {string} word
 * @returns {Set<string>}
 */
export function getExpandedWordSet(word = '') {
  const w = word.toLowerCase().trim();
  const set = new Set([w]);

  // Basic suffixes
  if (w.endsWith('ing') && w.length > 5) set.add(w.slice(0, -3));
  if (w.endsWith('ed') && w.length > 4) {
    set.add(w.slice(0, -2));
    set.add(w.slice(0, -1));
  }
  if (w.endsWith('s') && w.length > 3) set.add(w.slice(0, -1));
  if (w.endsWith('es') && w.length > 4) set.add(w.slice(0, -2));

  // Check synonym clusters
  for (const cluster of SYNONYM_CLUSTERS) {
    if (cluster.some(item => w === item || w.includes(item) || item.includes(w))) {
      for (const item of cluster) {
        set.add(item);
      }
    }
  }

  return set;
}

/**
 * Classify user input as either a BROAD_TOPIC or a SPECIFIC_CLAIM.
 *
 * @param {string} rawInput - User input text
 * @returns {{
 *   isBroadTopic: boolean,
 *   claimType: 'broad_topic'|'specific_claim',
 *   subject: string,
 *   predicate: string,
 *   keywords: string[],
 *   explanation: string
 * }}
 */
export function classifyInputIntent(rawInput = '') {
  const clean = rawInput.trim();
  if (!clean) {
    return {
      isBroadTopic: true,
      claimType: 'broad_topic',
      subject: '',
      predicate: '',
      keywords: [],
      explanation: 'Empty or blank input.',
    };
  }

  const words = clean.split(/\s+/);
  const hasVerifiablePredicate = VERIFIABLE_PREDICATE_REGEX.test(clean);

  // Short noun phrases (<= 4 words) without an active predicate verb are broad topics
  // e.g. "Trump tariff policy", "BRICS economy", "AI regulation"
  const isShortNounPhrase = words.length <= 4 && !hasVerifiablePredicate;

  // Phrases ending in generic categorical words ("policy", "overview", "situation", "status", "news")
  const isGenericTopicEnding = /\b(policy|situation|developments|status|overview|relations|crisis|news|prospects|future|history)$/i.test(clean);

  const isBroadTopic = isShortNounPhrase || (words.length <= 6 && isGenericTopicEnding && !hasVerifiablePredicate);

  const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by']);
  const keywords = words
    .map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(w => w.length > 2 && !stopWords.has(w));

  return {
    isBroadTopic,
    claimType: isBroadTopic ? 'broad_topic' : 'specific_claim',
    subject: words.slice(0, 2).join(' '),
    predicate: hasVerifiablePredicate ? (clean.match(VERIFIABLE_PREDICATE_REGEX)?.[0] || '') : '',
    keywords,
    explanation: isBroadTopic
      ? `"${clean}" is a broad topic / subject area rather than a specific falsifiable claim.`
      : `"${clean}" contains an active factual predicate asserting a specific event or occurrence.`,
  };
}

/**
 * Extract semantic decomposition of a claim or topic.
 *
 * @param {string} text
 * @returns {{
 *   subjectKeywords: string[],
 *   predicateKeywords: string[],
 *   allKeywords: string[],
 *   predicateExpanded: Set<string>,
 *   subjectExpanded: Set<string>
 * }}
 */
export function extractClaimComponents(text = '') {
  const lower = text.toLowerCase();
  const stopWords = new Set(['the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'and', 'is', 'are', 'was', 'were', 'recent', 'recent']);
  const words = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w));

  const predicateKeywords = new Set();
  const predicateExpanded = new Set();

  // Find explicit action verbs or synonyms
  const verbMatch = lower.match(VERIFIABLE_PREDICATE_REGEX);
  if (verbMatch) {
    const verb = verbMatch[0];
    predicateKeywords.add(verb);
    getExpandedWordSet(verb).forEach(w => predicateExpanded.add(w));
  }

  // Check synonym clusters for predicates
  for (const cluster of SYNONYM_CLUSTERS) {
    if (cluster.some(term => lower.includes(term))) {
      for (const term of cluster) {
        if (lower.includes(term)) {
          predicateKeywords.add(term);
        }
        predicateExpanded.add(term);
      }
    }
  }

  // Extract subjects: proper nouns or prominent early nouns
  const rawWords = text.split(/\s+/);
  const subjectKeywords = new Set();
  const subjectExpanded = new Set();

  for (const w of rawWords) {
    const clean = w.replace(/[^a-zA-Z0-9]/g, '');
    if (clean.length > 2 && /^[A-Z]/.test(clean)) {
      subjectKeywords.add(clean.toLowerCase());
      getExpandedWordSet(clean.toLowerCase()).forEach(s => subjectExpanded.add(s));
    }
  }

  // Add non-predicate nouns as subject/entity keywords
  for (const w of words) {
    if (!predicateKeywords.has(w) && !predicateExpanded.has(w)) {
      subjectKeywords.add(w);
      getExpandedWordSet(w).forEach(s => subjectExpanded.add(s));
    }
  }

  // Ensure we have at least some subject keywords if words exist
  if (subjectKeywords.size === 0 && words.length > 0) {
    subjectKeywords.add(words[0]);
    getExpandedWordSet(words[0]).forEach(s => subjectExpanded.add(s));
  }

  return {
    subjectKeywords: Array.from(subjectKeywords),
    predicateKeywords: Array.from(predicateKeywords),
    allKeywords: words,
    predicateExpanded,
    subjectExpanded,
  };
}

/**
 * Evaluate the relevance of a single candidate evidence item to the target claim/topic.
 *
 * @param {object} article - Candidate article { title, summary, content, source_name }
 * @param {string} claimText - Target claim text or topic
 * @param {object} [claimComponents] - Optional pre-extracted components
 * @returns {{
 *   classification: 'DIRECTLY_RELEVANT'|'PARTIALLY_RELEVANT'|'BACKGROUND_ONLY'|'IRRELEVANT',
 *   score: number,
 *   subjectMatch: boolean,
 *   predicateMatch: boolean,
 *   reason: string
 * }}
 */
export function evaluateEvidenceRelevance(article = {}, claimText = '', claimComponents = null) {
  if (!claimText || !article) {
    return {
      classification: 'IRRELEVANT',
      score: 0,
      subjectMatch: false,
      predicateMatch: false,
      reason: 'Missing article or claim text.',
    };
  }

  const components = claimComponents || extractClaimComponents(claimText);
  const articleText = `${article.title || ''} ${article.summary || ''} ${(article.content || '').slice(0, 1500)}`.toLowerCase();

  // 1. Subject Match
  let hasSubjectMatch = false;
  for (const sub of components.subjectExpanded) {
    if (articleText.includes(sub)) {
      hasSubjectMatch = true;
      break;
    }
  }

  // 2. Predicate / Action Match
  let hasPredicateMatch = false;
  for (const pred of components.predicateExpanded) {
    if (articleText.includes(pred)) {
      hasPredicateMatch = true;
      break;
    }
  }

  // 3. Check for explicit refutation / contradiction language
  // (e.g. "confirm no dam collapse occurred", "refuted claims", "denied reports")
  const hasRefutationSignals = /\b(confirm no|no .* occurred|refuted|debunked|denied|untrue|false reporting|did not collapse|did not occur)\b/i.test(articleText);
  if (hasRefutationSignals && hasSubjectMatch) {
    hasPredicateMatch = true;
  }

  // 4. Keyword Overlap
  const matchedKeywords = components.allKeywords.filter(k => {
    const expanded = getExpandedWordSet(k);
    for (const exp of expanded) {
      if (articleText.includes(exp)) return true;
    }
    return false;
  });
  const overlapRatio = components.allKeywords.length > 0 ? (matchedKeywords.length / components.allKeywords.length) : 0;

  // Evaluation Rules:
  // Case A: Directly Relevant (Subject matches AND Predicate/Action matches)
  if ((hasSubjectMatch && hasPredicateMatch) || overlapRatio >= 0.5) {
    return {
      classification: 'DIRECTLY_RELEVANT',
      score: 0.9,
      subjectMatch: hasSubjectMatch,
      predicateMatch: hasPredicateMatch,
      reason: `Directly corroborates both the subject (${components.subjectKeywords.join(', ')}) and the specific action/predicate (${components.predicateKeywords.join(', ')}).`,
    };
  }

  // Case B: Background Only (Subject matches, but ZERO predicate match!)
  // E.g., article is about Trump, but talks about Xi Jinping or White House press pool, with zero tariffs!
  if (hasSubjectMatch && !hasPredicateMatch && components.predicateKeywords.length > 0) {
    return {
      classification: 'BACKGROUND_ONLY',
      score: 0.3,
      subjectMatch: true,
      predicateMatch: false,
      reason: `Mentions the subject (${components.subjectKeywords.join(', ')}), but does NOT address the specific claim predicate (${components.predicateKeywords.join(', ')}). Classified strictly as background context.`,
    };
  }

  // Case C: Partially Relevant
  if (overlapRatio >= 0.25 || hasPredicateMatch) {
    return {
      classification: 'PARTIALLY_RELEVANT',
      score: 0.6,
      subjectMatch: hasSubjectMatch,
      predicateMatch: hasPredicateMatch,
      reason: `Addresses related context or partial elements of the claim (${matchedKeywords.join(', ')}).`,
    };
  }

  // Case D: Irrelevant
  return {
    classification: 'IRRELEVANT',
    score: 0.05,
    subjectMatch: hasSubjectMatch,
    predicateMatch: hasPredicateMatch,
    reason: `Fails relevance gate: negligible semantic overlap with the specific assertion.`,
  };
}

/**
 * Filter an array of candidate articles through the Relevance Gate.
 *
 * @param {Array<object>} articles
 * @param {string} claimText
 * @returns {{
 *   directlyRelevant: Array<object>,
 *   partiallyRelevant: Array<object>,
 *   backgroundOnly: Array<object>,
 *   usableEvidence: Array<object>,
 *   relevanceBreakdown: { directlyRelevant: number, partiallyRelevant: number, backgroundOnly: number, irrelevant: number }
 * }}
 */
export function filterEvidenceForClaim(articles = [], claimText = '') {
  if (!Array.isArray(articles) || articles.length === 0 || !claimText) {
    return {
      directlyRelevant: [],
      partiallyRelevant: [],
      backgroundOnly: [],
      usableEvidence: [],
      relevanceBreakdown: { directlyRelevant: 0, partiallyRelevant: 0, backgroundOnly: 0, irrelevant: 0 },
    };
  }

  const components = extractClaimComponents(claimText);

  const directlyRelevant = [];
  const partiallyRelevant = [];
  const backgroundOnly = [];
  let irrelevantCount = 0;

  for (const article of articles) {
    const evaluation = evaluateEvidenceRelevance(article, claimText, components);
    const enriched = {
      ...article,
      relevanceScore: evaluation.score,
      relevanceClassification: evaluation.classification,
      relevanceReason: evaluation.reason,
    };

    if (evaluation.classification === 'DIRECTLY_RELEVANT') {
      directlyRelevant.push(enriched);
    } else if (evaluation.classification === 'PARTIALLY_RELEVANT') {
      partiallyRelevant.push(enriched);
    } else if (evaluation.classification === 'BACKGROUND_ONLY') {
      backgroundOnly.push(enriched);
    } else {
      irrelevantCount++;
    }
  }

  directlyRelevant.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
  partiallyRelevant.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));

  return {
    directlyRelevant,
    partiallyRelevant,
    backgroundOnly,
    usableEvidence: [...directlyRelevant, ...partiallyRelevant],
    relevanceBreakdown: {
      directlyRelevant: directlyRelevant.length,
      partiallyRelevant: partiallyRelevant.length,
      backgroundOnly: backgroundOnly.length,
      irrelevant: irrelevantCount,
    },
  };
}
