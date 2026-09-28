import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../services/api.js';
import '../styles/fact-check.css';

const EXAMPLE_CLAIMS = [
  { label: 'Peru Archaeology', text: 'Archaeologists in Peru uncovered an ancient tomb.' },
  { label: 'Nepal Flooding', text: 'Nepal experienced intense monsoon flooding causing landslides and infrastructure damage.' },
  { label: 'BRICS Summit', text: 'BRICS member states signed economic partnership agreements in recent summits.' },
  { label: 'AI Regulation', text: 'Major technological nations enacted binding artificial intelligence transparency accords.' },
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

  const getBadgeClass = (state) => {
    const s = (state || '').toUpperCase();
    if (s.includes('SUPPORTED')) return 'fact-check-state-badge--supported';
    if (s.includes('CONTRADICTED')) return 'fact-check-state-badge--contradicted';
    if (s.includes('CONTESTED') || s.includes('MIXED')) return 'fact-check-state-badge--contested';
    return 'fact-check-state-badge--insufficient';
  };

  const getBannerClass = (state) => {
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
          wire syndication deduplication, and external fact-checking registries.
        </p>
      </div>

      {/* 2. Verification Input Form */}
      <div className="fact-check-form-card">
        <form onSubmit={handleSubmit} className="fact-check-input-wrapper">
          <textarea
            className="fact-check-textarea"
            placeholder="Paste a factual claim, official statement, news report excerpt, or article URL..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            rows={3}
            aria-label="Claim text to verify"
          />

          <div className="fact-check-form-actions">
            <div className="fact-check-examples">
              <span>Sample Claims:</span>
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
          <div className="fact-check-loading-text">Cross-referencing dispatches & institutional memory</div>
          <div className="fact-check-loading-subtext">
            Auditing wire duplication, independent source clusters, and timeline consistency...
          </div>
        </div>
      )}

      {/* 5. Verification Results Dossier */}
      {result && !loading && (
        <div className="fact-check-results-grid">
          {/* Assessment Banner */}
          <div className={`fact-check-verdict-banner ${getBannerClass(result.evidenceState || result.claims?.[0]?.status)}`}>
            <div className="fact-check-verdict-header">
              <span className={`fact-check-state-badge ${getBadgeClass(result.evidenceState || result.claims?.[0]?.status)}`}>
                ● {result.evidenceState || result.claims?.[0]?.badgeLabel || 'EVIDENCE AUDITED'}
              </span>

              <div className="fact-check-meta-stats">
                <span>
                  <strong>{result.independentSourceCount || 0}</strong> Independent Source Group(s)
                </span>
                <span>•</span>
                <span>
                  <strong>{result.totalArticlesCount || result.articles?.length || 0}</strong> Dispatches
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
            <p className="fact-check-reasoning-body">{result.answer || result.executiveSummary}</p>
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
                <span>Corroborating Dispatches & Evidence</span>
                <span className="fact-check-card__badge">
                  {result.sources?.length || 0} Recorded
                </span>
              </h3>

              {result.sources && result.sources.length > 0 ? (
                <div className="fact-check-evidence-list">
                  {result.sources.slice(0, 5).map((src, sIdx) => (
                    <div key={sIdx} className="fact-check-evidence-item">
                      <div className="fact-check-evidence-source">
                        <span>{src.publisher || 'News Source'}</span>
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
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: 0 }}>
                  No matching individual dispatches found for this assertion.
                </p>
              )}
            </div>
          </div>

          {/* External Fact-Check Registries (Transparently distinguished) */}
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
        </div>
      )}
    </div>
  );
}
