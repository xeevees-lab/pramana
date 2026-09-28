import { GoogleGenAI } from '@google/genai';
import config from '../../config/index.js';

const CANDIDATE_MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
];

export class GeminiProvider {
  constructor() {
    this.name = 'gemini';
    this.apiKey = config.gemini.apiKey || process.env.GEMINI_API_KEY || null;
    this.client = null;
    if (this.apiKey) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
  }

  isConfigured() {
    return Boolean(this.apiKey && this.client);
  }

  /**
   * Helper to execute a generateContent call with model fallbacks (e.g. 503 spikes).
   */
  async _generateWithFallback(buildRequestFn) {
    if (!this.isConfigured()) {
      throw new Error('Gemini API key is not configured.');
    }

    let lastError = null;
    for (const model of CANDIDATE_MODELS) {
      try {
        const req = buildRequestFn(model);
        const response = await this.client.models.generateContent(req);
        return { response, modelUsed: model };
      } catch (err) {
        lastError = err;
        // If 404 (model deprecated) or 503 (high demand spike), try next candidate
        const errMsg = err.message || '';
        if (errMsg.includes('503') || errMsg.includes('404') || errMsg.includes('UNAVAILABLE') || errMsg.includes('NOT_FOUND')) {
          console.warn(`[GeminiProvider] Model ${model} returned retryable error (${errMsg.slice(0, 80)}). Trying fallback model...`);
          continue;
        }
        // If 429 quota or other error, break out to let caller handle
        break;
      }
    }
    throw lastError;
  }

  /**
   * Grounded or standard text synthesis with optional Google Search Grounding.
   *
   * @param {object} options
   * @param {string} options.prompt
   * @param {string} [options.systemPrompt]
   * @param {boolean} [options.useSearchGrounding=false]
   * @param {Array<object>} [options.contextItems=[]]
   * @returns {Promise<{ text: string, citations: Array<object>, groundingMetadata?: object, isFallback?: boolean }>}
   */
  async generateText({ prompt = '', systemPrompt = '', useSearchGrounding = false, contextItems = [] } = {}) {
    if (!this.isConfigured()) {
      throw new Error('Gemini is not configured.');
    }

    const citations = [];
    let text = '';
    let groundingMetadata = null;

    // 1. Attempt Google Search Grounding if requested
    if (useSearchGrounding) {
      try {
        const { response } = await this._generateWithFallback((model) => ({
          model,
          contents: prompt,
          config: {
            systemInstruction: systemPrompt || undefined,
            tools: [{ googleSearch: {} }],
          },
        }));

        text = response.text || '';
        groundingMetadata = response.candidates?.[0]?.groundingMetadata || null;

        // Extract real verifiable citations directly from groundingChunks
        if (groundingMetadata?.groundingChunks) {
          for (const chunk of groundingMetadata.groundingChunks) {
            if (chunk.web?.uri) {
              citations.push({
                title: chunk.web.title || 'Web Source',
                uri: chunk.web.uri,
                source: 'Google Search Grounding',
              });
            }
          }
        }

        return { text, citations, groundingMetadata, isFallback: false };
      } catch (searchErr) {
        console.warn('[GeminiProvider] Google Search Grounding unavailable or quota exhausted:', searchErr.message.slice(0, 100));
        // Gracefully degrade to standard prompt-grounded generation with contextItems
      }
    }

    // 2. Standard prompt generation with verified dispatches in context
    try {
      const { response } = await this._generateWithFallback((model) => ({
        model,
        contents: prompt,
        config: {
          systemInstruction: systemPrompt || undefined,
        },
      }));

      text = response.text || '';

      // Preserve explicit citations from provided contextItems
      for (const item of (contextItems || []).slice(0, 8)) {
        if (item.url) {
          citations.push({
            title: item.title || item.headline || item.source_name || 'Dispatch',
            uri: item.url,
            publisher: item.source_name || item.publisher || 'Independent Reporting',
            publishedAt: item.published_at || item.publishedAt,
          });
        }
      }

      return { text, citations, groundingMetadata: null, isFallback: false };
    } catch (err) {
      console.error('[GeminiProvider] Text generation failed:', err.message);
      throw err;
    }
  }

