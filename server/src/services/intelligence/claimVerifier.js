import { filterEvidenceForClaim } from './claimRelevance.js';

/**
 * Known wire services and syndicated news aggregators.
 */
const WIRE_SIGNATURES = [
  { name: 'Associated Press', patterns: [/\bAP\b/, /associated press/i, /ap news/i] },
  { name: 'Reuters', patterns: [/\breuters\b/i] },
  { name: 'Agence France-Presse', patterns: [/\bAFP\b/, /agence france-presse/i] },
  { name: 'Bloomberg', patterns: [/\bbloomberg\b/i] },
  { name: 'PR Newswire', patterns: [/pr newswire/i, /prnewswire/i] },
  { name: 'Business Wire', patterns: [/business wire/i] },
];

/**
 * Classify a source into the strict Pramāṇa source hierarchy.
 *
 * @param {object} source - Source metadata or article source
 * @returns {'PRIMARY SOURCE'|'SCIENTIFIC_TECHNICAL'|'INDEPENDENT_NEWS'|'SECONDARY_REPORT'|'PUBLIC_SIGNAL'}
 */
export function classifySourceHierarchy(source = {}) {
  const name = (source.name || source.source_name || '').toLowerCase();
  const type = (source.type || source.source_type || '').toLowerCase();
  const url = (source.url || '').toLowerCase();

  // 1. Primary Sources & Official Documents
  if (
    type === 'manual' ||
    type === 'official' ||
    url.includes('.gov') ||
    url.includes('.mil') ||
    url.includes('.int') ||
    name.includes('ministry') ||
    name.includes('department of') ||
    name.includes('press release') ||
    name.includes('treaty') ||
    name.includes('white house') ||
    name.includes('parliament')
  ) {
    return 'PRIMARY SOURCE';
  }

  // 2. Scientific & Technical
  if (
    url.includes('.edu') ||
    name.includes('university') ||
    name.includes('institute') ||
    name.includes('journal') ||
    name.includes('usgs') ||
    name.includes('nasa') ||
    name.includes('copernicus') ||
    name.includes('nature') ||
    name.includes('meteorological')
  ) {
    return 'SCIENTIFIC_TECHNICAL';
  }

  // 3. Independent News Reporting
  if (
    type === 'rss' ||
    type === 'gdelt' ||
    type === 'newsapi' ||
    name.includes('reuters') ||
    name.includes('ap') ||
    name.includes('bbc') ||
    name.includes('deutsche welle') ||
    name.includes('al jazeera') ||
    name.includes('guardian') ||
    name.includes('npr')
  ) {
    return 'INDEPENDENT_NEWS';
  }

  // 4. Public & Social Signals
  if (
    type === 'social' ||
    name.includes('twitter') ||
    name.includes('reddit') ||
    name.includes('telegram') ||
    name.includes('social')
  ) {
    return 'PUBLIC_SIGNAL';
  }

  return 'SECONDARY_REPORT';
}

/**
 * Detect if an article originated from a known wire service.
 *
 * @param {object} article - Article title, summary, author, source_name
 * @returns {string|null} Wire service name or null
 */
export function detectWireService(article = {}) {
  if (article.wire_service) return article.wire_service;

  const combined = `${article.title || ''} ${article.author || ''} ${article.source_name || ''} ${(article.summary || '').slice(0, 300)}`;

  for (const wire of WIRE_SIGNATURES) {
    for (const pat of wire.patterns) {
      if (pat.test(combined)) {
        return wire.name;
      }
    }
  }
  return null;
}

/**
 * Compute Jaccard word similarity between two texts.
 *
 * @param {string} text1
 * @param {string} text2
 * @returns {number} Similarity coefficient (0.0 to 1.0)
 */
