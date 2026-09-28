import { GeminiProvider } from './geminiProvider.js';
import { FallbackProvider } from './fallbackProvider.js';

let activeProvider = null;
let fallbackProvider = null;

/**
 * Get or initialize the primary AI provider (Gemini if configured).
 * Returns FallbackProvider if Gemini is not configured.
 *
 * @returns {GeminiProvider|FallbackProvider}
 */
export function getAIProvider() {
  if (!fallbackProvider) {
    fallbackProvider = new FallbackProvider();
  }

  if (!activeProvider) {
    const gemini = new GeminiProvider();
    if (gemini.isConfigured()) {
      activeProvider = gemini;
    } else {
      activeProvider = fallbackProvider;
    }
  }

  return activeProvider;
}

/**
 * Get fallback provider explicitly.
 */
export function getFallbackAIProvider() {
  if (!fallbackProvider) {
    fallbackProvider = new FallbackProvider();
  }
  return fallbackProvider;
}

/**
 * Safe text generation helper with automatic failover between Gemini and Fallback.
 *
 * @param {object} params
 * @returns {Promise<{ text: string, citations: Array<object>, isFallback: boolean }>}
 */
export async function generateGroundedSynthesis(params) {
  const provider = getAIProvider();

  try {
    const result = await provider.generateText(params);
    if (result && result.text) {
      return result;
    }
  } catch (err) {
    console.warn(`[AI Hub] Primary provider (${provider.name}) failed: ${err.message}. Engaging deterministic fallback provider.`);
  }

  // Fallback to deterministic synthesis
  const fallback = getFallbackAIProvider();
  return fallback.generateText(params);
}

export { GeminiProvider, FallbackProvider };
