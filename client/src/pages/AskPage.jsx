import { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../services/api.js';
import useAuthStore from '../stores/authStore.js';
import '../styles/ask-workspace.css';

const STARTER_PROMPTS = [
  { label: 'Trump Tariff Policy', query: 'What is the current policy and timeline regarding Trump tariff proposals?' },
  { label: 'BRICS Summit', query: 'What are the key developments, agreements, and statements from the BRICS summit?' },
  { label: 'New Delhi Developments', query: 'What are the verified facts regarding recent governmental developments in New Delhi?' },
  { label: 'Nepal Flood Situation', query: 'What is actually happening with the Nepal floods and landslides?' },
];


/**
 * Cleanly format text paragraphs, stripping stray markdown headers/rules
 * and safely rendering inline bold text without literal asterisks.
 */
function CleanParagraph({ text }) {
  if (!text) return null;
  const cleaned = text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^---+\s*$/gm, '')
    .replace(/^>\s*/gm, '')
    .trim();

  if (!cleaned) return null;

  // Render inline bold elements cleanly
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p className="ask-workspace__paragraph">
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
      })}
    </p>
  );
}

/**
 * Temporal & Current Status Banner Component
 * Distinguishes whether an event is actively unfolding or a recent/historical dispatch.
 */
function CurrentStatusBanner({ currentStatus }) {
  if (!currentStatus || (!currentStatus.headline && !currentStatus.description)) return null;

  const { isActive, headline, description } = currentStatus;

  return (
    <div className={`ask-workspace__status-banner ${isActive ? 'ask-workspace__status-banner--active' : 'ask-workspace__status-banner--settled'}`}>
      <div className="ask-workspace__status-header">
        <span className="ask-workspace__status-indicator">
          <span className={`ask-workspace__status-dot ${isActive ? 'ask-workspace__status-dot--pulse' : ''}`} />
          {isActive ? 'Actively Developing Event' : 'Recent Event Dispatch / Resolved'}
        </span>
        {headline && <span className="ask-workspace__status-headline">{headline}</span>}
      </div>
      {description && <p className="ask-workspace__status-desc">{description}</p>}
    </div>
  );
}

/**
 * Provenance Badge with 4 distinct tiers:
 * PRIMARY_SOURCE, SCIENTIFIC_INSTITUTIONAL, HIGH_QUALITY_NEWS, EXTERNAL_FALLBACK
 */
function ProvenanceBadge({ provenance }) {
  const p = (provenance || 'NEWS REPORTING').toUpperCase();
  let modifier = 'news';
  if (p.includes('PRIMARY')) modifier = 'primary';
  else if (p.includes('SCIENTIFIC') || p.includes('INSTITUTIONAL')) modifier = 'scientific';
  else if (p.includes('EXTERNAL')) modifier = 'external';

  return (
    <span className={`ask-workspace__provenance-tag ask-workspace__provenance-tag--${modifier}`}>
      ● {provenance || 'NEWS REPORTING'}
    </span>
  );
}

/**
 * Key Developments Card List (Part 20 & 21)
 * High-confidence bulleted cards with outlet, date, event, and why it matters
 */
