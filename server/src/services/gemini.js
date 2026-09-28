import { getAIProvider, GeminiProvider } from './ai/index.js';
import config from '../config/index.js';

/**
 * Get or initialize the Gemini client singleton.
 * Returns null if GEMINI_API_KEY is not configured.
 */
export function getGeminiClient() {
  const provider = getAIProvider();
  if (provider instanceof GeminiProvider && provider.client) {
    return provider.client;
  }
  return null;
}

/**
 * Check if Gemini is configured.
 */
export function isGeminiConfigured() {
  return Boolean(config.gemini.apiKey);
}

/**
 * Generate a 768-dimensional text embedding for vector search.
 * Returns null if provider fails or embedding is unsupported.
 * @param {string} text
 * @returns {Promise<number[]|null>}
 */
export async function generateEmbedding(text) {
  const provider = getAIProvider();
  return provider.generateEmbedding(text);
}

/**
 * Extract named entities from article text.
 * @param {string} title
 * @param {string} content
 * @returns {Promise<Array<{name: string, type: string, description?: string}>>}
 */
export async function extractEntities(title, content) {
  const provider = getAIProvider();
  return provider.extractEntities(title, content);
}

/**
 * Extract factual claims from article text.
 * @param {string} title
 * @param {string} content
 * @returns {Promise<Array<{text: string, claim_type: string, information_class: string}>>}
 */
export async function extractClaims(title, content) {
  const provider = getAIProvider();
  return provider.extractClaims(title, content);
}

/**
 * Synthesize an event summary from multiple article titles and summaries.
 * @param {string[]} articleSnippets
 * @returns {Promise<{title: string, summary: string, category: string, severity: string}|null>}
 */
export async function synthesizeEvent(articleSnippets) {
  const provider = getAIProvider();
  return provider.synthesizeEvent(articleSnippets);
}
