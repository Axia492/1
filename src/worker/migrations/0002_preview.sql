CREATE TABLE preview_records (
  id TEXT PRIMARY KEY,
  client_token TEXT UNIQUE,
  fields TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE preview_mail (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
