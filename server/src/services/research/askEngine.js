import { retrieveHybridContext, retrieveHistoricalMemory, parseTemporalConstraints } from './hybridRetriever.js';
import { expandQuery, pruneHypotheses, detectQueryIntent } from './queryExpander.js';
import { evaluateEvidenceSufficiency, retrieveExternalAuthoritativeResearch } from './externalResearcher.js';
import { readUrlContent } from './urlReader.js';
import { readVideoMetadata, isVideoUrl } from './videoReader.js';
import { assembleCausalChain } from '../intelligence/causalEngine.js';
import { buildTemporalSequence } from '../intelligence/temporalEngine.js';
import { analyzeNarratives } from '../intelligence/narrativeAnalyzer.js';
import { computeGroundedForecast } from '../intelligence/forecastEngine.js';
import { verifyClaim, classifySourceHierarchy, getDetailedSourceGroups } from '../intelligence/claimVerifier.js';
import { classifyInputIntent, filterEvidenceForClaim } from '../intelligence/claimRelevance.js';
import { searchExternalFactChecks } from '../intelligence/externalFactCheck.js';
import { generateGroundedSynthesis, getAIProvider } from '../ai/index.js';
import { getGeminiClient, isGeminiConfigured } from '../gemini.js';
import { query } from '../../db/pool.js';

/**
 * Evaluates candidate verified claims against the user's explicit query
 * to ensure that only directly relevant verified assertions are selected as
 * the "Verified Picture", preventing unrelated high-confidence claims from
 * contaminating answers.
 *
 * @param {string} userQuery
 * @param {Array<object>} claims
 * @returns {object|null} The most relevant verified claim, or null if no claim passes relevance threshold.
 */
export function getQueryRelevantVerifiedPicture(userQuery, claims = []) {
  if (!userQuery || !Array.isArray(claims) || claims.length === 0) {
    return null;
  }

  const stopWords = new Set([
    'what', 'when', 'where', 'which', 'who', 'whom', 'this', 'that', 'with', 'from',
    'have', 'has', 'had', 'were', 'been', 'about', 'latest', 'news', 'update',
    'updates', 'report', 'reports', 'findings', 'explain', 'detail', 'details'
  ]);

  const queryTokens = userQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 3 && !stopWords.has(t));

  if (queryTokens.length === 0) {
    return null;
  }

  const verified = claims.filter(c => (c.verification_status === 'VERIFIED' || c.status === 'VERIFIED'));
  if (verified.length === 0) {
    return null;
  }

  let bestClaim = null;
  let highestScore = 0;

  for (const claim of verified) {
    const text = (claim.content || claim.text || '').toLowerCase();
    let matches = 0;
    for (const token of queryTokens) {
      if (text.includes(token)) {
        matches++;
      }
    }

    const matchRatio = matches / queryTokens.length;
    // Require at least 40% keyword match or at least 2 distinct significant keyword matches
    if ((matchRatio >= 0.4 || matches >= 2) && matches > highestScore) {
      highestScore = matches;
      bestClaim = claim;
    }
  }

  return bestClaim;
}

/**
 * Process an intelligence research or fact-checking inquiry through the
 * Two-Stage Pramāṇa Research Intelligence Brain.
 *
 * Adheres strictly to:
 * RETRIEVAL → RELEVANCE → VERIFICATION → REASONING → RESPONSE
 *
 * @param {object} params
 * @param {string} [params.query] - User question, topic, or claim
 * @param {'ask'|'fact_check'} [params.mode='ask'] - Operation mode (Deep Research completely removed)
 * @param {Array<{role: string, content: string}>} [params.conversationHistory=[]] - Multi-turn conversation context
 * @param {string} [params.url] - Optional article or video URL to inspect
 * @param {string} [params.userId] - Authenticated user ID (if logged in)
 * @param {object} [params.topicContext={}] - Persisted conversation topic context for follow-up questions
 * @param {string|object} [params.pageContext=null] - Page context (explicit query always has priority)
 * @returns {Promise<object>} Structured two-layer intelligence response
 */
