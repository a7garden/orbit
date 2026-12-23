PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS groups_tree (
  id TEXT PRIMARY KEY,
  parent TEXT REFERENCES groups_tree(id),
  instructions TEXT NOT NULL,
  CHECK (parent IS NULL OR parent <> id)
) STRICT;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  folder TEXT UNIQUE NOT NULL,
  group_id TEXT REFERENCES groups_tree(id)
) STRICT;
CREATE TABLE IF NOT EXISTS project_apps (
  project TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  manifest TEXT NOT NULL,
  PRIMARY KEY(project,id)
) STRICT;
CREATE TABLE IF NOT EXISTS plugin_releases (
  project TEXT NOT NULL,
  app TEXT NOT NULL,
  version INTEGER NOT NULL,
  digest TEXT NOT NULL,
  manifest TEXT NOT NULL,
  PRIMARY KEY(project,app,version),
  FOREIGN KEY(project,app) REFERENCES project_apps(project,id) ON DELETE CASCADE
) STRICT;
CREATE TABLE IF NOT EXISTS project_pages (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id),
  app TEXT NOT NULL,
  action TEXT NOT NULL,
  name TEXT NOT NULL,
  revision TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]'
) STRICT;
CREATE TABLE IF NOT EXISTS page_trash (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id),
  app TEXT NOT NULL,
  action TEXT NOT NULL,
  name TEXT NOT NULL,
  revision TEXT NOT NULL,
  items TEXT NOT NULL,
  definition TEXT NOT NULL,
  removed INTEGER NOT NULL
) STRICT;
-- Project mutation and its Durable task receipt commit in the same transaction.
CREATE TABLE IF NOT EXISTS page_tool_receipts (
  run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  task INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  PRIMARY KEY(run, task)
) STRICT;
CREATE INDEX IF NOT EXISTS pages_by_app ON project_pages(project,app);
CREATE TABLE IF NOT EXISTS marks (
  owner TEXT PRIMARY KEY,
  icon TEXT NOT NULL,
  picture BLOB
) STRICT;
CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS packs (id TEXT PRIMARY KEY, instructions TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS membership (
  project TEXT NOT NULL REFERENCES projects(id),
  pack TEXT NOT NULL REFERENCES packs(id),
  PRIMARY KEY(project, pack)
) STRICT;
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('staff','project')),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  project TEXT REFERENCES projects(id),
  paused INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  session TEXT UNIQUE
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS staff_name ON threads(name) WHERE kind='staff';
-- The parent row is a folderless conversation, not another bot. Older databases
-- keep their original threads.kind constraint. Only the room's seats own sessions.
CREATE TABLE IF NOT EXISTS rooms (
  thread TEXT PRIMARY KEY REFERENCES threads(id),
  revision TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS room_members (
  room TEXT NOT NULL REFERENCES rooms(thread),
  bot TEXT NOT NULL REFERENCES threads(id),
  position INTEGER,
  session TEXT UNIQUE,
  PRIMARY KEY(room,bot),
  UNIQUE(room,position)
) STRICT;
CREATE TABLE IF NOT EXISTS automations (
  id TEXT PRIMARY KEY,
  thread TEXT NOT NULL REFERENCES threads(id),
  name TEXT NOT NULL,
  prompt TEXT NOT NULL,
  schedule TEXT NOT NULL,
  approval INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  paused INTEGER NOT NULL DEFAULT 0,
  due INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS due_at ON automations(due) WHERE paused=0;
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  thread TEXT NOT NULL REFERENCES threads(id),
  automation TEXT REFERENCES automations(id),
  title TEXT,
  native_app TEXT,
  model TEXT,
  resume_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  round_id TEXT,
  speaker TEXT REFERENCES threads(id),
  speaker_name TEXT,
  connector INTEGER NOT NULL DEFAULT 0,
  parent_run TEXT REFERENCES runs(id),
  depth INTEGER NOT NULL DEFAULT 0,
  prompt TEXT NOT NULL,
  context TEXT NOT NULL,
  created INTEGER NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('approval','queued','starting','running','done','failed','cancelled','rejected','uncertain')),
  revision TEXT NOT NULL,
  result TEXT,
  unread INTEGER NOT NULL DEFAULT 0,
  finished INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS bot_offers (
  id TEXT PRIMARY KEY,
  run TEXT NOT NULL REFERENCES runs(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  project TEXT REFERENCES projects(id),
  icon TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','created','dismissed')),
  bot TEXT UNIQUE REFERENCES threads(id),
  CHECK((status='created') = (bot IS NOT NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS offers_by_run ON bot_offers(run);
CREATE UNIQUE INDEX IF NOT EXISTS single_writer ON runs(thread) WHERE phase IN ('starting','running');
CREATE INDEX IF NOT EXISTS queue ON runs(phase,thread);
CREATE INDEX IF NOT EXISTS latest_automation ON runs(automation) WHERE automation IS NOT NULL;
CREATE INDEX IF NOT EXISTS completed_runs ON runs(finished) WHERE finished IS NOT NULL;
CREATE INDEX IF NOT EXISTS unread_runs ON runs(unread) WHERE unread=1;
CREATE INDEX IF NOT EXISTS conversation_runs ON runs(thread);
CREATE INDEX IF NOT EXISTS thread_runs ON runs(thread,created);
