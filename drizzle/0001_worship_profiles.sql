CREATE TABLE worship_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  code_digest TEXT UNIQUE NOT NULL
);
--> statement-breakpoint
CREATE TABLE worship_sessions (
  token_digest TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES worship_profiles(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX worship_sessions_by_profile ON worship_sessions(profile_id);
--> statement-breakpoint
CREATE TABLE worship_entries (
  profile_id TEXT NOT NULL REFERENCES worship_profiles(id) ON DELETE CASCADE,
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 30),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  done INTEGER NOT NULL CHECK (done IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, day, id)
);