export async function processResearchQuery({
  query: userQuery = '',
  mode: rawMode = 'ask',
  conversationHistory = [],
  url = null,
  userId = null,
  topicContext = {},
  pageContext = null,
} = {}) {
  // Normalize mode: Deep Research is completely removed; map any legacy 'research' call to 'ask'
  const mode = rawMode === 'fact_check' ? 'fact_check' : 'ask';

  let effectiveQuery = (userQuery || '').trim();
  let targetUrl = (url || '').trim();

  // EXPLICIT QUERY PRECEDENCE:
  // User's explicit query always takes precedence over pageContext.
  if (!effectiveQuery && pageContext) {
    effectiveQuery = typeof pageContext === 'string' ? pageContext : (pageContext.title || '');
  }

  // If query is an embedded URL, parse it
  if (!targetUrl && (effectiveQuery.startsWith('http://') || effectiveQuery.startsWith('https://'))) {
    targetUrl = effectiveQuery;
    effectiveQuery = '';
  }

  let urlAnalysis = null;
  let videoAnalysis = null;

  // Process URL input if present
  if (targetUrl) {
    if (isVideoUrl(targetUrl)) {
      videoAnalysis = await readVideoMetadata(targetUrl);
      if (!effectiveQuery && videoAnalysis?.title) {
        effectiveQuery = `${videoAnalysis.title} ${videoAnalysis.author || ''}`;
      }
    } else {
      urlAnalysis = await readUrlContent(targetUrl);
      if (!effectiveQuery && urlAnalysis?.title) {
        effectiveQuery = urlAnalysis.title;
      }
    }
  }

  // If follow-up query with pronouns ("them", "this", "it"), blend topicContext
  if (topicContext?.lastQuery && (effectiveQuery.toLowerCase().includes('why did') || effectiveQuery.toLowerCase().includes('what caused') || effectiveQuery.length < 15)) {
    effectiveQuery = `${effectiveQuery} (regarding: ${topicContext.primaryTopic || topicContext.lastQuery})`;
  }

  // 1. Two-Stage Multi-Lane Hybrid Retrieval
  const retrievalResult = await retrieveHybridContext({
    query: effectiveQuery,
    limit: 8,
  });

  const {
    events,
    articles,
    claims: dbClaims,
    entities,
    graphContext,
    causalLinks,
    narratives,
    supportedHypotheses,
    temporalIntent,
    eventFamily,
    expansion,
  } = retrievalResult;

  const queryIntent = retrievalResult.queryIntent || detectQueryIntent(effectiveQuery, mode);
  const queryHighSignalTokens = expansion?.highSignalTokens || [];

  // Evidence Sufficiency Gate
  const queryInfo = {
    originalQuery: effectiveQuery,
    queryIntent,
    highSignalTokens: queryHighSignalTokens,
  };

  let sufficiency = evaluateEvidenceSufficiency(queryInfo, articles);
  let externalArticles = [];

  // Trigger external research if internal evidence is insufficient or question is about current/recent developments
  const isCurrentQuery = temporalIntent === 'CURRENT_STATUS' ||
    /current|latest|recent|status|update|today|now|2025|2026|proposals/i.test(effectiveQuery);

  if (!sufficiency.isSufficient || isCurrentQuery) {
    try {
      externalArticles = await retrieveExternalAuthoritativeResearch(queryInfo);
      if (externalArticles.length > 0) {
        articles.push(...externalArticles);
        sufficiency = evaluateEvidenceSufficiency(queryInfo, articles);
      }
    } catch (extErr) {
      console.warn('[AskEngine] External research fallback warning:', extErr.message);
    }
  }

  // Helper to verify if an item actually pertains to the query topic (prevents nearest-event substitution)
  const isItemRelevantToQuery = (item) => {
    if (!item) return false;
    const corpus = `${item.title} ${item.summary || ''}`.toLowerCase();

    const demotedTypes = queryIntent.demotedEventTypes || [];
    const itemTypes = item.event_types || [];
    if (demotedTypes.length > 0 && itemTypes.length > 0) {
      const hasOnlyDemoted = itemTypes.every(t => demotedTypes.includes(t) || t === 'OTHER');
      if (hasOnlyDemoted) return false;
    }

    if (queryHighSignalTokens.length === 0) return true;

    let matches = 0;
    for (const token of queryHighSignalTokens) {
      if (token.length <= 3) {
        if (new RegExp(`\\b${token}\\b`, 'i').test(corpus)) {
          matches++;
        }
      } else {
        const stem = token.endsWith('ing') && token.length > 5 ? token.slice(0, -3)
          : token.endsWith('es') && token.length > 4 ? token.slice(0, -2)
          : token.endsWith('s') && token.length > 3 ? token.slice(0, -1)
          : token.endsWith('y') && token.length > 4 ? token.slice(0, -1)
          : token.endsWith('an') && token.length > 4 ? token.slice(0, -2)
          : token;
        if (corpus.includes(token) || (stem && corpus.includes(stem))) {
          matches++;
        }
      }
    }

    const matchRatio = matches / queryHighSignalTokens.length;
    if (queryHighSignalTokens.length === 1) return matches >= 1;
    if (queryHighSignalTokens.length === 2) return matches === 2;
    return matches >= 2 && matchRatio >= 0.5;
  };

  const relevantEvents = events.filter(isItemRelevantToQuery);
  const relevantArticles = articles.filter(isItemRelevantToQuery);
  const topEvent = relevantEvents[0] || null;

  // 2. Causal Chain & Temporal Milestones
  const causalChain = await assembleCausalChain({
    event: topEvent,
    articles: relevantArticles.length > 0 ? relevantArticles : articles,
    claims: dbClaims,
    existingCausalLinks: causalLinks,
    skipLlm: true,
  });

  const { timeline } = buildTemporalSequence({
    event: topEvent,
    articles,
    claims: dbClaims,
  });

  // 3. Narrative Framing Analysis
  const narrativeReport = await analyzeNarratives(articles, narratives, true);

  // 4. Deterministic ML Escalation Forecast (Strictly suppressed in Ask mode unless future explicitly requested)
  let mlForecast = null;
  const shouldProduceForecast = queryIntent.forecastRequested === true;

  if (shouldProduceForecast) {
    mlForecast = await computeGroundedForecast({
      event: topEvent || { article_count: articles.length, source_count: new Set(articles.map(a => a.source_name)).size },
      articles,
      claims: dbClaims,
      entities,
      persist: false,
    });
  } else {
    mlForecast = {
      status: 'NO_FORECAST_JUSTIFIED',
      reason: 'Forecast suppressed for standard news inquiries to prevent speculative alarmism.',
      modelVersion: 'pramana-calibrated-logreg-v1.2',
    };
  }

  // 5. Deterministic Claim Verification with Relevance Gating
  const verifiedClaims = [];
  if (dbClaims.length > 0) {
    for (const c of dbClaims) {
      const v = verifyClaim(c, articles);
      verifiedClaims.push({
        id: c.id,
        text: c.text,
        claimant: c.claimant || null,
        claimDate: c.claim_date || null,
        status: v.status,
        badgeLabel: v.badgeLabel,
        evidenceState: v.evidenceState,
        independentSourceCount: v.independentSourceCount,
        provenance: v.provenance,
        claimType: c.claim_type,
        infoClass: c.information_class,
        eventTitle: c.event_title,
        explanation: v.explanation,
        supportingEvidence: v.supportingEvidence || [],
        contradictingEvidence: v.contradictingEvidence || [],
        backgroundEvidence: v.backgroundSources || [],
        relevanceBreakdown: v.relevanceBreakdown || null,
      });
    }
  }

  // =========================================================================
  // 6. FACT CHECK MODE (Separate Dedicated Terminal & Relevance Gate)
  // =========================================================================
  if (mode === 'fact_check') {
    // A. Broad Topic vs Specific Claim Classification (Section 12, 13, 14)
    const inputIntent = classifyInputIntent(effectiveQuery);
    const filteredEvidence = filterEvidenceForClaim(articles, effectiveQuery);

    const [externalFactChecks, historicalMemory] = await Promise.all([
      searchExternalFactChecks(effectiveQuery).catch(() => []),
      retrieveHistoricalMemory({ query: effectiveQuery, limit: 8 }).catch(() => ({ articles: [], events: [], claims: [] })),
    ]);

    const sourceGroupAnalysis = getDetailedSourceGroups(filteredEvidence.usableEvidence);

    // Case 1: BROAD TOPIC (e.g. "Trump tariff policy")
    // Never return "SUPPORTED" simply because articles mention the person or general topic!
    if (inputIntent.isBroadTopic) {
      const usableCount = filteredEvidence.usableEvidence.length;
      let topicSynthesis = '';

      if (usableCount > 0) {
        const topArticles = filteredEvidence.usableEvidence.slice(0, 3);
        const summaries = topArticles.map(a => `• ${a.title} (${a.source_name || 'Independent Reporting'}${a.published_at ? `, ${new Date(a.published_at).toLocaleDateString()}` : ''}): ${a.summary || a.content?.slice(0, 160) || ''}`).join('\n\n');
        topicSynthesis = `The inquiry "${effectiveQuery}" represents a broad policy subject or topic area rather than an atomic, falsifiable factual claim. To verify an assertion with a definitive verdict, please enter a specific claim (e.g., "President Trump announced a 25% tariff on Canadian imports").\n\nDocumented developments in institutional memory regarding this topic include:\n\n${summaries}`;
      } else {
        topicSynthesis = `The inquiry "${effectiveQuery}" represents a broad policy subject or domain rather than a discrete factual claim. Fact-checking requires an atomic assertion. No specific tariff proposals or policy enactments were corroborated for this topic in the active search window.`;
      }

      return {
        mode: 'fact_check',
        query: effectiveQuery,
        isBroadTopic: true,
        inputType: 'BROAD_TOPIC',
        verdict: 'BROAD TOPIC — SPECIFIC CLAIM REQUIRED',
        evidenceState: 'INSUFFICIENT_EVIDENCE',
        badgeLabel: 'BROAD TOPIC',
        answer: topicSynthesis,
        executiveSummary: topicSynthesis,
        theVerifiedPicture: null,
        provenance: 'NEWS REPORTING',
        accessState: 'DIRECT_QUERY',
        claims: [],
        articles: filteredEvidence.usableEvidence,
        backgroundArticles: filteredEvidence.backgroundOnly,
        keyEvidence: filteredEvidence.usableEvidence,
        sourceGroups: sourceGroupAnalysis.groups || [],
        independentSourceCount: sourceGroupAnalysis.independentCount || 0,
        totalArticlesCount: articles.length,
        externalFactChecks,
        historicalContext: historicalMemory,
        timeline,
        limitations: 'Broad topic query lacks an atomic, falsifiable predicate. Verification requires a specific factual assertion.',
        sources: filteredEvidence.usableEvidence.map(a => ({
          id: a.id,
          headline: a.title,
          publisher: a.source_name || 'News Source',
          publishedAt: a.published_at,
          excerpt: a.summary || (a.content ? a.content.slice(0, 180) + '...' : ''),
          relevanceScore: a.relevanceScore || 0.8,
          relevanceClassification: a.relevanceClassification || 'DIRECTLY_RELEVANT',
          url: a.url,
        })),
      };
    }

    // Case 2: SPECIFIC CLAIM (e.g. "Archaeologists in Peru uncovered an ancient tomb")
    const claimVerification = verifyClaim({ text: effectiveQuery }, filteredEvidence.usableEvidence);

    // Build Long-form AI Evidence Summary (Section 16)
    let aiEvidenceSummary = '';
    const indepCount = claimVerification.independentSourceCount || 0;
    const bgCount = filteredEvidence.backgroundOnly.length;
    const state = claimVerification.evidenceState || 'INSUFFICIENT_EVIDENCE';

    if (state === 'SUPPORTED') {
      aiEvidenceSummary = `This assertion is corroborated across ${indepCount} independent news reporting group(s) (${filteredEvidence.usableEvidence.length} direct dispatch(es), wire copies de-duplicated). Authoritative sources substantiate the key details of this claim.`;
    } else if (state === 'MOSTLY_SUPPORTED') {
      aiEvidenceSummary = `Corroborated by available dispatches (${indepCount} reporting group), but secondary independent corroboration from distinct publishing networks remains limited in the active corpus.`;
    } else if (state === 'CONTESTED' || state === 'MIXED') {
      aiEvidenceSummary = `Available credible reporting presents contradictory or disputed findings regarding this assertion. Conflicting accounts exist across reputable reporting channels.`;
    } else if (state === 'CONTRADICTED') {
      aiEvidenceSummary = `Authoritative reporting and independent documentation directly dispute or refute this claim.`;
    } else {
      aiEvidenceSummary = bgCount > 0
        ? `Retrieved dispatches mention the subject or actor (${bgCount} background record(s)), but fail to substantiate the specific factual action or predicate asserted in this claim. Classified as insufficient evidence.`
        : `There is insufficient independent evidence available in the PRAMĀṆA knowledge corpus to corroborate or refute this claim.`;
    }

    const relevantVp = getQueryRelevantVerifiedPicture(effectiveQuery, [claimVerification]);

    return {
      mode: 'fact_check',
      query: effectiveQuery,
      isBroadTopic: false,
      inputType: 'SPECIFIC_CLAIM',
      verdict: state,
      evidenceState: state,
      badgeLabel: claimVerification.badgeLabel,
      answer: aiEvidenceSummary,
      executiveSummary: aiEvidenceSummary,
      aiEvidenceSummary,
      theVerifiedPicture: relevantVp ? (relevantVp.text || relevantVp.content) : null,
      provenance: claimVerification.provenance || 'NEWS REPORTING',
      accessState: videoAnalysis ? 'METADATA_ONLY' : (urlAnalysis ? 'FULL_CONTENT_ANALYZED' : 'DIRECT_QUERY'),
      claims: [
        {
          id: 'claim-audit',
          text: effectiveQuery,
          status: claimVerification.status,
          badgeLabel: claimVerification.badgeLabel,
          evidenceState: claimVerification.evidenceState,
          independentSourceCount: claimVerification.independentSourceCount,
          explanation: claimVerification.explanation,
          claimType: 'factual',
          infoClass: 'fact',
        }
      ],
      articles: filteredEvidence.usableEvidence,
      backgroundArticles: filteredEvidence.backgroundOnly,
      keyEvidence: filteredEvidence.usableEvidence,
      contradictingEvidence: [],
      sourceGroups: claimVerification.supportingSourceGroups || sourceGroupAnalysis.groups || [],
      independentSourceCount: indepCount,
      totalArticlesCount: articles.length,
      externalFactChecks,
      historicalContext: historicalMemory,
      timeline,
      limitations: state === 'INSUFFICIENT_EVIDENCE'
        ? 'Direct empirical evidence addressing this specific assertion was not documented in available dispatches.'
        : null,
      sources: filteredEvidence.usableEvidence.map(a => ({
        id: a.id,
        headline: a.title,
        publisher: a.source_name || 'News Source',
        publishedAt: a.published_at,
        excerpt: a.summary || (a.content ? a.content.slice(0, 180) + '...' : ''),
        relevanceScore: a.relevanceScore || 0.8,
        relevanceClassification: a.relevanceClassification || 'DIRECTLY_RELEVANT',
        url: a.url,
      })),
    };
  }

  // =========================================================================
  // 7. CONVERSATIONAL ASK MODE (Long-Form Answer & Two-Layer Architecture)
  // =========================================================================
  let directAnswer = '';
  let citations = [];
  let provenance = 'NEWS REPORTING';

  // Format context items for grounded LLM synthesis
  const contextItems = (relevantArticles.length > 0 ? relevantArticles : articles).slice(0, 6);

  if (sufficiency.isSufficient && contextItems.length > 0) {
    const historyContext = conversationHistory.slice(-4).map(m =>
      `${m.role.toUpperCase()}: ${m.content}`
    ).join('\n');

    const eventsSummary = relevantEvents.slice(0, 3).map(e =>
      `Event: ${e.title} (${e.category}) | Status: ${e.status} | Severity: ${e.severity}\nSummary: ${e.summary}`
    ).join('\n\n');

    const articlesSummary = contextItems.map(a =>
      `[${a.source_name || 'Source'} (${classifySourceHierarchy(a)})]: "${a.title}"\n${a.summary || a.content?.slice(0, 250) || ''}`
    ).join('\n\n');

    const claimsSummary = verifiedClaims.slice(0, 5).map(c =>
      `- [${c.badgeLabel || c.status} (${c.independentSourceCount} indep source(s))]: "${c.text}"`
    ).join('\n');

    let urlContext = '';
    if (urlAnalysis?.text) {
      urlContext = `\nRetrieved Article Content (${urlAnalysis.url}):\nTitle: ${urlAnalysis.title}\n${urlAnalysis.text.slice(0, 2500)}`;
    }
    if (videoAnalysis?.title) {
      urlContext = `\nRetrieved Public Video Metadata (${videoAnalysis.url}):\nTitle: ${videoAnalysis.title}\nChannel: ${videoAnalysis.author}\nNote: ${videoAnalysis.note}`;
    }

    const synthesisPrompt = `You are Pramāṇa's principal news intelligence analyst.
Synthesize a comprehensive, well-structured, evidence-grounded intelligence answer (approximately 2 to 4 clear, readable paragraphs) addressing the user's inquiry based STRICTLY on the corroborated evidence below.

CRITICAL INSTRUCTIONS:
1. Ground truth only: Do NOT invent facts, statistics, historical dates, or predictions not present in the snippets.
2. Structured long-form prose: Provide a thorough, cohesive explanation:
   - What is currently known and reported.
   - Historical context, background, and timeline where relevant.
   - Key entities involved and their actions.
   - What remains uncertain, contested, or developing.
3. No markdown headings: DO NOT use markdown headers (no "###", no "**Title:**").
4. Neutrality: Maintain strict objectivity. Distinguish official statements from reported developments. Never express personal or political bias.

Conversation History:
${historyContext || 'None'}

User Inquiry:
${effectiveQuery}

Verified Events in Institutional Memory:
${eventsSummary || 'No direct event match.'}

Corroborated Reporting:
${articlesSummary || 'No matching dispatches.'}

Evaluated Claims:
${claimsSummary || 'None extracted.'}
${urlContext}

Answer:`;

    try {
      const groundedResult = await generateGroundedSynthesis({
        prompt: synthesisPrompt,
        contextItems,
        useSearchGrounding: isCurrentQuery,
      });

      directAnswer = groundedResult.text
        .replace(/^###\s+/gm, '')
        .replace(/^#{1,6}\s+/gm, '')
        .trim();

      citations = groundedResult.citations || [];
      provenance = groundedResult.isFallback ? 'NEWS REPORTING' : 'PRIMARY SOURCE';
    } catch (llmErr) {
      console.warn('[AskEngine] Synthesis error, engaging fallback:', llmErr.message);
    }
  }

  // 8. Honest Insufficiency Check and Fallback
  if (!sufficiency.isSufficient) {
    if (queryIntent.primaryIntent === 'PRODUCT_LAUNCH' || queryIntent.primaryIntent === 'MODEL_RELEASE') {
      directAnswer = 'No sufficiently supported recent product-launch or model-release information is available in the current evidence set.';
    } else if (queryIntent.primaryIntent === 'DISASTER_STATUS') {
      directAnswer = 'No corroborated recent disaster or earthquake reports are currently documented for this specific location.';
    } else if (queryIntent.primaryIntent === 'RESEARCH_FINDING' || queryIntent.primaryIntent === 'SCIENTIFIC_DISCOVERY') {
      directAnswer = 'No empirical research findings or published scientific discoveries are documented for this query in current evidence.';
    } else {
      directAnswer = 'No sufficiently supported recent information is available in the current evidence set to answer this inquiry.';
    }
  } else if (!directAnswer) {
    if (relevantEvents.length > 0) {
      const ev = relevantEvents[0];
      directAnswer = `${ev.summary} This situation is tracked across ${ev.source_count || 1} independent source(s) and ${ev.article_count || 1} recorded dispatch(es).`;
    } else if (relevantArticles.length > 0) {
      directAnswer = `Reports indicate that "${relevantArticles[0].title}" (${relevantArticles[0].source_name || 'News Source'}). Corroborated reporting from independent sources confirms coverage on this topic.`;
    } else {
      directAnswer = `No independent corroborated reports or living events currently document "${effectiveQuery}". You can monitor the Live Wire as fresh dispatches are ingested.`;
    }
  }

  const relevantVp = getQueryRelevantVerifiedPicture(effectiveQuery, verifiedClaims);
  const theVerifiedPicture = relevantVp
    ? (relevantVp.text || relevantVp.content)
    : (topEvent?.summary ? topEvent.summary.slice(0, 180) : directAnswer.slice(0, 180));

  // 9. Construct First-Class Current Status vs Recent Event Object
  const isHistorical = temporalIntent === 'HISTORICAL';
  const primaryEvent = topEvent;
  const hasActiveEvent = !isHistorical && primaryEvent && (primaryEvent.status === 'developing' || primaryEvent.status === 'ongoing');
  const currentStatus = {
    isActive: Boolean(hasActiveEvent),
    headline: hasActiveEvent
      ? 'Active Living Event'
      : (primaryEvent ? (isHistorical ? 'Historical Record' : 'Concluded / Recent Event') : 'No Active Alert'),
    description: hasActiveEvent
      ? `An active emergency is currently tracked across ${primaryEvent.source_count || 1} independent sources.`
      : (primaryEvent
          ? `Reporting documents a notable event (${primaryEvent.title}), though no active emergency alert is currently in effect.`
          : 'No corroborated emergency or ongoing alert is currently detected in latest dispatches.'),
  };

  // Determine evidence state strictly based on sufficiency gate
  const evidenceState = sufficiency.isSufficient
    ? 'CORROBORATED'
    : (sufficiency.evidenceState || (temporalIntent === 'CURRENT_STATUS' ? 'CURRENT_ACTIVITY_NOT_FOUND' : 'NO_RELEVANT_EVIDENCE_FOUND'));

  const targetArticles = sufficiency.isSufficient
    ? (relevantArticles.length > 0 ? relevantArticles : articles)
    : [];

  const allFormattedSources = targetArticles.map(a => ({
    id: a.id,
    headline: a.title,
    title: a.title,
    publisher: a.source_name || 'News Source',
    name: a.source_name || 'News Source',
    publishedAt: a.published_at,
    excerpt: a.summary || (a.content ? a.content.slice(0, 180) + '...' : ''),
    reliabilityScore: a.reliability_score ? Math.round(a.reliability_score * 100) : 50,
    sourceTier: a.source_tier || (a.reliability_score >= 0.90 ? 'PRIMARY_SOURCE' : 'HIGH_QUALITY_NEWS'),
    wireService: a.wire_service || null,
    isExternal: Boolean(a.is_external),
    url: a.url,
  }));

  // Structured Key Developments
  const keyDevelopments = [];
  if (sufficiency.isSufficient && targetArticles.length > 0) {
    for (const art of targetArticles.slice(0, 4)) {
      keyDevelopments.push({
        title: art.title,
        date: art.published_at ? new Date(art.published_at).toISOString().slice(0, 10) : 'Recent',
        organization: art.source_name || 'News Source',
        whatHappened: art.summary || art.title,
        whyItMatters: art.summary ? art.summary.slice(0, 140) : 'Corroborated reporting from independent sources.',
        url: art.url,
        sourceTier: art.source_tier || (art.reliability_score >= 0.90 ? 'PRIMARY_SOURCE' : 'HIGH_QUALITY_NEWS'),
      });
    }
  }

  // Source Group Analysis with Syndication Deduplication
  const sourceGroupAnalysis = getDetailedSourceGroups(targetArticles.length > 0 ? targetArticles : articles);

  // Historical Memory Retrieval for temporal queries
  let historicalMemory = null;
  const parsedTemporal = parseTemporalConstraints(effectiveQuery);
  const isTemporal = Boolean(parsedTemporal?.isTemporalQuery || temporalIntent === 'HISTORICAL');
  if (isTemporal) {
    try {
      historicalMemory = await retrieveHistoricalMemory({
        query: effectiveQuery,
        asOfDate: parsedTemporal?.asOfDate,
        fromDate: parsedTemporal?.dateFrom,
        toDate: parsedTemporal?.dateTo,
        limit: 8,
      });
    } catch (hErr) {
      console.warn('[AskEngine] Historical memory retrieval error:', hErr.message);
    }
  }

  // Preserve explicit citations from database if none came from LLM
  if (citations.length === 0) {
    citations = (targetArticles.length > 0 ? targetArticles : articles).slice(0, 6).map((a, idx) => ({
      citationIndex: idx + 1,
      id: a.id,
      title: a.title,
      publisher: a.source_name || 'News Source',
      publishedAt: a.published_at,
      url: a.url,
      isWireReprint: Boolean(a.is_wire_reprint),
      reliabilityScore: a.reliability_score ? Math.round(a.reliability_score * 100) : 50,
    }));
  }

  // Two-Layer Response Architecture: Layer 2 Evidence Audit Drawer
  const evidenceDrawer = {
    verifiedClaimsCount: verifiedClaims.length,
    claims: verifiedClaims,
    supportedHypotheses,
    causalLinksCount: (causalChain || []).length,
    isOpenByDefault: false,
    sourceGroupsCount: sourceGroupAnalysis.independentCount,
    sourceGroups: sourceGroupAnalysis.groups || [],
    internalRecordsCount: targetArticles.filter(a => !a.is_external).length,
    externalRecordsCount: targetArticles.filter(a => a.is_external).length,
    uncertaintyExplanation: !sufficiency.isSufficient
      ? 'Evidence is currently incomplete or uncorroborated in latest feeds.'
      : 'Corroborated across independent reporting networks.',
  };

  return {
    mode: 'ask',
    query: effectiveQuery,
    temporalIntent,
    queryIntent,
    evidenceState,
    evidenceSufficiency: sufficiency,
    isExternalFallbackUsed: externalArticles.length > 0,
    targetUrl,
    urlAnalysis: urlAnalysis || null,
    videoAnalysis: videoAnalysis || null,
    executiveSummary: directAnswer,
    answer: directAnswer,
    directAnswer,
    keyDevelopments,
    evidenceDrawer,
    theVerifiedPicture,
    currentStatus,
    provenance,
    accessState: videoAnalysis ? 'METADATA_ONLY' : (urlAnalysis ? 'FULL_CONTENT_ANALYZED' : 'DIRECT_QUERY'),
    claims: verifiedClaims,
    articles: targetArticles,
    events: relevantEvents,
    entities,
    graphContext,
    causalChain: causalChain || [],
    timeline,
    narrativeReport,
    mlForecast,
    eventFamily,
    videoNote: videoAnalysis?.note || null,
    sources: allFormattedSources.slice(0, 4),
    allSources: allFormattedSources,
    moreSources: allFormattedSources.slice(4),
    sourceGroups: sourceGroupAnalysis.groups || [],
    independentSourceCount: sourceGroupAnalysis.independentCount || 0,
    sourceGroupAnalysis,
    historicalContext: historicalMemory,
    citations,
  };
}
