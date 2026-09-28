import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import askRoutes from '../src/routes/ask.js';
import { classifyInputIntent, evaluateEvidenceRelevance } from '../src/services/intelligence/claimRelevance.js';
import { verifyClaim } from '../src/services/intelligence/claimVerifier.js';

describe('Section 38: PRAMĀṆA Intelligence & Fact Check Specific Verification Test Cases', () => {
  let app;

  beforeAll(async () => {
    app = Fastify();
    await app.register(askRoutes, { prefix: '/api' });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  // TEST 1: Policy and timeline question (Ask)
  it('TEST 1: "What is the current policy and timeline regarding Trump tariff proposals?"', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/intelligence/ask',
      payload: {
        query: 'What is the current policy and timeline regarding Trump tariff proposals?',
        mode: 'ask',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);

    expect(body.mode).toBe('ask');
    expect(body.directAnswer).toBeDefined();
    expect(body.directAnswer.length).toBeGreaterThan(50);
    // Timeline and sources present
    expect(Array.isArray(body.timeline)).toBe(true);
    expect(Array.isArray(body.sources)).toBe(true);
    // Two-layer architecture Layer 2 Evidence Drawer
    expect(body.evidenceDrawer).toBeDefined();
    expect(typeof body.evidenceDrawer.sourceGroupsCount).toBe('number');
    expect(typeof body.evidenceDrawer.internalRecordsCount).toBe('number');
  }, 45000);

  // TEST 2: Broad topic input in Fact Check must NOT return SUPPORTED for generic similarity
  it('TEST 2: Fact Check input "Trump tariff policy" recognized as broad topic and rejects false SUPPORTED verdict', async () => {
    const classification = classifyInputIntent('Trump tariff policy');
    expect(classification.isBroadTopic).toBe(true);

    const res = await app.inject({
      method: 'POST',
      url: '/api/ask/fact-check',
      payload: {
        query: 'Trump tariff policy',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);

    // Critical assertion: MUST NOT be falsely marked SUPPORTED simply because articles mention Trump
    expect(body.verdict).not.toBe('SUPPORTED');
    expect(body.verdict).toContain('BROAD TOPIC');
    expect(body.isBroadTopic).toBe(true);
    expect(body.answer).toMatch(/broad.*(topic|subject)/i);
  }, 35000);

  // TEST 3: Precise factual claim in Fact Check
  it('TEST 3: Precise factual claim runs relevance gate, groups syndicated sources, and produces evidence-based verdict', async () => {
    const claim = 'Archaeologists in Peru uncovered an ancient tomb.';
    const classification = classifyInputIntent(claim);
    expect(classification.isBroadTopic).toBe(false);

    const mockEvidence = [
      {
        id: 'art-1',
        title: 'Archaeologists in Peru unearth ancient tomb with gold artifacts',
        summary: 'Researchers in Lima revealed the discovery of an ancient pre-Inca burial site in Peru.',
        source_name: 'Reuters',
        is_wire_reprint: false,
        published_at: new Date().toISOString(),
      },
      {
        id: 'art-2',
        title: 'Archaeologists in Peru unearth ancient tomb with gold artifacts',
        summary: 'Syndicated wire reprint from Reuters describing Peru tomb find.',
        source_name: 'Daily News',
        is_wire_reprint: true,
        published_at: new Date().toISOString(),
      },
      {
        id: 'art-3',
        title: 'Pre-Inca tomb discovery verified by Peruvian Ministry of Culture and BBC',
        summary: 'Independent team of researchers and BBC correspondents inspect ancient site near Cuzco, confirming tomb discovery.',
        source_name: 'BBC World News',
        is_wire_reprint: false,
        published_at: new Date().toISOString(),
      },
      {
        id: 'art-4',
        title: 'Donald Trump meets with foreign dignitaries in Washington',
        summary: 'White House press pool covers diplomatic discussions on various bilateral topics.',
        source_name: 'Politico',
        is_wire_reprint: false,
        published_at: new Date().toISOString(),
      },
    ];

    // Relevance Gate: Trump article must be IRRELEVANT to Peru archaeology
    const trumpRelevance = evaluateEvidenceRelevance(mockEvidence[3], claim);
    expect(trumpRelevance.classification).toBe('IRRELEVANT');

    // 2 Independent sources (Reuters cluster + BBC), 1 syndicated copy (Daily News)
    const result = verifyClaim({ text: claim }, mockEvidence);
    expect(result.status).toBe('VERIFIED');
    expect(result.independentSourceCount).toBe(2);
    expect(result.explanation).toBeDefined();
  });

  // TEST 4: Ask: Historical event uses PRAMĀṆA historical memory
  it('TEST 4: "What happened with the Nepal floods?" uses PRAMĀṆA historical memory', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/intelligence/ask',
      payload: {
        query: 'What happened with the Nepal floods?',
        mode: 'ask',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);

    expect(body.directAnswer).toBeDefined();
    expect(body.sources.length).toBeGreaterThanOrEqual(1);
    // Uses institutional DB articles
    expect(body.evidenceDrawer.internalRecordsCount).toBeGreaterThan(0);
  }, 45000);

  // TEST 5: Ask: Latest update prioritizes recent evidence and dates
  it('TEST 5: "What is the latest update on the Nepal disaster?" prioritizes recent evidence', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/intelligence/ask',
      payload: {
        query: 'What is the latest update on the Nepal disaster?',
        mode: 'ask',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);

    expect(body.directAnswer).toBeDefined();
    expect(body.timeline).toBeDefined();
  }, 45000);

  // TEST 6: Conflicting sources query explains disagreement rather than silently choosing
  it('TEST 6: Contradictory evidence explains disagreement and reflects uncertainty', () => {
    const claim = 'Casualties from the industrial blast exceeded one hundred individuals.';
    const supporting = [
      {
        id: 'art-10',
        title: 'Blast casualties exceed 100 people according to local emergency workers',
        summary: 'Emergency services state that casualties exceeded 100 people after the explosion.',
        source_name: 'Regional Tribune',
        published_at: '2026-03-01T10:00:00Z',
      },
    ];
    const contradicting = [
      {
        id: 'art-11',
        title: 'Official government statement refutes reports: casualties below 10, reports false',
        summary: 'Ministry of Interior disputed and denied that casualties exceeded 100, confirming only 8 casualties.',
        source_name: 'National Press Agency',
        published_at: '2026-03-01T14:00:00Z',
      },
    ];

    const result = verifyClaim({ text: claim }, supporting, contradicting);

    // Must be CONTRADICTED or CONTESTED, not blindly VERIFIED
    expect(['CONTRADICTED', 'CONTESTED']).toContain(result.status);
    expect(result.explanation).toMatch(/(conflict|dispute|refute|contradict)/i);
  });

  // TEST 7: Insufficient evidence returns INSUFFICIENT_EVIDENCE without hallucinating
  it('TEST 7: Unknown claim with zero evidence returns INSUFFICIENT_EVIDENCE', () => {
    const unknownClaim = 'A covert submarine base was discovered beneath Lake Titicaca in September 2026.';
    const irrelevantEvidence = [
      {
        id: 'art-20',
        title: 'Weather forecast calls for rain across the Great Lakes region',
        summary: 'Meteorologists predict heavy rainfall over the weekend.',
        source_name: 'Weather Channel',
        published_at: new Date().toISOString(),
      },
    ];

    const result = verifyClaim({ text: unknownClaim }, irrelevantEvidence);

    expect(result.status).toBe('UNVERIFIED');
    expect(result.evidenceState).toBe('INSUFFICIENT_EVIDENCE');
    expect(result.explanation).toMatch(/(insufficient|lacks|unsupported|do not contain direct|unable)/i);
    expect(result.independentSourceCount).toBe(0);
  });
});