export function computeTextSimilarity(text1 = '', text2 = '') {
  if (!text1 || !text2) return 0;

  const words1 = new Set(
    text1.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 3)
  );
  const words2 = new Set(
    text2.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 3)
  );

  if (words1.size === 0 || words2.size === 0) return 0;

  let intersection = 0;
  for (const w of words1) {
    if (words2.has(w)) intersection++;
  }

  const union = new Set([...words1, ...words2]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Check if two articles represent independent reporting or syndicated copies.
 * Two articles from the same wire service or with high text overlap
 * DO NOT count as independent corroboration.
 *
 * @param {object} art1
 * @param {object} art2
 * @returns {{ isIndependent: boolean, reason?: string }}
 */
export function checkSourceIndependence(art1, art2) {
  if (!art1 || !art2) return { isIndependent: true };
  if (art1.id && art2.id && art1.id === art2.id) {
    return { isIndependent: false, reason: 'Identical article record' };
  }

  // Check 1: Shared wire service
  const wire1 = detectWireService(art1);
  const wire2 = detectWireService(art2);
  if (wire1 && wire2 && wire1 === wire2) {
    return {
      isIndependent: false,
      reason: `Both articles derive from syndicated wire service: ${wire1}`,
    };
  }

  // Check 2: Same publishing outlet
  const src1 = (art1.source_name || '').toLowerCase().trim();
  const src2 = (art2.source_name || '').toLowerCase().trim();
  if (src1 && src2 && src1 === src2) {
    return { isIndependent: false, reason: 'Same publishing outlet' };
  }

  // Check 3: Text Jaccard overlap > 0.65 indicates syndicated wire reprint
  const sim = computeTextSimilarity(
    `${art1.title} ${art1.summary || ''}`,
    `${art2.title} ${art2.summary || ''}`
  );
  if (sim > 0.65) {
    return {
      isIndependent: false,
      reason: `Near-duplicate syndicated text copy (similarity: ${Math.round(sim * 100)}%)`,
    };
  }

  return { isIndependent: true };
}

/**
 * Filter an array of articles into independent source clusters.
 * Ensures duplicate wire reprints collapse into 1 independent source credit.
 *
 * @param {Array<object>} articles
 * @returns {Array<object>} Independent representative articles
 */
export function getIndependentSourceClusters(articles = []) {
  if (!Array.isArray(articles) || articles.length <= 1) return articles || [];

  const clusters = [];

  for (const article of articles) {
    let matchedCluster = false;
    for (const clusterLeader of clusters) {
      const { isIndependent } = checkSourceIndependence(article, clusterLeader);
      if (!isIndependent) {
        matchedCluster = true;
        break;
      }
    }

    if (!matchedCluster) {
      clusters.push(article);
    }
  }

  return clusters;
}

/**
 * Deterministically verify an atomic claim against retrieved evidence.
 *
 * Strict Rules:
 * 1. VERIFIED requires:
 *    - 2+ INDEPENDENT reliable sources (different publishers, non-syndicated)
 *    OR
 *    - 1 authoritative PRIMARY SOURCE / OFFICIAL DOCUMENT.
 * 2. CONTRADICTED requires:
 *    - Credible contradictory evidence or specific refutation from a reliable source.
 * 3. UNVERIFIED:
 *    - Insufficient evidence, single-source claim, or uncorroborated report.
 * 4. NEVER OUTPUT "FALSE".
 * 5. Public / social signals CANNOT independently establish VERIFIED.
 *
 * @param {object} claim - Claim object { id, text, claim_type }
 * @param {Array<object>} [supportingArticles=[]]
 * @param {Array<object>} [contradictingArticles=[]]
 * @returns {{
 *   status: 'VERIFIED'|'UNVERIFIED'|'CONTRADICTED',
 *   badgeLabel: string,
 *   independentSourceCount: number,
 *   provenance: string,
 *   explanation: string,
 *   sources: Array
 * }}
 */
/**
 * Group an array of articles into transparent independent source groups.
 * Reconciles wire reprints, syndicates, and single-publisher republications
 * into unified, inspectable source groups.
 *
 * @param {Array<object>} articles
 * @returns {{
 *   groups: Array<object>,
 *   independentCount: number,
 *   totalArticles: number
 * }}
 */
export function getDetailedSourceGroups(articles = []) {
  if (!Array.isArray(articles) || articles.length === 0) {
    return { groups: [], independentCount: 0, totalArticles: 0 };
  }

  const groups = [];

  for (const article of articles) {
    let matchedGroup = null;
    for (const group of groups) {
      const { isIndependent, reason } = checkSourceIndependence(article, group.representative);
      if (!isIndependent) {
        matchedGroup = group;
        if (reason && !group.reasons.includes(reason)) {
          group.reasons.push(reason);
        }
        break;
      }
    }

    if (matchedGroup) {
      matchedGroup.articles.push(article);
      matchedGroup.publishers.add(article.source_name || 'Unknown Publisher');
    } else {
      const wire = detectWireService(article);
      groups.push({
        id: `sg-${groups.length + 1}`,
        groupName: wire ? `${wire} Syndicate` : (article.source_name || 'Independent Reporting'),
        isWireSyndicate: Boolean(wire),
        wireService: wire || null,
        representative: article,
        articles: [article],
        publishers: new Set([article.source_name || 'Unknown Publisher']),
        reasons: [],
      });
    }
  }

  const formattedGroups = groups.map(g => ({
    id: g.id,
    groupName: g.groupName,
    isWireSyndicate: g.isWireSyndicate,
    wireService: g.wireService,
    articleCount: g.articles.length,
    publishers: Array.from(g.publishers),
    representativeArticle: {
      id: g.representative.id,
      title: g.representative.title,
      sourceName: g.representative.source_name,
      publishedAt: g.representative.published_at,
      url: g.representative.url,
      reliabilityScore: g.representative.reliability_score || 0.75,
    },
    reasons: g.reasons,
  }));

  return {
    groups: formattedGroups,
    independentCount: formattedGroups.length,
    totalArticles: articles.length,
  };
}

/**
 * Deterministically verify an atomic claim against retrieved evidence.
 * Produces structured evidence assessment adhering to strict intelligence standards:
 *
 * Evidence States:
 * - SUPPORTED: 2+ independent reliable sources or 1 primary/official document.
 * - MOSTLY_SUPPORTED: Substantive corroboration with minor unverified details.
 * - MIXED: Mixed signals or conflicting interpretations from credible sources.
 * - CONTESTED: Direct dispute between reputable reporting outlets.
 * - UNSUPPORTED: Claim lacking empirical evidence or primary documentation.
 * - CONTRADICTED: Directly refuted by authoritative or verified reporting.
 * - INSUFFICIENT_EVIDENCE: Single source or wire copy without independent corroboration.
 * - TIME_SENSITIVE: Unfolding breaking situation where early facts are evolving.
 * - SUPERSEDED: Claim was formerly asserted but subsequently officially corrected or superseded.
 *
 * @param {object} claim - Claim object { id, text, claim_type, claim_date }
 * @param {Array<object>} [supportingArticles=[]]
 * @param {Array<object>} [contradictingArticles=[]]
 * @param {object} [options]
 * @returns {object} Full verification assessment
 */
export function verifyClaim(
  claim,
  supportingArticles = [],
  contradictingArticles = [],
  options = {}
) {
  const claimText = claim?.text || '';

  // Apply Relevance Gate to filter candidate evidence
  const filteredSupporting = filterEvidenceForClaim(supportingArticles, claimText);
  const filteredContradicting = filterEvidenceForClaim(contradictingArticles, claimText);

  // Usable evidence must be directly or partially relevant (never background-only)
  const usableSupporting = filteredSupporting.usableEvidence;
  const usableContradicting = filteredContradicting.usableEvidence;

  const detailedSupporting = getDetailedSourceGroups(usableSupporting);
  const detailedContradicting = getDetailedSourceGroups(usableContradicting);

  const indepSupportingCount = detailedSupporting.independentCount;
  const indepContradictingCount = detailedContradicting.independentCount;

  // 1. Direct Contradiction Evaluation
  if (indepContradictingCount > 0) {
    const topContradictor = usableContradicting[0];
    const contradictorName = topContradictor?.source_name || 'Independent Reporting';

    if (indepSupportingCount > 0) {
      // Both supporting and contradicting sources exist -> CONTESTED or MIXED
      return {
        status: 'CONTRADICTED', // backward compatibility
        evidenceState: 'CONTESTED',
        badgeLabel: 'CONTESTED / DISPUTED',
        independentSourceCount: indepSupportingCount + indepContradictingCount,
        supportingSourceGroups: detailedSupporting.groups,
        contradictingSourceGroups: detailedContradicting.groups,
        provenance: 'NEWS REPORTING',
        explanation: `Available sources directly conflict on this point: corroborated reporting exists both asserting and contesting this claim (${indepSupportingCount} supporting vs ${indepContradictingCount} contesting source group(s)).`,
        sources: [...usableSupporting, ...usableContradicting],
        backgroundSources: filteredSupporting.backgroundOnly,
        supportingCount: usableSupporting.length,
        contradictingCount: usableContradicting.length,
        relevanceBreakdown: filteredSupporting.relevanceBreakdown,
      };
    }

    return {
      status: 'CONTRADICTED',
      evidenceState: 'CONTRADICTED',
      badgeLabel: `CONTRADICTED BY ${contradictorName.toUpperCase()}`,
      independentSourceCount: indepContradictingCount,
      supportingSourceGroups: [],
      contradictingSourceGroups: detailedContradicting.groups,
      provenance: 'NEWS REPORTING',
      explanation: `Reporting by ${contradictorName} and ${indepContradictingCount} independent group(s) presents direct contradictory evidence or specific refutation of this claim.`,
      sources: usableContradicting,
      backgroundSources: filteredSupporting.backgroundOnly,
      supportingCount: 0,
      contradictingCount: usableContradicting.length,
      relevanceBreakdown: filteredSupporting.relevanceBreakdown,
    };
  }

  // 2. Hierarchy Check
  const independentSources = getIndependentSourceClusters(usableSupporting);
  const indepCount = independentSources.length;

  const hasPrimarySource = independentSources.some(
    s => classifySourceHierarchy(s) === 'PRIMARY SOURCE' || classifySourceHierarchy(s) === 'SCIENTIFIC_TECHNICAL'
  );

  const allSocial = independentSources.length > 0 &&
    independentSources.every(s => classifySourceHierarchy(s) === 'PUBLIC_SIGNAL');

  if (allSocial) {
    return {
      status: 'UNVERIFIED',
      evidenceState: 'UNSUPPORTED',
      badgeLabel: 'UNSUPPORTED (PUBLIC SIGNAL ONLY)',
      independentSourceCount: indepCount,
      supportingSourceGroups: detailedSupporting.groups,
      contradictingSourceGroups: [],
      provenance: 'PUBLIC SIGNAL',
      explanation: 'This assertion circulates across public commentary or social channels but lacks independent journalistic or primary source verification.',
      sources: independentSources,
      backgroundSources: filteredSupporting.backgroundOnly,
      supportingCount: usableSupporting.length,
      contradictingCount: 0,
      relevanceBreakdown: filteredSupporting.relevanceBreakdown,
    };
  }

  // 3. Corroborated Verification Check (Direct/partial relevant evidence required)
  if (hasPrimarySource || indepCount >= 2) {
    return {
      status: 'VERIFIED',
      evidenceState: 'SUPPORTED',
      badgeLabel: 'VERIFIED',
      independentSourceCount: indepCount,
      supportingSourceGroups: detailedSupporting.groups,
      contradictingSourceGroups: [],
      provenance: hasPrimarySource ? 'PRIMARY SOURCE' : 'NEWS REPORTING',
      explanation: hasPrimarySource
        ? 'Corroborated by authoritative primary source / official governmental or scientific documentation.'
        : `Corroborated across ${indepCount} independent news reporting groups (${detailedSupporting.totalArticles} total article(s), wire syndication de-duplicated).`,
      sources: independentSources,
      backgroundSources: filteredSupporting.backgroundOnly,
      supportingCount: usableSupporting.length,
      contradictingCount: 0,
      relevanceBreakdown: filteredSupporting.relevanceBreakdown,
    };
  }

  // 4. Single-Source or Wire Reprint
  if (indepCount === 1) {
    const isWire = detailedSupporting.groups[0]?.isWireSyndicate;
    return {
      status: 'UNVERIFIED',
      evidenceState: 'MOSTLY_SUPPORTED',
      badgeLabel: isWire ? 'SINGLE WIRE REPORT' : 'SINGLE SOURCE REPORT',
      independentSourceCount: 1,
      supportingSourceGroups: detailedSupporting.groups,
      contradictingSourceGroups: [],
      provenance: 'NEWS REPORTING',
      explanation: isWire
        ? `Reported via a single wire syndicate (${detailedSupporting.groups[0]?.groupName}) across ${detailedSupporting.totalArticles} syndicated republishing(s); secondary independent corroboration is pending.`
        : 'Reported by a single outlet; secondary independent source corroboration is not yet established in the corpus.',
      sources: independentSources,
      backgroundSources: filteredSupporting.backgroundOnly,
      supportingCount: usableSupporting.length,
      contradictingCount: 0,
      relevanceBreakdown: filteredSupporting.relevanceBreakdown,
    };
  }

  // 5. Zero Directly Relevant Corroboration Fallback
  const bgCount = filteredSupporting.backgroundOnly.length;
  return {
    status: 'UNVERIFIED',
    evidenceState: 'INSUFFICIENT_EVIDENCE',
    badgeLabel: 'INSUFFICIENT EVIDENCE',
    independentSourceCount: 0,
    supportingSourceGroups: [],
    contradictingSourceGroups: [],
    provenance: 'NEWS REPORTING',
    explanation: bgCount > 0
      ? `Retrieved articles mention the entity or general context (${bgCount} background record(s)), but do not contain direct corroborating evidence addressing this specific assertion.`
      : 'Insufficient independent evidence is currently available in the PRAMĀṆA knowledge corpus to substantiate this assertion.',
    sources: [],
    backgroundSources: filteredSupporting.backgroundOnly,
    supportingCount: 0,
    contradictingCount: 0,
    relevanceBreakdown: filteredSupporting.relevanceBreakdown,
  };
}

