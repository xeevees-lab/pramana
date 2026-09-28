import { query } from '../../db/pool.js';
import { normalizeArticle } from './normalizer.js';
import { computeContentHash, isDuplicate } from './deduplicator.js';
import { clusterArticle } from './clusterer.js';
import { detectWireService } from '../intelligence/claimVerifier.js';
import { isGeminiConfigured, generateEmbedding } from '../gemini.js';

const GDELT_DOC_API = 'https://api.gdeltproject.org/api/v2/doc/doc';

/**
 * Format a Date to GDELT API datetime: "YYYYMMDDHHMMSS"
 * @param {Date} date
 * @returns {string}
 */
function toGdeltDateTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date(date);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

/**
 * Parse GDELT seendate format: "YYYYMMDDTHHMMSSZ" into Date
 */
function parseGdeltDate(dateStr) {
  if (!dateStr) return new Date();
  try {
    const match = dateStr.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (match) {
      const [, y, m, d, h, min, s] = match;
      return new Date(Date.UTC(+y, +m - 1, +d, +h, +min, +s));
    }
    return new Date(dateStr);
  } catch {
    return new Date();
  }
}

/**
 * Run a controlled, restartable historical backfill batch.
 *
 * @param {object} params
 * @param {string} [params.runId] - Existing run ID to resume, or null to start new run
 * @param {string} [params.sourceId] - Target source ID
 * @param {Date|string} [params.dateFrom] - Start date
 * @param {Date|string} [params.dateTo] - End date
 * @param {string} [params.searchQuery='news'] - Query for archival records
 * @param {number} [params.batchSize=30] - Max records per batch
 * @returns {Promise<object>} Run summary including cursor and progress
 */