  /**
   * Generate 768-dim text embeddings using configured embedding model.
   */
  async generateEmbedding(text) {
    if (!this.isConfigured() || !text || typeof text !== 'string') return null;

    try {
      const truncated = text.slice(0, 8000);
      const model = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
      const response = await this.client.models.embedContent({
        model,
        contents: truncated,
        config: {
          outputDimensionality: 768,
        },
      });

      const values = response?.embedding?.values || response?.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length > 0) {
        return values;
      }
      return null;
    } catch (err) {
      console.warn('[GeminiProvider Embedding] Failed to generate embedding:', err.message);
      return null;
    }
  }

  /**
   * Extract named entities from article text.
   */
  async extractEntities(title, content) {
    if (!this.isConfigured()) return [];

    const text = `${title}\n\n${(content || '').slice(0, 4000)}`;
    const prompt = `Extract all key entities mentioned in this news article.
Types allowed: "person", "organization", "country", "city", "location", "topic", "policy", "law".
Return a JSON array of objects with keys: "name" (canonical name), "type" (one of the allowed types), and "description" (1 sentence summary of their role in this story).
Article:
${text}

JSON array:`;

    try {
      const { response } = await this._generateWithFallback((model) => ({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      }));

      const parsed = JSON.parse(response.text.trim());
      if (Array.isArray(parsed)) {
        return parsed.filter(e => e.name && e.type);
      }
      return [];
    } catch (err) {
      console.warn('[GeminiProvider Entities] Extraction error:', err.message);
      return [];
    }
  }

  /**
   * Extract atomic factual claims.
   */
  async extractClaims(title, content) {
    if (!this.isConfigured()) return [];

    const text = `${title}\n\n${(content || '').slice(0, 4000)}`;
    const prompt = `Extract 3 to 6 atomic, verifiable factual claims from this news article.
Each claim must be:
1. An objective assertion of fact (not an opinion or stylistic commentary)
2. Self-contained and understandable on its own
3. Classified by type: "factual", "causal", "predictive", "statistical"
4. Classified by information_class: "fact" (direct assertion of occurrence), "context" (background circumstance), "narrative_signal" (framing or narrative assertion)

Return a JSON array of objects with keys:
- "text": The clear, concise factual claim statement
- "claim_type": "factual" | "causal" | "predictive" | "statistical"
- "information_class": "fact" | "context" | "narrative_signal"

Article:
${text}

JSON array:`;

    try {
      const { response } = await this._generateWithFallback((model) => ({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      }));

      const parsed = JSON.parse(response.text.trim());
      if (Array.isArray(parsed)) {
        return parsed.filter(c => c.text);
      }
      return [];
    } catch (err) {
      console.warn('[GeminiProvider Claims] Extraction error:', err.message);
      return [];
    }
  }

  /**
   * Synthesize an event summary from multiple article snippets.
   */
  async synthesizeEvent(articleSnippets) {
    if (!this.isConfigured() || articleSnippets.length === 0) return null;

    const prompt = `Synthesize an objective news event from these article snippets.
Produce a JSON object with:
- "title": Clear, neutral editorial headline (e.g. "Global Treaty Signed on Maritime Security")
- "summary": 2-3 sentence factual overview answering what, where, when, and who.
- "category": One of ["politics", "conflict", "diplomacy", "economics", "business", "markets", "science", "technology", "environment", "climate", "disasters", "law", "public_policy", "international_affairs", "social", "health", "sports", "culture", "other"]
- "severity": One of ["critical", "high", "normal", "low"]

Articles:
${articleSnippets.join('\n---\n')}

JSON object:`;

    try {
      const { response } = await this._generateWithFallback((model) => ({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      }));

      return JSON.parse(response.text.trim());
    } catch (err) {
      console.warn('[GeminiProvider Synthesize] Synthesis error:', err.message);
      return null;
    }
  }
}
