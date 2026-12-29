-- Up Migration

-- The files are in the object store. The device that adds an image makes its id. A copy of a
-- note, or an image pasted into another note, keeps the id and gets a row for its own page.
CREATE TABLE images (
  page_id            uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  id                 uuid NOT NULL,
  uploaded_by        text REFERENCES "user"(id) ON DELETE SET NULL,
  -- Of the file that was uploaded, which is not kept.
  sha256             bytea NOT NULL CHECK (octet_length(sha256) = 32),
  width              integer NOT NULL CHECK (width > 0),
  height             integer NOT NULL CHECK (height > 0),
  byte_size          integer NOT NULL CHECK (byte_size > 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  -- Set while no block uses the image. The worker deletes it 30 days later.
  unreferenced_since timestamptz DEFAULT now(),
  PRIMARY KEY (page_id, id)
);
CREATE INDEX images_cleanup_idx ON images (unreferenced_since) WHERE unreferenced_since IS NOT NULL;

-- Down Migration

DROP TABLE images;
