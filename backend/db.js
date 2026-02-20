const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const config = require('./config.json');

let db = null;

const DB_PATH = path.resolve(config.database.path);
const DB_DIR = path.dirname(DB_PATH);

/**
 * Initialize database with schema
 */
function init() {
  // Ensure data directory exists
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  // Create or open database
  db = new Database(DB_PATH);

  // Enable foreign keys
  db.pragma('journal_mode = WAL');

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS queries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      query TEXT NOT NULL,
      user_email TEXT NOT NULL,
      org TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_timestamp ON queries(timestamp);
    CREATE INDEX IF NOT EXISTS idx_user_email ON queries(user_email);
  `);

  console.log(`[DB] Initialized at ${DB_PATH}`);
}

/**
 * Insert a new query record
 */
function insertQuery(timestamp, query, userEmail, org) {
  if (!db) throw new Error('Database not initialized');

  const stmt = db.prepare(`
    INSERT INTO queries (timestamp, query, user_email, org)
    VALUES (?, ?, ?, ?)
  `);

  try {
    const result = stmt.run(timestamp, query, userEmail, org);
    return result.lastInsertRowid;
  } catch (err) {
    console.error('[DB] Error inserting query:', err.message);
    throw err;
  }
}

/**
 * Execute arbitrary SELECT query
 */
function executeQuery(sql) {
  if (!db) throw new Error('Database not initialized');

  try {
    const stmt = db.prepare(sql);
    const results = stmt.all();
    return results;
  } catch (err) {
    console.error('[DB] Error executing query:', err.message);
    throw err;
  }
}

/**
 * Get basic statistics
 */
function getStats() {
  if (!db) throw new Error('Database not initialized');

  try {
    const countStmt = db.prepare('SELECT COUNT(*) as count FROM queries');
    const totalCount = countStmt.get().count;

    const usersStmt = db.prepare('SELECT COUNT(DISTINCT user_email) as count FROM queries');
    const uniqueUsers = usersStmt.get().count;

    const rangeStmt = db.prepare(`
      SELECT
        MIN(timestamp) as earliest,
        MAX(timestamp) as latest
      FROM queries
    `);
    const range = rangeStmt.get();

    return {
      total_queries: totalCount,
      unique_users: uniqueUsers,
      date_range: {
        earliest: range.earliest || null,
        latest: range.latest || null
      }
    };
  } catch (err) {
    console.error('[DB] Error getting stats:', err.message);
    throw err;
  }
}

/**
 * Close database connection
 */
function close() {
  if (db) {
    db.close();
    db = null;
    console.log('[DB] Database closed');
  }
}

module.exports = {
  init,
  insertQuery,
  executeQuery,
  getStats,
  close
};
