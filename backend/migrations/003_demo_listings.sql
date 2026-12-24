-- Demo listings are stored like any other listing but flagged, so they can always be labelled, counted and removed separately.
ALTER TABLE users    ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE listings ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE listings ADD CONSTRAINT listings_demo_no_phone CHECK (NOT is_demo OR phone IS NULL);
CREATE INDEX listings_demo_idx ON listings (is_demo) WHERE is_demo;

-- One-time setup steps that must not run again (e.g. demo listings stay removed once an admin removed them).
CREATE TABLE setup_steps (
  name    text PRIMARY KEY,
  done_at timestamptz NOT NULL DEFAULT now()
);
