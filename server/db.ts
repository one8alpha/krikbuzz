import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type SqliteDb = DatabaseSync;

export function createDatabase(dbPath?: string): SqliteDb {
  const target = dbPath ?? process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'krikbuzz.db');
  if (target !== ':memory:') {
    const dir = path.dirname(target);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(target);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  migrateSchema(db);
  seedFixtures(db);
  return db;
}

function migrateSchema(db: SqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      venue TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_a_short TEXT NOT NULL,
      team_b TEXT NOT NULL,
      team_b_short TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('live', 'innings_break', 'completed', 'upcoming')),
      overs_limit INTEGER NOT NULL,
      current_innings_number INTEGER NOT NULL DEFAULT 1,
      toss_winner TEXT NOT NULL,
      toss_decision TEXT NOT NULL,
      target_runs INTEGER,
      result_text TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS innings (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      total_runs INTEGER NOT NULL DEFAULT 0,
      wickets INTEGER NOT NULL DEFAULT 0,
      legal_balls INTEGER NOT NULL DEFAULT 0,
      extras_wides INTEGER NOT NULL DEFAULT 0,
      extras_noballs INTEGER NOT NULL DEFAULT 0,
      extras_byes INTEGER NOT NULL DEFAULT 0,
      extras_legbyes INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('in_progress', 'completed')) DEFAULT 'in_progress',
      UNIQUE(match_id, innings_number),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS balls (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      innings_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      legal_ball_number INTEGER NOT NULL,
      batter_name TEXT NOT NULL,
      bowler_name TEXT NOT NULL,
      runs_off_bat INTEGER NOT NULL,
      extra_runs INTEGER NOT NULL,
      total_runs INTEGER NOT NULL,
      extra_type TEXT NOT NULL CHECK(extra_type IN ('none', 'wide', 'noball', 'bye', 'legbye')),
      is_legal INTEGER NOT NULL CHECK(is_legal IN (0, 1)),
      is_wicket INTEGER NOT NULL CHECK(is_wicket IN (0, 1)),
      wicket_type TEXT,
      dismissed_batter TEXT,
      event_label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(match_id, seq),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS commentary (
      id TEXT PRIMARY KEY,
      ball_id TEXT NOT NULL UNIQUE,
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      text TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('gemini', 'fallback')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (ball_id) REFERENCES balls(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      bucket TEXT NOT NULL CHECK(bucket IN ('0-5', '6-10', '11+')),
      status TEXT NOT NULL CHECK(status IN ('pending', 'scored')) DEFAULT 'pending',
      actual_runs INTEGER,
      points_awarded INTEGER,
      created_at TEXT NOT NULL,
      scored_at TEXT,
      UNIQUE(match_id, innings_number, over_number, user_id),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      text TEXT NOT NULL,
      moderation_status TEXT NOT NULL CHECK(moderation_status IN ('approved', 'flagged')) DEFAULT 'approved',
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      innings_number INTEGER NOT NULL,
      summary_text TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('gemini', 'fallback')),
      created_at TEXT NOT NULL,
      UNIQUE(match_id, innings_number),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls(match_id, innings_number, over_number);
    CREATE INDEX IF NOT EXISTS idx_commentary_match_seq ON commentary(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions(match_id, innings_number, over_number);
    CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions(user_id, match_id);
    CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages(match_id, created_at);
  `);
}

function seedFixtures(db: SqliteDb): void {
  const existing = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo') as { id: string } | undefined;
  const now = new Date().toISOString();

  if (!existing) {
    db.prepare(`
      INSERT INTO matches (
        id, title, format, venue, team_a, team_a_short, team_b, team_b_short,
        status, overs_limit, current_innings_number, toss_winner, toss_decision,
        target_runs, result_text, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'demo',
      'Mumbai Strikers vs Bengaluru Titans',
      'T20 Demo',
      'Wankhede Stadium, Mumbai',
      'Mumbai Strikers',
      'MUM',
      'Bengaluru Titans',
      'BLR',
      'live',
      6,
      1,
      'Mumbai Strikers',
      'bat',
      null,
      null,
      now,
      now,
    );

    db.prepare(`
      INSERT INTO innings (id, match_id, innings_number, batting_team, bowling_team, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), 'demo', 1, 'Mumbai Strikers', 'Bengaluru Titans', 'in_progress');
  }

  const upcomingMatches = [
    {
      id: 'ind-aus-od',
      title: 'Chennai Super Kingsmen vs Kolkata Knights',
      format: 'T20 League',
      venue: 'M. A. Chidambaram Stadium, Chennai',
      teamA: 'Chennai Super Kingsmen',
      teamAShort: 'CSK',
      teamB: 'Kolkata Knights',
      teamBShort: 'KOL',
      status: 'upcoming',
      oversLimit: 20,
      tossWinner: 'Pending',
      tossDecision: 'Pending',
    },
    {
      id: 'del-hyd-t20',
      title: 'Delhi Capitals XI vs Hyderabad Chargers',
      format: 'T20 League',
      venue: 'Arun Jaitley Stadium, Delhi',
      teamA: 'Delhi Capitals XI',
      teamAShort: 'DEL',
      teamB: 'Hyderabad Chargers',
      teamBShort: 'HYD',
      status: 'upcoming',
      oversLimit: 20,
      tossWinner: 'Pending',
      tossDecision: 'Pending',
    },
  ];

  for (const m of upcomingMatches) {
    const found = db.prepare('SELECT id FROM matches WHERE id = ?').get(m.id) as { id: string } | undefined;
    if (!found) {
      db.prepare(`
        INSERT INTO matches (
          id, title, format, venue, team_a, team_a_short, team_b, team_b_short,
          status, overs_limit, current_innings_number, toss_winner, toss_decision,
          target_runs, result_text, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        m.id,
        m.title,
        m.format,
        m.venue,
        m.teamA,
        m.teamAShort,
        m.teamB,
        m.teamBShort,
        m.status,
        m.oversLimit,
        1,
        m.tossWinner,
        m.tossDecision,
        null,
        null,
        now,
        now,
      );
    }
  }
}

export function newId(): string {
  return crypto.randomUUID();
}
