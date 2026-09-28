-- ============================================================
-- Migration 006: Historical Intelligence, Ingestion Runs, Source Health & Evidence Engine
-- Fully additive migration — preserves all existing tables, rows, columns, and constraints
-- ============================================================

-- 1. Ingestion Runs (restartable historical backfill & ingestion checkpoints)
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
  run_type TEXT NOT NULL DEFAULT 'scheduled' CHECK (run_type IN ('scheduled', 'backfill', 'manual')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'paused')),
  date_from TIMESTAMPTZ,
  date_to TIMESTAMPTZ,
  checkpoint_cursor TEXT,
  checkpoint_state JSONB DEFAULT '{}',
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_failed INTEGER NOT NULL DEFAULT 0,
  error_details TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_runs_source ON ingestion_runs(source_id);
CREATE INDEX IF NOT EXISTS idx_ingestion_runs_status ON ingestion_runs(status);
CREATE INDEX IF NOT EXISTS idx_ingestion_runs_type ON ingestion_runs(run_type);
CREATE INDEX IF NOT EXISTS idx_ingestion_runs_created ON ingestion_runs(created_at DESC);

-- 2. Source Health and Metadata Additions
ALTER TABLE sources
  ADD COLUMN IF NOT EXISTS health_status TEXT NOT NULL DEFAULT 'healthy',
  ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_success_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_failure_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error_message TEXT,
  ADD COLUMN IF NOT EXISTS rate_limit_per_minute INTEGER DEFAULT 60,
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS categories TEXT[] DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_sources_health_status ON sources(health_status);

-- 3. Historical Claim & Temporal Validity Additions
ALTER TABLE claims
  ADD COLUMN IF NOT EXISTS claimant TEXT,
  ADD COLUMN IF NOT EXISTS claim_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS valid_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS valid_to TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS temporal_status TEXT NOT NULL DEFAULT 'CURRENT',
  ADD COLUMN IF NOT EXISTS evidence_state TEXT NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS independent_sources_count INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_claims_temporal_status ON claims(temporal_status);
CREATE INDEX IF NOT EXISTS idx_claims_evidence_state ON claims(evidence_state);
CREATE INDEX IF NOT EXISTS idx_claims_claim_date ON claims(claim_date DESC);
CREATE INDEX IF NOT EXISTS idx_claims_valid_range ON claims(valid_from, valid_to);

-- 4. Evidence Temporal & Source Grouping Additions
ALTER TABLE evidence
  ADD COLUMN IF NOT EXISTS temporal_relevance TEXT DEFAULT 'contemporaneous',
  ADD COLUMN IF NOT EXISTS source_group TEXT,
  ADD COLUMN IF NOT EXISTS observed_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_evidence_source_group ON evidence(source_group);
CREATE INDEX IF NOT EXISTS idx_evidence_observed ON evidence(observed_at DESC);

-- 5. Article Wire Syndication & Observational Tracking Additions
ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS is_wire_reprint BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS syndicated_from_id UUID REFERENCES articles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS observed_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_articles_wire_reprint ON articles(is_wire_reprint);
CREATE INDEX IF NOT EXISTS idx_articles_syndicated_from ON articles(syndicated_from_id);
CREATE INDEX IF NOT EXISTS idx_articles_observed_at ON articles(observed_at DESC);

-- 6. Event Precedent & Temporal Chaining Additions
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS temporal_precedent_id UUID REFERENCES events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS superseded_by_id UUID REFERENCES events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS valid_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS valid_to TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_events_precedent ON events(temporal_precedent_id);
CREATE INDEX IF NOT EXISTS idx_events_valid_range ON events(valid_from, valid_to);
