CREATE TABLE share_links (
  token TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  first_opened_at INTEGER
);
--> statement-breakpoint
CREATE INDEX share_links_created_at_idx ON share_links (created_at DESC);
--> statement-breakpoint
CREATE TABLE public_content (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  title TEXT NOT NULL,
  greeting TEXT NOT NULL,
  suggestions TEXT NOT NULL
);
