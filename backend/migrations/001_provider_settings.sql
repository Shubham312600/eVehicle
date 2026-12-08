CREATE TABLE IF NOT EXISTS vehicle_provider_settings (
  provider_id TEXT PRIMARY KEY CHECK (provider_id IN ('stampmitra', 'hyperverge', 'mock')),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority BETWEEN 1 AND 1000),
  timeout_ms INTEGER NOT NULL DEFAULT 8000 CHECK (timeout_ms BETWEEN 250 AND 30000),
  max_calls_per_minute INTEGER NOT NULL DEFAULT 0 CHECK (max_calls_per_minute BETWEEN 0 AND 10000),
  fallback_on_rate_limit BOOLEAN NOT NULL DEFAULT FALSE,
  fallback_on_timeout BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE vehicle_provider_settings ADD COLUMN IF NOT EXISTS fallback_on_timeout BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO vehicle_provider_settings(provider_id, enabled, priority, timeout_ms, max_calls_per_minute, fallback_on_rate_limit)
VALUES
  ('stampmitra', FALSE, 10, 10000, 50, FALSE),
  ('hyperverge', FALSE, 20, 12000, 0, FALSE),
  ('mock', FALSE, 1000, 1000, 0, FALSE)
ON CONFLICT (provider_id) DO NOTHING;
