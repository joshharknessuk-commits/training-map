CREATE TABLE IF NOT EXISTS gym_source_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL,
  source_url text NOT NULL,
  page_type text NOT NULL DEFAULT 'unknown',
  cleaned_markdown text,
  content_hash text,
  scraped_at timestamptz NOT NULL DEFAULT now(),
  http_status integer,
  extraction_status text NOT NULL DEFAULT 'pending',
  error_message text
);
CREATE UNIQUE INDEX IF NOT EXISTS gym_source_pages_gym_url_hash_uidx ON gym_source_pages(gym_id, source_url, content_hash);

CREATE TABLE IF NOT EXISTS gym_field_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL,
  field_name text NOT NULL,
  value text NOT NULL,
  confidence_bps integer NOT NULL,
  source_url text NOT NULL,
  evidence_text text NOT NULL,
  extraction_method text NOT NULL,
  content_hash text NOT NULL,
  reason text,
  extracted_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS gym_field_evidence_dedupe_uidx ON gym_field_evidence(gym_id, field_name, value, source_url, content_hash, extraction_method);

CREATE TABLE IF NOT EXISTS gym_review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL,
  field_name text NOT NULL,
  candidate_value text NOT NULL,
  confidence_bps integer NOT NULL,
  source_url text NOT NULL,
  evidence_text text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS gym_review_items_open_dedupe_uidx ON gym_review_items(gym_id, field_name, candidate_value, source_url, status);
