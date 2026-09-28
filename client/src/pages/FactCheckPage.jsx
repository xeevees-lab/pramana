import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../services/api.js';
import '../styles/fact-check.css';

const EXAMPLE_CLAIMS = [
  { label: 'Trump Tariff Policy (Broad Topic)', text: 'Trump tariff policy' },
  { label: 'Peru Archaeology (Corroborated)', text: 'Archaeologists in Peru uncovered an ancient tomb.' },
  { label: 'Nepal Flooding (Corroborated)', text: 'Nepal experienced intense monsoon flooding causing landslides and infrastructure damage.' },
  { label: 'AI Transparency (Accord)', text: 'Major technological nations enacted binding artificial intelligence transparency accords.' },
];

export default function FactCheckPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') || searchParams.get('claim') || '';

  const [inputQuery, setInputQuery] = useState(urlQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const handleVerify = async (queryText) => {
    const cleanText = (queryText || inputQuery || '').trim();
    if (!cleanText) return;

    setLoading(true);
    setError(null);

    try {
      const res = await api.post('/ask/fact-check', {
        query: cleanText,
      });
      setResult(res);
    } catch (err) {
      setError(err.message || 'Failed to execute claim verification against knowledge corpus.');
    } finally {
      setLoading(false);
    }
  };

  // Run initial query if query param is provided
  useEffect(() => {
    if (urlQuery) {
      setInputQuery(urlQuery);
      handleVerify(urlQuery);
    }
  }, [urlQuery]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!inputQuery.trim()) return;
    setSearchParams({ q: inputQuery.trim() });
    handleVerify(inputQuery.trim());
  };

  const getBadgeClass = (state, isBroadTopic) => {
    if (isBroadTopic) return 'fact-check-state-badge--topic';
    const s = (state || '').toUpperCase();
    if (s.includes('SUPPORTED')) return 'fact-check-state-badge--supported';
    if (s.includes('CONTRADICTED')) return 'fact-check-state-badge--contradicted';
    if (s.includes('CONTESTED') || s.includes('MIXED')) return 'fact-check-state-badge--contested';
    return 'fact-check-state-badge--insufficient';
  };

  const getBannerClass = (state, isBroadTopic) => {
    if (isBroadTopic) return 'fact-check-verdict-banner--topic';
    const s = (state || '').toLowerCase();
    if (s.includes('supported')) return 'fact-check-verdict-banner--supported';
    if (s.includes('contradicted')) return 'fact-check-verdict-banner--contradicted';
    if (s.includes('contested') || s.includes('mixed')) return 'fact-check-verdict-banner--contested';
    return 'fact-check-verdict-banner--insufficient';
  };

  return (
    <div className="fact-check-page">
      {/* 1. Header Masthead */}
      <div className="fact-check-masthead">
        <span className="fact-check-masthead__brand">PRAMĀṆA INTELLIGENCE</span>
        <h1 className="fact-check-masthead__title">Claim Verification & Fact Check</h1>
        <p className="fact-check-masthead__subtitle">
          Evidence-driven verification against institutional memory, multi-source dispatches,
          strict relevance gating, wire syndication deduplication, and external fact-checking registries.
        </p>
      </div>

      {/* 2. Verification Input Form */}
      <div className="fact-check-form-card">
        <form onSubmit={handleSubmit} className="fact-check-input-wrapper">
          <textarea
            className="fact-check-textarea"
            placeholder="Paste a specific factual claim, official statement, policy excerpt, or news assertion to audit..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            rows={3}
            aria-label="Claim text to verify"
          />

          <div className="fact-check-form-actions">
            <div className="fact-check-examples">
              <span>Sample Queries:</span>
              {EXAMPLE_CLAIMS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="fact-check-example-chip"
                  onClick={() => {
                    setInputQuery(ex.text);
                    setSearchParams({ q: ex.text });
                    handleVerify(ex.text);
                  }}
                >
                  {ex.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="fact-check-submit-btn"
              disabled={loading || !inputQuery.trim()}
            >
              <span>{loading ? 'Auditing Evidence...' : 'Audit Claim'}</span>
              <span>→</span>
            </button>
          </div>
        </form>
      </div>

      {/* 3. Error Alert */}
      {error && (
        <div className="empty-state" style={{ margin: '1rem auto 2rem', textAlign: 'center' }}>
          <div style={{ color: '#dc2626', fontWeight: 600, marginBottom: '0.5rem' }}>
            Verification Error
          </div>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>{error}</p>
        </div>
      )}

      {/* 4. Loading State */}
      {loading && (
        <div className="fact-check-loading-card">
          <div className="fact-check-spinner" />
          <div className="fact-check-loading-text">Applying Relevance Gate & Cross-Referencing Dispatches</div>
          <div className="fact-check-loading-subtext">
            Comparing subjects, predicates, wire duplication, and independent source clusters...
          </div>
        </div>
      )}

      {/* 5. Verification Results Dossier */}
      {result && !loading && (
        <div className="fact-check-results-grid">
          {/* Assessment Banner */}
          <div className={`fact-check-verdict-banner ${getBannerClass(result.evidenceState || result.claims?.[0]?.status, result.isBroadTopic)}`}>
            <div className="fact-check-verdict-header">
              <span className={`fact-check-state-badge ${getBadgeClass(result.evidenceState || result.claims?.[0]?.status, result.isBroadTopic)}`}>
                ● {result.isBroadTopic ? 'BROAD TOPIC' : (result.evidenceState || result.claims?.[0]?.badgeLabel || 'EVIDENCE AUDITED')}
              </span>

              <div className="fact-check-meta-stats">
                <span>
                  <strong>{result.independentSourceCount || 0}</strong> Independent Source Group(s)
                </span>
                <span>•</span>
                <span>
                  <strong>{result.totalArticlesCount || result.articles?.length || 0}</strong> Recorded Dispatches
                </span>
                {result.externalFactChecks?.length > 0 && (
                  <>
                    <span>•</span>
                    <span>
                      <strong>{result.externalFactChecks.length}</strong> External Registry Match(es)
                    </span>
                  </>
                )}
              </div>
            </div>

            <h2 className="fact-check-claim-text">&ldquo;{result.query}&rdquo;</h2>

            {/* AI Evidence Summary */}
            <div style={{ marginTop: '0.75rem', borderTop: '1px solid rgba(0,0,0,0.06)', paddingTop: '0.75rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569', display: 'block', marginBottom: '4px' }}>
                AI Evidence Summary
              </span>
              <p className="fact-check-reasoning-body" style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {result.aiEvidenceSummary || result.answer || result.executiveSummary}
              </p>
            </div>
          </div>

          {/* Detailed Evidence Grid: Source Independence & Evidence Cards */}
          <div className="fact-check-section-row">
            {/* Left Column: Source Independence Breakdown */}
            <div className="fact-check-card">
              <h3 className="fact-check-card__title">
                <span>Source Independence & Wire Syndication</span>
                <span className="fact-check-card__badge">
                  {result.sourceGroups?.length || 0} Distinct Groups
                </span>
              </h3>

              {result.sourceGroups && result.sourceGroups.length > 0 ? (
                <div className="fact-check-source-groups-list">
                  {result.sourceGroups.map((grp) => (
                    <div key={grp.id} className="fact-check-group-item">
                      <div className="fact-check-group-header">
                        <span className="fact-check-group-name">{grp.groupName}</span>
                        {grp.isWireSyndicate && (
                          <span className="fact-check-syndicate-tag">
                            Wire Syndicate ({grp.articleCount} reprint{grp.articleCount === 1 ? '' : 's'})
                          </span>
                        )}
                      </div>
                      <div className="fact-check-group-publishers">
                        Outlets: {(grp.publishers || []).join(', ') || grp.representativeArticle?.sourceName || 'Primary Source'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: 0 }}>
                  No independent corroborating source groups identified in the active search window.
                </p>
              )}
            </div>

            {/* Right Column: Corroborating Dispatches & Citations */}
            <div className="fact-check-card">
              <h3 className="fact-check-card__title">
                <span>Key Corroborating Evidence</span>
                <span className="fact-check-card__badge">
                  {result.sources?.length || 0} Recorded
                </span>
              </h3>

              {result.sources && result.sources.length > 0 ? (
                <div className="fact-check-evidence-list">
                  {result.sources.slice(0, 6).map((src, sIdx) => {
                    const rel = src.relevanceClassification || 'DIRECTLY_RELEVANT';
                    const relModifier = rel.includes('DIRECT') ? 'directly' : rel.includes('PARTIAL') ? 'partially' : 'background';
                    return (
                      <div key={sIdx} className="fact-check-evidence-item">
                        <div className="fact-check-evidence-source">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>{src.publisher || 'News Source'}</span>
                            <span className={`fact-check-relevance-tag fact-check-relevance-tag--${relModifier}`}>
                              {rel.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.6875rem', color: '#64748b' }}>
                            {src.publishedAt ? new Date(src.publishedAt).toLocaleDateString() : 'Recent'}
                          </span>
                        </div>
                        <p className="fact-check-evidence-text">
                          {src.headline ? `"${src.headline}" ` : ''}
                          {src.excerpt}
                        </p>
                        {src.url && (
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.75rem', color: '#2563eb', marginTop: '4px', display: 'inline-block' }}
                          >
                            View source dispatch ↗
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: 0 }}>
                  No directly corroborating dispatches passed the relevance gate for this assertion.
                </p>
              )}
            </div>
          </div>

          {/* Context & Background Dispatches (Relevance Gate Rejections) */}
          {result.backgroundArticles && result.backgroundArticles.length > 0 && (
            <details className="fact-check-card" style={{ cursor: 'pointer' }}>
              <summary className="fact-check-card__title" style={{ userSelect: 'none' }}>
                <span>Context & Background Dispatches ({result.backgroundArticles.length} excluded from proof) ▾</span>
              </summary>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '0.5rem 0 1rem 0' }}>
                These articles mention the entity or general setting but do not address the specific action or predicate asserted in the claim. They are classified strictly as background context.
              </p>
              <div className="fact-check-evidence-list">
                {result.backgroundArticles.slice(0, 4).map((art, aIdx) => (
                  <div key={aIdx} className="fact-check-evidence-item">
                    <div className="fact-check-evidence-source">
                      <span>{art.source_name || 'News Source'}</span>
                      <span className="fact-check-relevance-tag fact-check-relevance-tag--background">
                        BACKGROUND ONLY
                      </span>
                    </div>
                    <p className="fact-check-evidence-text">
                      <strong>{art.title}</strong>: {art.summary || (art.content ? art.content.slice(0, 140) + '...' : '')}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}

          {/* External Fact-Check Registries */}
          {result.externalFactChecks && result.externalFactChecks.length > 0 && (
            <div className="fact-check-card">
              <h3 className="fact-check-card__title">
                <span>External Fact-Check Registries (Third-Party Assessment)</span>
                <span className="fact-check-card__badge">
                  {result.externalFactChecks.length} External Review(s)
                </span>
              </h3>
              <div>
                {result.externalFactChecks.map((ext, eIdx) => (
                  <div key={eIdx} className="fact-check-external-item">
                    <div className="fact-check-external-header">
                      <span className="fact-check-external-publisher">{ext.publisher}</span>
                      <span className="fact-check-external-rating">
                        Rating: {ext.textualRating}
                      </span>
                    </div>
                    <div className="fact-check-external-claim">
                      Claim Evaluated: &ldquo;{ext.claimText}&rdquo; ({ext.claimant})
                    </div>
                    {ext.reviewUrl && (
                      <a
                        href={ext.reviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="fact-check-external-link"
                      >
                        Read publisher review at {ext.publisher} ↗
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chronological Timeline & Historical Context */}
          {result.timeline && result.timeline.length > 0 && (
            <div className="fact-check-card">
              <h3 className="fact-check-card__title">
                <span>Chronological Reporting Sequence & Historical Precedent</span>
                <span className="fact-check-card__badge">
                  {result.timeline.length} Milestones
                </span>
              </h3>

              <div className="fact-check-timeline">
                {result.timeline.slice(0, 8).map((node, tIdx) => (
                  <div key={tIdx} className="fact-check-timeline-node">
                    <span className="fact-check-timeline-date">
                      {node.date ? new Date(node.date).toLocaleDateString() : 'Historical'}
                    </span>
                    <span className="fact-check-timeline-title">
                      {node.title || node.headline || node.description}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Limitations Card */}
          {result.limitations && (
            <div className="fact-check-limitations-card">
              <div className="fact-check-limitations-title">
                <span>⚠️</span> Limitations & Evidentiary Boundaries
              </div>
              <p className="fact-check-limitations-body">
                {result.limitations}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