function KeyDevelopmentsList({ developments }) {
  if (!developments || developments.length === 0) return null;

  return (
    <div className="ask-workspace__key-developments">
      <div className="ask-workspace__key-devs-heading">
        <span>⚡</span> Key Developments ({developments.length})
      </div>
      <div className="ask-workspace__key-devs-grid">
        {developments.map((dev, dIdx) => {
          const cardContent = (
            <>
              <div className="ask-workspace__key-dev-header">
                <span className="ask-workspace__key-dev-title">{dev.title}</span>
                <div className="ask-workspace__key-dev-meta">
                  {dev.organization && (
                    <span className="ask-workspace__key-dev-org">{dev.organization}</span>
                  )}
                  {dev.date && <span>{dev.date}</span>}
                </div>
              </div>
              {dev.whatHappened && (
                <p className="ask-workspace__key-dev-body">{dev.whatHappened}</p>
              )}
              {dev.whyItMatters && (
                <div className="ask-workspace__key-dev-why">
                  <strong>Context:</strong> {dev.whyItMatters}
                </div>
              )}
            </>
          );

          return dev.url ? (
            <a
              key={dIdx}
              href={dev.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ask-workspace__key-dev-card"
            >
              {cardContent}
            </a>
          ) : (
            <div key={dIdx} className="ask-workspace__key-dev-card">
              {cardContent}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Sources & Corroborating Dispatches Section
 */
function SourcesSection({ sources, moreSources }) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="ask-workspace__sources-section">
      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#6B7280' }}>
        Key Sources ({sources.length}):
      </span>
      <div className="ask-workspace__sources-pills">
        {sources.map((src, sIdx) => (
          <a
            key={sIdx}
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ask-workspace__source-pill"
          >
            <span>📰</span>
            <strong>{src.name || src.publisher}</strong>: {src.headline || src.title ? (src.headline || src.title).slice(0, 50) + '...' : 'Report'}
          </a>
        ))}
      </div>

      {moreSources && moreSources.length > 0 && (
        <details style={{ marginTop: '8px' }}>
          <summary style={{ fontSize: '0.75rem', color: '#6B7280', cursor: 'pointer', userSelect: 'none', padding: '2px 0' }}>
            + {moreSources.length} additional corroborated sources
          </summary>
          <div className="ask-workspace__sources-pills" style={{ marginTop: '6px' }}>
            {moreSources.map((src, mIdx) => (
              <a
                key={mIdx}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ask-workspace__source-pill"
              >
                <span>📰</span>
                <strong>{src.name || src.publisher}</strong>: {src.headline || src.title ? (src.headline || src.title).slice(0, 50) + '...' : 'Report'}
              </a>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Deterministic ML Escalation Forecast Card
 * Explicitly suppressed in Ask mode unless forecast was requested by user query!
 */
function MLForecastCard({ forecast, mode, queryIntent }) {
  if (!forecast || forecast.status !== 'FORECAST_PRODUCED') return null;

  // In Ask mode, suppress forecast unless specifically requested by query intent
  const isRequested = queryIntent?.forecastRequested === true;
  if (mode === 'ask' && !isRequested) {
    return null;
  }

  return (
    <div className="ask-workspace__forecast-card">
      <div className="ask-workspace__forecast-header">
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6D28D9', textTransform: 'uppercase' }}>
          ⚡ Calibrated ML Forecast: {forecast.target}
        </span>
        <span style={{ fontSize: '0.6875rem', color: '#6B7280' }}>
          Model: {forecast.modelVersion}
        </span>
      </div>
      <div className="ask-workspace__forecast-meter">
        <div
          className="ask-workspace__forecast-fill"
          style={{ width: `${Math.round(forecast.probability * 100)}%` }}
        />
      </div>
      <div className="ask-workspace__forecast-ci">
        <span>Predicted Probability: <strong>{(forecast.probability * 100).toFixed(1)}%</strong></span>
        <span>95% CI: [{(forecast.uncertaintyLower * 100).toFixed(1)}% – {(forecast.uncertaintyUpper * 100).toFixed(1)}%]</span>
      </div>
      <p style={{ fontSize: '0.75rem', color: '#4B5563', margin: '6px 0 0 0' }}>
        {forecast.explanation}
      </p>
    </div>
  );
}

/**
 * Chronological Timeline Component (Section 5 & 20)
 * Visualizes chronological milestones when temporal sequence is relevant
 */
function TimelineSection({ timeline }) {
  if (!timeline || timeline.length === 0) return null;

  return (
    <div className="ask-workspace__timeline-section">
      <div className="ask-workspace__timeline-header">
        <span>⏱️</span> Chronological Timeline ({timeline.length} milestones)
      </div>
      <div className="ask-workspace__timeline-track">
        {timeline.map((item, idx) => (
          <div key={item.id || idx} className="ask-workspace__timeline-node">
            <div className="ask-workspace__timeline-node-dot" />
            <div className="ask-workspace__timeline-node-content">
              <div className="ask-workspace__timeline-node-meta">
                <span className="ask-workspace__timeline-node-date">
                  {item.timestamp ? new Date(item.timestamp).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  }) : 'Undated'}
                </span>
                {item.phase && (
                  <span className={`ask-workspace__timeline-phase ask-workspace__timeline-phase--${(item.phase || '').toLowerCase()}`}>
                    {item.phase}
                  </span>
                )}
                {item.source && (
                  <span className="ask-workspace__timeline-node-source">
                    {item.source}
                  </span>
                )}
              </div>
              <div className="ask-workspace__timeline-node-title">
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title} ↗
                  </a>
                ) : (
                  <span>{item.title}</span>
                )}
              </div>
              {item.description && (
                <p className="ask-workspace__timeline-node-desc">
                  {item.description}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Collapsible Evidence & Verification Drawer (Section 6: Layer 2 Evidence Audit)
 * Secondary audit exposing: sources, publication dates, source groups,
 * internal vs external records, claims extracted, and limitations.
 */
function EvidenceDrawer({ msg }) {
  const drawer = msg.evidenceDrawer || {};
  const hasClaims = msg.claims && msg.claims.length > 0;
  const hasEntities = msg.graphContext?.entities && msg.graphContext.entities.length > 0;
  const hasEvents = msg.events && msg.events.length > 0;
  const hasCausal = msg.causalChain?.stages && Object.values(msg.causalChain.stages).some((s) => s.status !== 'MISSING_EVIDENCE');
  const sourceGroups = drawer.sourceGroups || [];
  const internalCount = drawer.internalRecordsCount ?? (msg.articles?.filter(a => !a.is_external).length || 0);
  const externalCount = drawer.externalRecordsCount ?? (msg.articles?.filter(a => a.is_external).length || 0);
  const uncertainty = drawer.uncertaintyExplanation || (msg.evidenceSufficiency?.isSufficient === false ? msg.evidenceSufficiency.reason : null);

  if (!hasClaims && !hasEntities && !hasEvents && !hasCausal && !msg.theVerifiedPicture && sourceGroups.length === 0 && !uncertainty) {
    return null;
  }

  const claimCount = msg.claims?.length || 0;
  const indepCount = drawer.sourceGroupsCount || (sourceGroups.length > 0 ? sourceGroups.length : (msg.sources?.length || 0));

  return (
    <details className="ask-workspace__evidence-drawer">
      <summary>
        <span>🔍 Layer 2: Evidence Audit &amp; Verification Details ({claimCount} claim{claimCount === 1 ? '' : 's'}, {indepCount} source cluster{indepCount === 1 ? '' : 's'})</span>
        <span style={{ fontSize: '0.6875rem', color: '#8B5CF6' }}>Toggle verification audit ▾</span>
      </summary>
      <div className="ask-workspace__evidence-drawer-content">
        {/* Layer 2 Audit Summary Cards */}
        <div className="ask-workspace__audit-summary-grid">
          <div className="ask-workspace__audit-card">
            <span className="ask-workspace__audit-card-title">PRAMĀṆA Institutional Memory</span>
            <span className="ask-workspace__audit-card-value">{internalCount} local record{internalCount === 1 ? '' : 's'}</span>
          </div>
          <div className="ask-workspace__audit-card">
            <span className="ask-workspace__audit-card-title">Live External Evidence</span>
            <span className="ask-workspace__audit-card-value">{externalCount} grounded record{externalCount === 1 ? '' : 's'}</span>
          </div>
          <div className="ask-workspace__audit-card">
            <span className="ask-workspace__audit-card-title">Independent Source Groups</span>
            <span className="ask-workspace__audit-card-value">{indepCount} cluster{indepCount === 1 ? '' : 's'}</span>
          </div>
        </div>

        {/* Uncertainty / Limitations Callout */}
        {uncertainty && (
          <div className="ask-workspace__limitations-box">
            <strong>Evidence Assessment &amp; Uncertainty:</strong> {uncertainty}
          </div>
        )}

        {/* Source Independence & Wire Syndication Groups */}
        {sourceGroups.length > 0 && (
          <div className="ask-workspace__source-groups-section">
            <div className="ask-workspace__section-heading">
              <span>📰</span> Source Independence &amp; Wire Deduplication ({sourceGroups.length} groups)
            </div>
            <div className="ask-workspace__source-groups-grid">
              {sourceGroups.map((grp, gIdx) => (
                <div key={gIdx} className="ask-workspace__source-group-card">
                  <div className="ask-workspace__source-group-header">
                    <strong>{grp.originalSource || grp.rootPublisher || 'Reporting Group'}</strong>
                    {grp.isWireOriginated && (
                      <span className="ask-workspace__wire-badge">Wire Service</span>
                    )}
                  </div>
                  {grp.syndications && grp.syndications.length > 0 ? (
                    <div className="ask-workspace__syndication-list">
                      <span className="ask-workspace__syndication-label">Syndicated across {grp.syndications.length} outlets:</span>
                      <span className="ask-workspace__syndication-outlets">
                        {grp.syndications.map((s) => s.publisher || s.name || s).join(', ')}
                      </span>
                    </div>
                  ) : (
                    <span className="ask-workspace__independent-tag">Materially independent dispatch</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* The Verified Picture if present inside drawer */}
        {msg.theVerifiedPicture && (
          <div className="ask-workspace__verified-callout">
            <div className="ask-workspace__verified-title">
              <span>✓</span> The Verified Picture
            </div>
            <p className="ask-workspace__verified-text">{msg.theVerifiedPicture}</p>
          </div>
        )}

        {/* Claims & Verification Section */}
        {hasClaims && (
          <div className="ask-workspace__claims-section">
            <div className="ask-workspace__claims-title">
              Evaluated Claims ({msg.claims.length})
            </div>
            <div className="ask-workspace__claims-grid">
              {msg.claims.map((claim, cIdx) => (
                <div key={cIdx} className="ask-workspace__claim-item">
                  <div className="ask-workspace__claim-meta">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          className={`badge ${
                            claim.status === 'VERIFIED'
                              ? 'badge--verified'
                              : claim.status === 'CONTRADICTED'
                              ? 'badge--contradicted'
                              : 'badge--unverified'
                          }`}
                        >
                          {claim.badgeLabel || claim.status}
                        </span>
                        {claim.independentSourceCount > 0 && (
                          <span style={{ fontSize: '0.6875rem', color: '#6B7280' }}>
                            {claim.independentSourceCount} indep. outlet(s)
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '0.625rem', color: '#9CA3AF', lineHeight: 1.3, marginTop: '1px' }}>
                        {claim.status === 'VERIFIED'
                          ? 'Corroborated by independent reporting'
                          : claim.status === 'CONTRADICTED'
                          ? 'Contradicted by identified source(s)'
                          : 'Insufficient independent evidence to verify'}
                      </span>
                    </div>
                  </div>
                  <p className="ask-workspace__claim-text">&ldquo;{claim.text}&rdquo;</p>
                  {claim.explanation && (
                    <div style={{ fontSize: '0.6875rem', color: '#6B7280', marginTop: '4px' }}>
                      {claim.explanation}
                    </div>
                  )}
                  {claim.claimType && (
                    <div style={{
                      marginTop: '6px',
                      paddingTop: '6px',
                      borderTop: '1px solid #F3F4F6',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}>
                      <span style={{ fontSize: '0.625rem', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase' }}>
                        Claim Type:
                      </span>
                      <span style={{
                        fontSize: '0.6875rem',
                        color: '#6D28D9',
                        background: '#F5F3FF',
                        padding: '1px 6px',
                        borderRadius: '3px',
                        border: '1px solid #EDE9FE',
                        fontWeight: 500,
                        textTransform: 'capitalize',
                      }}>
                        {(claim.claimType || 'factual').replace(/_/g, ' ')} assertion
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Knowledge Graph Entities */}
        {hasEntities && (
          <div>
            <span className="ask-workspace__section-heading">
              <span>🕸</span> Knowledge Graph Entities
            </span>
            <div className="ask-workspace__entities-grid">
              {msg.graphContext.entities.slice(0, 8).map((ent, eIdx) => (
                <div key={eIdx} className="ask-workspace__entity-chip">
                  <strong>{ent.name}</strong>
                  <span className="ask-workspace__entity-role">({ent.role})</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Living Events */}
        {hasEvents && (
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#4B5563', textTransform: 'uppercase' }}>
              Related Living Events:
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
              {msg.events.map((ev) => (
                <Link
                  key={ev.id}
                  to={`/event/${ev.id}`}
                  style={{
                    fontSize: '0.75rem',
                    color: '#6D28D9',
                    background: '#F5F3FF',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    textDecoration: 'none',
                    border: '1px solid #DDD6FE',
                  }}
                >
                  {ev.title} ↗
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Causal Chain if present */}
        {hasCausal && (
          <div className="ask-workspace__causal-section" style={{ marginTop: '8px' }}>
            <div className="ask-workspace__section-heading">
              <span>⤹</span> Causal Sequence &amp; Mechanism
            </div>
            <div className="ask-workspace__causal-grid">
              {Object.entries(msg.causalChain.stages)
                .filter(([_, data]) => data.status !== 'MISSING_EVIDENCE')
                .map(([stage, data]) => (
                  <div key={stage} className="ask-workspace__causal-card">
                    <div className="ask-workspace__causal-header">
                      <span className="ask-workspace__causal-stage">{stage.replace(/_/g, ' ')}</span>
                      <span className={`ask-workspace__causal-badge ${data.status === 'SUPPORTED' ? 'ask-workspace__causal-badge--supported' : 'ask-workspace__causal-badge--inferred'}`}>
                        {data.status}
                      </span>
                    </div>
                    <p className="ask-workspace__causal-desc">{data.description}</p>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

export default function AskPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlConvId = searchParams.get('cid');
  const urlQuery = searchParams.get('q');

  const { user } = useAuthStore();

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState(urlConvId || null);
  const [conversations, setConversations] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-3.5-flash-lite');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const threadEndRef = useRef(null);

  // Auto-scroll to bottom of thread
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Load conversation list when authenticated
  const fetchConversations = useCallback(async () => {
    if (!user) {
      setConversations([]);
      return;
    }
    setLoadingConversations(true);
    try {
      const res = await api.get('/ask/conversations');
      setConversations(res.conversations || []);
    } catch (err) {
      console.warn('Could not load conversations:', err);
    } finally {
      setLoadingConversations(false);
    }
  }, [user]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Load specific conversation messages
  const loadConversation = async (convId) => {
    if (!convId) return;
    setLoading(true);
    try {
      const res = await api.get(`/ask/conversations/${convId}`);
      setActiveConversationId(convId);
      const newParams = new URLSearchParams(searchParams);
      newParams.set('cid', convId);
      setSearchParams(newParams);

      // Reconstruct UI messages from stored messages
      const loadedMessages = (res.messages || []).map((m) => {
        if (m.role === 'user') {
          return { role: 'user', content: m.content };
        }
        const data = m.structured_data || {};
        return {
          role: 'assistant',
          mode: data.mode || res.conversation?.mode || 'ask',
          answer: data.answer || data.executiveSummary || m.content,
          directAnswer: data.directAnswer || data.answer || data.executiveSummary || m.content,
          executiveSummary: data.executiveSummary || m.content,
          keyDevelopments: data.keyDevelopments || [],
          evidenceDrawer: data.evidenceDrawer || null,
          queryIntent: data.queryIntent || null,
          evidenceSufficiency: data.evidenceSufficiency || null,
          currentStatus: data.currentStatus,
          temporalIntent: data.temporalIntent,
          theVerifiedPicture: data.theVerifiedPicture,
          provenance: data.provenance || 'NEWS REPORTING',
          claims: data.claims || [],
          sources: data.sources || [],
          moreSources: data.moreSources || [],
          events: data.events || [],
          entities: data.entities || [],
          graphContext: data.graphContext,
          causalChain: data.causalChain,
          timeline: data.timeline || [],
          mlForecast: data.mlForecast,
          videoNote: data.videoNote,
        };
      });

      setMessages(loadedMessages);
    } catch (err) {
      console.error('Failed to load conversation:', err);
    } finally {
      setLoading(false);
    }
  };

  // Initial load if conversation ID in URL
  useEffect(() => {
    if (urlConvId && user) {
      loadConversation(urlConvId);
    }
  }, [urlConvId, user]);

  // Run initial query if query param (?q=...) is provided in URL
  useEffect(() => {
    if (urlQuery && messages.length === 0 && !loading) {
      handleSubmit(null, urlQuery);
    }
  }, [urlQuery]);

  // Start fresh conversation
  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setInput('');
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('cid');
    setSearchParams(newParams);
  };

  // Delete conversation
  const handleDeleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await api.delete(`/ask/conversations/${convId}`);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        handleNewChat();
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  const handleSubmit = async (e, forcedQuery = null) => {
    if (e) e.preventDefault();
    const queryToSend = (forcedQuery || input).trim();
    if (!queryToSend || loading) return;

    // Add user message to thread
    const userMsg = { role: 'user', content: queryToSend, mode: 'ask' };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    // Build conversation history for context preservation
    const conversationHistory = messages.map((m) => ({
      role: m.role,
      content: m.content || m.answer || '',
    }));

    try {
      const endpoint = '/ask/query';
      const payload = {
        query: queryToSend,
        mode: 'ask',
        conversationHistory,
        conversationId: activeConversationId || undefined,
      };

      const result = await api.post(endpoint, payload);

      if (result.conversationId && result.conversationId !== activeConversationId) {
        setActiveConversationId(result.conversationId);
        const newParams = new URLSearchParams(searchParams);
        newParams.set('cid', result.conversationId);
        setSearchParams(newParams);
        fetchConversations();
      }

      const assistantMsg = {
        role: 'assistant',
        mode: 'ask',
        answer: result.answer,
        directAnswer: result.directAnswer || result.answer,
        executiveSummary: result.executiveSummary || result.answer,
        keyDevelopments: result.keyDevelopments || [],
        evidenceDrawer: result.evidenceDrawer || null,
        queryIntent: result.queryIntent || null,
        evidenceSufficiency: result.evidenceSufficiency || null,
        currentStatus: result.currentStatus,
        temporalIntent: result.temporalIntent,
        theVerifiedPicture: result.theVerifiedPicture,
        provenance: result.provenance || 'NEWS REPORTING',
        claims: result.claims || [],
        sources: result.sources || [],
        moreSources: result.moreSources || [],
        events: result.events || [],
        entities: result.entities || [],
        graphContext: result.graphContext,
        causalChain: result.causalChain,
        timeline: result.timeline || [],
        mlForecast: result.mlForecast,
        videoNote: result.videoNote,
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          mode: 'ask',
          answer: err.message || 'An error occurred while researching this query. Please check connection and try again.',
          provenance: 'PUBLIC SIGNAL',
          claims: [],
          sources: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Filter conversations for the sidebar search
  const filteredConversations = conversations.filter((c) =>
    !historySearch.trim() || (c.title || '').toLowerCase().includes(historySearch.toLowerCase())
  );

  return (
    <div className="ask-layout" role="region" aria-label="AI Research Workspace">
      {/* Wireframe 2.1: Left Research History Sidebar */}
      <aside className={`ask-sidebar ${sidebarOpen ? 'ask-sidebar--open' : 'ask-sidebar--collapsed'}`} aria-label="Research History">
        {/* Brand & collapse */}
        <div className="ask-sidebar__brand">
          <Link to="/explore" className="ask-sidebar__logo">PRAMĀṆA</Link>
          <button
            type="button"
            className="ask-sidebar__toggle-inner"
            onClick={() => setSidebarOpen(false)}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            ✕
          </button>
        </div>

        {/* Primary New Chat Button */}
        <div className="ask-sidebar__actions">
          <button
            type="button"
            className="ask-sidebar__new-btn"
            onClick={handleNewChat}
            title="Start new research chat"
          >
            <span>+</span> New Chat
          </button>
        </div>

        {/* Search Input in Sidebar */}
        <div className="ask-sidebar__search-wrap">
          <svg className="ask-sidebar__search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            placeholder="Search recents..."
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            className="ask-sidebar__search-input"
            aria-label="Search recent conversations"
          />
        </div>

        {/* Recents List */}
        <div className="ask-sidebar__list">
          <div className="ask-sidebar__section-title">
            Recents {filteredConversations.length > 0 && `(${filteredConversations.length})`}
          </div>
          {loadingConversations ? (
            <div className="ask-sidebar__empty">Loading history...</div>
          ) : filteredConversations.length === 0 ? (
            <div className="ask-sidebar__empty">
              {historySearch
                ? 'No matching threads.'
                : user
                ? 'No saved research threads yet.'
                : 'Sign in to save research threads.'}
            </div>
          ) : (
            filteredConversations.map((conv) => (
              <div
                key={conv.id}
                className={`ask-sidebar__item ${conv.id === activeConversationId ? 'ask-sidebar__item--active' : ''}`}
                onClick={() => loadConversation(conv.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && loadConversation(conv.id)}
              >
                <div className="ask-sidebar__item-content">
                  <span className="ask-sidebar__item-title">{conv.title || 'Research Thread'}</span>
                  <span className="ask-sidebar__item-meta">
                    {new Date(conv.updated_at || conv.created_at).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  className="ask-sidebar__item-del"
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                  title="Delete thread"
                  aria-label="Delete thread"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>

        {/* Wireframe 2.1: Bottom User Widget in Sidebar */}
        <div className="ask-sidebar__user">
          <Link to="/profile" className="ask-sidebar__user-link">
            <div className="ask-sidebar__user-avatar">
              {(user?.custom_avatar_url || user?.photo_url) ? (
                <img src={user.custom_avatar_url || user.photo_url} alt="" />
              ) : (
                <span>{(user?.display_name || user?.email || 'U')[0].toUpperCase()}</span>
              )}
            </div>
            <div className="ask-sidebar__user-info">
              <span className="ask-sidebar__user-name">{user?.display_name || 'Researcher'}</span>
              <span className="ask-sidebar__user-sub">Account &amp; Settings</span>
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Research Workspace */}
      <div className="ask-workspace">
        {/* Header Bar */}
        <header className="ask-workspace__header">
          <div className="ask-workspace__header-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {!sidebarOpen && (
                <button
                  type="button"
                  className="ask-workspace__sidebar-toggle"
                  onClick={() => setSidebarOpen(true)}
                  title="Show Recents Sidebar"
                  aria-label="Show sidebar"
                >
                  ☰ Recents
                </button>
              )}
              <h1 className="ask-workspace__title">
                <span>◇</span> PRAMĀṆA Intelligence
              </h1>
            </div>

            <div className="ask-workspace__header-meta">
              <span className="ask-workspace__status-badge">
                <span className="ask-workspace__live-indicator">●</span>
                Conversational Intelligence &amp; Verification
              </span>
            </div>
          </div>
        </header>

        {/* Conversation Thread / Welcome Canvas */}
        <div className="ask-workspace__thread">
          {messages.length === 0 ? (
            <div className="ask-workspace__hero-welcome">
              {/* Wireframe 2.1: Large Centered Heading */}
              <h1 className="ask-workspace__hero-heading">
                WHAT ARE YOU LOOKING FOR?
              </h1>
              <p className="ask-workspace__hero-subheading">
                Multi-source intelligence, cross-verified facts, and living context.
              </p>

              {/* Wireframe 2.1: Large Central Search / Research Input */}
              <form onSubmit={handleSubmit} className="ask-hero-search-box">
                <button
                  type="button"
                  className={`ask-hero-search__action-btn ${showUrlInput ? 'ask-hero-search__action-btn--active' : ''}`}
                  onClick={() => setShowUrlInput(!showUrlInput)}
                  title="Attach article URL or document statement"
                  aria-label="Attach article URL"
                >
                  +
                </button>

                <div className="ask-hero-search__input-wrapper">
                  {showUrlInput && (
                    <div className="ask-hero-search__url-badge">
                      <span>🔗 Attachment / URL Mode</span>
                      <button type="button" onClick={() => setShowUrlInput(false)}>✕</button>
                    </div>
                  )}
                  <input
                    type="text"
                    className="ask-hero-search__input"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      showUrlInput
                        ? 'Paste article URL, dispatch link, or statement to verify...'
                        : 'Search global news, ask a question, or paste an article URL...'
                    }
                    autoFocus
                    disabled={loading}
                    aria-label="Research search input"
                  />
                </div>

                {/* Model Selector Dropdown */}
                <div className="ask-hero-search__model-select-wrap">
                  <select
                    className="ask-hero-search__model-select"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    aria-label="Select intelligence model"
                  >
                    <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
                    <option value="gemini-3.7-flash">Gemini 3.7 Flash</option>
                    <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
                  </select>
                </div>

                {/* Mic Action Icon */}
                <button
                  type="button"
                  className={`ask-hero-search__mic-btn ${isMicActive ? 'ask-hero-search__mic-btn--active' : ''}`}
                  onClick={() => setIsMicActive(!isMicActive)}
                  title={isMicActive ? 'Voice input listening...' : 'Voice Search'}
                  aria-label="Voice input"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                    <line x1="12" y1="19" x2="12" y2="23"/>
                    <line x1="8" y1="23" x2="16" y2="23"/>
                  </svg>
                </button>

                {/* Submit button */}
                <button
                  type="submit"
                  className="ask-hero-search__send-btn"
                  disabled={!input.trim() || loading}
                  aria-label="Execute search"
                >
                  →
                </button>
              </form>

              {/* Wireframe 2.1: Suggested Searches */}
              <div className="ask-hero-suggestions">
                <span className="ask-hero-suggestions__label">Suggested topics:</span>
                <div className="ask-hero-suggestions__chips">
                  {STARTER_PROMPTS.map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      className="ask-hero-suggestion-chip"
                      onClick={() => handleSubmit(null, prompt.query)}
                    >
                      {prompt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wireframe 2.1: Recent Research Threads if available */}
              {conversations.length > 0 && (
                <div className="ask-hero-recent-section">
                  <div className="ask-hero-recent__heading">RECENT RESEARCH</div>
                  <div className="ask-hero-recent__grid">
                    {conversations.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="ask-hero-recent-card"
                        onClick={() => loadConversation(c.id)}
                      >
                        <span className="ask-hero-recent-card__icon">◈</span>
                        <span className="ask-hero-recent-card__title">{c.title || 'Research Session'}</span>
                        <span className="ask-hero-recent-card__arrow">→</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (

            messages.map((msg, index) => (
              <div
                key={index}
                className={`ask-workspace__msg ${msg.role === 'user' ? 'ask-workspace__msg--user' : 'ask-workspace__msg--assistant'}`}
              >
                {msg.role === 'user' ? (
                  <div className="ask-workspace__msg-bubble">
                    {msg.content}
                  </div>
                ) : (
                  <div className="ask-workspace__report-card">
                    {/* Report Header */}
                    <div className="ask-workspace__report-header">
                      <ProvenanceBadge provenance={msg.provenance} />
                      {msg.accessState && msg.accessState !== 'DIRECT_QUERY' && (
                        <span style={{
                          fontSize: '0.6875rem',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: '#EEF2FF',
                          color: '#4F46E5',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em',
                        }}>
                          {msg.accessState.replace(/_/g, ' ')}
                        </span>
                      )}
                      <span style={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'capitalize' }}>
                        Mode: {msg.mode ? msg.mode.replace('_', ' ') : 'ask'}
                      </span>
                    </div>

                    {/* Current Status Banner (Multi-Lane Distinction) */}
                    {msg.currentStatus && (
                      <CurrentStatusBanner currentStatus={msg.currentStatus} />
                    )}

                    {/* Video Metadata Notice if applicable */}
                    {msg.videoNote && (
                      <div className="ask-workspace__video-note">
                        <span>ℹ️</span> {msg.videoNote}
                      </div>
                    )}

                    {/* Unified Multi-Layer Intelligence Answer Flow */}
                    {/* 1. Direct Editorial Answer (2-6 paragraphs) */}
                    <div className="ask-workspace__report-body">
                      {(msg.directAnswer || msg.executiveSummary || msg.answer || '')
                        .split('\n\n')
                        .map((paragraph, pIdx) => (
                          <CleanParagraph key={pIdx} text={paragraph} />
                        ))}
                    </div>

                    {/* 2. Key Developments Cards */}
                    <KeyDevelopmentsList developments={msg.keyDevelopments} />

                    {/* 3. Chronological Timeline */}
                    <TimelineSection timeline={msg.timeline} />

                    {/* 4. Primary Evidence Sources */}
                    <SourcesSection sources={msg.sources} moreSources={msg.moreSources} />

                    {/* 5. Collapsible Layer 2 Evidence Audit Drawer */}
                    <EvidenceDrawer msg={msg} />

                    {/* 6. Calibrated Forecast ONLY IF user explicitly requested a forecast */}
                    <MLForecastCard forecast={msg.mlForecast} mode="ask" queryIntent={msg.queryIntent} />
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="ask-workspace__msg ask-workspace__msg--assistant">
              <div className="ask-workspace__report-card" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="loading__spinner" style={{ width: '20px', height: '20px' }} />
                <span style={{ fontSize: '0.875rem', color: '#6B7280' }}>
                  Cross-referencing dispatches, verifying evidence, and synthesizing response...
                </span>
              </div>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Persistent Bottom Input Bar */}
        <form className="ask-workspace__input-container" onSubmit={handleSubmit}>
          <div className="ask-workspace__input-row">
            <input
              type="text"
              className="ask-workspace__input-field"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question, investigate a topic, or paste an article URL..."
              aria-label="Ask query or URL input"
              disabled={loading}
            />
            <button
              type="submit"
              className="ask-workspace__submit-btn"
              disabled={!input.trim() || loading}
            >
              {loading ? 'Synthesizing...' : 'Ask →'}
            </button>
          </div>
          <div className="ask-workspace__input-hint">
            <span>Accepts natural language questions, topics, and article URLs. Evidence audit and citations attached.</span>
            <span>Historical memory and conversation context preserved across queries.</span>
          </div>
        </form>
      </div>
    </div>
  );
}