export async function executeHistoricalBackfillBatch({
  runId = null,
  sourceId = null,
  dateFrom = null,
  dateTo = null,
  searchQuery = 'news',
  batchSize = 30,
} = {}) {
  let activeRunId = runId;
  let activeDateFrom = dateFrom ? new Date(dateFrom) : new Date(Date.now() - 30 * 24 * 3600 * 1000);
  let activeDateTo = dateTo ? new Date(dateTo) : new Date();
  let cursor = null;
  let prevProcessed = 0;
  let prevFailed = 0;

  // 1. Resolve or resume existing run
  if (activeRunId) {
    const { rows } = await query(
      `SELECT * FROM ingestion_runs WHERE id = $1`,
      [activeRunId]
    );
    if (rows.length > 0) {
      const r = rows[0];
      sourceId = r.source_id;
      activeDateFrom = r.date_from ? new Date(r.date_from) : activeDateFrom;
      activeDateTo = r.date_to ? new Date(r.date_to) : activeDateTo;
      cursor = r.checkpoint_cursor;
      prevProcessed = r.records_processed || 0;
      prevFailed = r.records_failed || 0;
    }
  } else {
    const { rows } = await query(
      `INSERT INTO ingestion_runs (
         source_id, run_type, status, date_from, date_to, started_at
       ) VALUES ($1, 'backfill', 'running', $2, $3, NOW())
       RETURNING id`,
      [sourceId, activeDateFrom, activeDateTo]
    );
    activeRunId = rows[0].id;
  }

  // Update status to running
  await query(
    `UPDATE ingestion_runs SET status = 'running' WHERE id = $1`,
    [activeRunId]
  );

  let processedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  let nextCursor = null;

  try {
    // 2. Fetch historical records from GDELT Doc API using time range
    const url = new URL(GDELT_DOC_API);
    url.searchParams.set('query', searchQuery);
    url.searchParams.set('mode', 'artlist');
    url.searchParams.set('format', 'json');
    url.searchParams.set('maxrecords', String(Math.min(batchSize, 75)));
    url.searchParams.set('sort', 'datedesc');
    url.searchParams.set('startdatetime', toGdeltDateTime(activeDateFrom));
    url.searchParams.set('enddatetime', toGdeltDateTime(activeDateTo));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PramanaNewsIntelligence/1.0 (+https://github.com/pramana)',
        'Accept': 'application/json, text/plain, */*',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`GDELT API error: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    let data = { articles: [] };
    try {
      data = JSON.parse(text);
    } catch {
      console.warn('[HistoricalBackfill] GDELT response parsing warning (non-JSON)');
    }

    const rawArticles = data.articles || [];
    const geminiAvailable = isGeminiConfigured();

    // 3. Process each historical article through the pipeline
    for (const item of rawArticles) {
      try {
        const publishedDate = parseGdeltDate(item.seendate);
        const raw = {
          externalId: item.url,
          url: item.url || '',
          title: item.title || '',
          content: item.title || '',
          summary: item.title || '',
          author: item.domain || 'Archival Wire',
          publishedAt: publishedDate,
          imageUrl: item.socialimage || null,
          imageAttribution: item.domain || 'Archival Wire',
          language: item.language || 'en',
          sourceId: sourceId || null,
          sourceName: item.domain || 'GDELT Archive',
          sourceType: 'gdelt',
        };

        const normalized = normalizeArticle(raw);
        if (!normalized) continue;

        const contentHash = computeContentHash(normalized);
        if (await isDuplicate(contentHash)) {
          duplicateCount++;
          continue;
        }

        // Detect wire service
        const wireService = detectWireService(normalized);

        // Generate embedding if Gemini configured
        let embedding = null;
        if (geminiAvailable) {
          embedding = await generateEmbedding(`${normalized.title}\n\n${normalized.summary}`).catch(() => null);
        }

        // Insert into database
        const insertRes = await query(
          `INSERT INTO articles (
             source_id, external_id, url, title, content, summary,
             author, published_at, fetched_at, image_url, image_attribution,
             language, content_hash, embedding, wire_service, is_wire_reprint
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, NOW(), $9, $10,
             $11, $12, $13, $14, $15
           )
           ON CONFLICT (content_hash) DO NOTHING
           RETURNING id, title, summary, published_at, image_url, image_attribution, embedding`,
          [
            normalized.sourceId,
            normalized.externalId,
            normalized.url,
            normalized.title,
            normalized.content,
            normalized.summary,
            normalized.author,
            normalized.publishedAt,
            normalized.imageUrl,
            normalized.imageAttribution,
            normalized.language,
            contentHash,
            embedding ? JSON.stringify(embedding) : null,
            wireService,
            Boolean(wireService),
          ]
        );

        if (insertRes.rows.length === 0) {
          duplicateCount++;
          continue;
        }

        const savedArticle = insertRes.rows[0];
        await clusterArticle(savedArticle);

        processedCount++;
        nextCursor = item.seendate;
      } catch (itemErr) {
        failedCount++;
        console.warn('[HistoricalBackfill] Article processing warning:', itemErr.message);
      }
    }

    // 4. Update checkpoint state
    const isCompleted = rawArticles.length === 0 || rawArticles.length < batchSize;
    const finalStatus = isCompleted ? 'completed' : 'paused';

    await query(
      `UPDATE ingestion_runs
       SET status = $1,
           records_processed = $2,
           records_failed = $3,
           checkpoint_cursor = $4,
           completed_at = CASE WHEN $1 = 'completed' THEN NOW() ELSE completed_at END
       WHERE id = $5`,
      [
        finalStatus,
        prevProcessed + processedCount,
        prevFailed + failedCount,
        nextCursor || cursor,
        activeRunId,
      ]
    );

    return {
      runId: activeRunId,
      status: finalStatus,
      processed: processedCount,
      totalProcessed: prevProcessed + processedCount,
      duplicates: duplicateCount,
      failed: failedCount,
      cursor: nextCursor || cursor,
      isCompleted,
    };
  } catch (err) {
    await query(
      `UPDATE ingestion_runs
       SET status = 'failed',
           error_details = $1
       WHERE id = $2`,
      [err.message, activeRunId]
    );
    throw err;
  }
}

export const executeHistoricalBackfill = executeHistoricalBackfillBatch;
export default executeHistoricalBackfillBatch;
