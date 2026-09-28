/**
 * External Fact Check API Integration (Google Fact Check Tools API)
 * Queries verified third-party fact checks as supplementary evidence,
 * keeping external ratings transparently distinguished from Pramāṇa's internal evidence analysis.
 */

const GOOGLE_FACT_CHECK_ENDPOINT = 'https://factchecktools.googleapis.com/v1alpha1/claims:search';

/**
 * Search external fact check registries for a claim query or topic.
 *
 * @param {string} query - Factual statement or claim text
 * @param {object} [options]
 * @param {string} [options.languageCode='en']
 * @param {number} [options.maxAgeDays]
 * @returns {Promise<Array<object>>} Normalized external fact checks
 */
export async function searchExternalFactChecks(query, { languageCode = 'en', maxAgeDays = null } = {}) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery || cleanQuery.length < 5) return [];

  // Google Fact Check API key: check dedicated key or fall back to Gemini API key
  const apiKey = process.env.GOOGLE_FACT_CHECK_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return [];
  }

  try {
    const url = new URL(GOOGLE_FACT_CHECK_ENDPOINT);
    url.searchParams.set('query', cleanQuery.slice(0, 150));
    url.searchParams.set('languageCode', languageCode);
    url.searchParams.set('key', apiKey);
    if (maxAgeDays) {
      url.searchParams.set('maxAgeDays', String(maxAgeDays));
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      // Non-fatal: log warning and degrade gracefully
      return [];
    }

    const data = await response.json();
    const claims = data.claims || [];

    return claims.slice(0, 5).map((item) => {
      const review = (item.claimReview && item.claimReview[0]) || {};
      return {
        claimText: item.text,
        claimant: item.claimant || 'Public Statement',
        claimDate: item.claimDate || null,
        publisher: review.publisher?.name || 'Fact Check Registry',
        publisherSite: review.publisher?.site || null,
        reviewDate: review.reviewDate || null,
        textualRating: review.textualRating || 'Unrated',
        reviewUrl: review.url || null,
        title: review.title || null,
        isExternalAuthority: true,
      };
    });
  } catch (err) {
    // Non-blocking degradation
    return [];
  }
}
