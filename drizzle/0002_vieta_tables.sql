DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level INTEGER NOT NULL,
  mode TEXT NOT NULL,
  total INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  avg_sec REAL NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  level INTEGER NOT NULL,
  pattern TEXT NOT NULL,
  prompt TEXT NOT NULL,
  alpha TEXT NOT NULL,
  beta TEXT NOT NULL,
  sum_val TEXT NOT NULL,
  prod_val TEXT NOT NULL,
  user_answer TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  is_correct INTEGER NOT NULL,
  error_tag TEXT,
  elapsed_sec REAL NOT NULL,
  hint_used INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE review_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alpha TEXT NOT NULL,
  beta TEXT NOT NULL,
  sum_val TEXT NOT NULL,
  prod_val TEXT NOT NULL,
  level INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  last_result TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE bests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level INTEGER NOT NULL UNIQUE,
  best_accuracy REAL NOT NULL,
  best_avg_sec REAL NOT NULL,
  time_attack_best INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
