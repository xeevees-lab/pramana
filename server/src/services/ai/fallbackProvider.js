/**
 * Fallback AI Provider for PRAMĀṆA
 *
 * Provides deterministic, verifiable extractive synthesis and NLP utilities
 * when external LLM providers (e.g. Google Gemini) are unavailable, rate-limited,
 * or unconfigured. Never invents facts, hallucinated citations, or stock dates.
 */

export class FallbackProvider {
  constructor() {
    this.name = 'fallback';
  }

  isConfigured() {
    return true;
  }

  /**
   * Deterministically synthesize answer text from retrieved snippets.
   *
   * @param {object} options
   * @param {string} options.prompt - Prompt or user query
   * @param {string} [options.systemPrompt]
   * @param {Array<object>} [options.contextItems=[]] - Articles or dispatches provided
   * @returns {Promise<{ text: string, citations: Array<object>, isFallback: boolean }>}
   */
  async generateText({ prompt = '', contextItems = [] } = {}) {
    if (!contextItems || contextItems.length === 0) {
      return {
        text: 'Insufficient independent evidence is currently available in the PRAMĀṆA knowledge corpus to address this inquiry.',
        citations: [],
        isFallback: true,
      };
    }

    // Extract top key points from verified snippets
    const paragraphs = [];
    const citations = [];

    const topItems = contextItems.slice(0, 4);
    for (const item of topItems) {
      const title = item.title || item.headline || '';
      const summary = item.summary || item.excerpt || (item.content ? item.content.slice(0, 200) : '');
      const source = item.source_name || item.publisher || 'Independent Reporting';
      const date = item.published_at ? new Date(item.published_at).toLocaleDateString() : '';

      if (summary) {
        paragraphs.push(`${summary.trim()}`);
      } else if (title) {
        paragraphs.push(`According to ${source}${date ? ` (${date})` : ''}, "${title}".`);
      }

      if (item.url) {
        citations.push({
          title: title || source,
          uri: item.url,
          publisher: source,
          date,
        });
      }
    }

    const synthesis = paragraphs.length > 0
      ? paragraphs.join('\n\n')
      : 'Corroborated reporting is recorded in institutional memory, but specific details remain limited.';

    return {
      text: synthesis,
      citations,
      isFallback: true,
    };
  }

  /**
   * Fallback for vector embedding: returns null to cleanly trigger PostgreSQL full-text search.
   */
  async generateEmbedding() {
    return null;
  }

  /**
   * Extractive entity extraction using regex patterns.
   */
  async extractEntities(title = '', content = '') {
    const text = `${title} ${content}`;
    const entities = [];
    const seen = new Set();

    // Match capitalized proper nouns (2-3 words)
    const matches = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g) || [];
    for (const match of matches) {
      const clean = match.trim();
      if (!seen.has(clean) && clean.length > 3 && !['The', 'This', 'That', 'These', 'Those'].includes(clean)) {
        seen.add(clean);
        entities.push({
          name: clean,
          type: 'topic',
          description: `Entity mentioned in reporting: ${clean}`,
        });
      }
      if (entities.length >= 6) break;
    }
    return entities;
  }

  /**
   * Extractive claim propositions from text.
   */
  async extractClaims(title = '', content = '') {
    const sentences = `${title}. ${content}`
      .split(/(?<=[.?!])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 25 && s.length < 220);

    const claims = [];
    for (const s of sentences.slice(0, 4)) {
      claims.push({
        text: s.replace(/^[•\-\s]+/, ''),
        claim_type: 'factual',
        information_class: 'fact',
      });
    }
    return claims;
  }

  /**
   * Extractive event synthesis.
   */
  async synthesizeEvent(snippets = []) {
    if (!snippets || snippets.length === 0) return null;
    const first = snippets[0] || '';
    const lines = first.split('\n');
    const headline = lines[0]?.replace(/^\[.*?\]:\s*"?/, '')?.replace(/"?$/, '') || 'Unfolding Event Dispatch';
    const summary = lines.slice(1).join(' ').trim() || first.slice(0, 240);

    return {
      title: headline.slice(0, 100),
      summary: summary.slice(0, 300),
      category: 'politics',
      severity: 'normal',
    };
  }
}
