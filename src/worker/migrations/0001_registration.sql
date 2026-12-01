CREATE TABLE registrations (
  id TEXT PRIMARY KEY,
  record_id TEXT UNIQUE,
  receipt TEXT NOT NULL,
  submitted_at TEXT,
  fields TEXT NOT NULL,
  captain_key TEXT NOT NULL,
  name_key TEXT NOT NULL,
  owner_email TEXT,
  status TEXT NOT NULL,
  synced_at TEXT,
  payload_hash TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  write_id TEXT
);
CREATE INDEX captain_lookup ON registrations(captain_key, name_key);
CREATE INDEX pending_registration ON registrations(record_id, submitted_at);

CREATE TABLE members (
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  student_key TEXT NOT NULL,
  PRIMARY KEY (registration_id, student_key)
);
CREATE INDEX member_lookup ON members(student_key);

CREATE TABLE claims (
  student_key TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE
);
CREATE TRIGGER prevent_member_claim BEFORE INSERT ON claims
WHEN EXISTS (
  SELECT 1 FROM members
  WHERE student_key = NEW.student_key AND registration_id != NEW.registration_id
)
BEGIN
  SELECT RAISE(ABORT, 'member_conflict');
END;

CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  email TEXT,
  registration_id TEXT,
  mac TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX challenge_expiry ON challenges(expires);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  email TEXT NOT NULL,
  registration_id TEXT,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);

CREATE TABLE legacy_invites (
  registration_id TEXT PRIMARY KEY REFERENCES registrations(id),
  email TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE audit (
  id INTEGER PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id),
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE corrections (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id),
  fields TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX correction_state ON corrections(state);

CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
