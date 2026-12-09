CREATE TABLE IF NOT EXISTS vehicle_consent_audit (
  event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_reference CHAR(64) NOT NULL CHECK (user_reference ~ '^[0-9a-f]{64}$'),
  notice_version TEXT NOT NULL CHECK (length(notice_version) BETWEEN 1 AND 64),
  consent_status TEXT NOT NULL CHECK (consent_status IN ('granted', 'withdrawn')),
  consented_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > consented_at)
);

CREATE INDEX IF NOT EXISTS vehicle_consent_audit_user_time_idx
  ON vehicle_consent_audit(user_reference, consented_at DESC);
CREATE INDEX IF NOT EXISTS vehicle_consent_audit_expiry_idx
  ON vehicle_consent_audit(expires_at);

CREATE TABLE IF NOT EXISTS vehicle_provider_runtime_state (
  provider_id TEXT PRIMARY KEY REFERENCES vehicle_provider_settings(provider_id) ON DELETE CASCADE,
  circuit_state TEXT NOT NULL DEFAULT 'closed' CHECK (circuit_state IN ('closed', 'open', 'half_open')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  successes INTEGER NOT NULL DEFAULT 0 CHECK (successes >= 0),
  records_found INTEGER NOT NULL DEFAULT 0 CHECK (records_found >= 0 AND records_found <= successes),
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  open_until TIMESTAMPTZ,
  probe_lease_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_provider_rate_windows (
  provider_id TEXT NOT NULL REFERENCES vehicle_provider_settings(provider_id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  call_count INTEGER NOT NULL DEFAULT 0 CHECK (call_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, window_start)
);

INSERT INTO vehicle_provider_runtime_state(provider_id)
SELECT provider_id FROM vehicle_provider_settings
ON CONFLICT (provider_id) DO NOTHING;
