/**
 * Populate database from dummy.txt logs
 * Usage: node populate-db.js
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const db = require('./db');

// Path to dummy logs file
const DUMMY_FILE = path.resolve(__dirname, '../dummy.txt');

// Regex pattern to extract query, user email, and org
// New format: "The query expansion for query 'ORIGINAL' from ID USER@EMAIL of org ORG is: 'EXPANDED'"
const PATTERN = /The query expansion for query '.+?' from ID ([^\s]+@[^\s]+) of org (.+?) is: '([\s\S]+?)(?:\\n)?'$/;

/**
 * Convert timestamp format from "YYYY:MM:DD:HH:MM:SS" to "YYYY-MM-DD HH:MM:SS"
 */
function convertTimestamp(logTimestamp) {
  const parts = logTimestamp.split(':');
  if (parts.length >= 6) {
    return `${parts[0]}-${parts[1]}-${parts[2]} ${parts[3]}:${parts[4]}:${parts[5]}`;
  }
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

/**
 * Parse a single log line
 */
function parseLogLine(line) {
  try {
    const logEntry = JSON.parse(line);
    const message = logEntry.message || logEntry.msg || '';

    // Check if message matches our pattern
    const match = message.match(PATTERN);
    if (match) {
      // New format: "The query expansion for query 'ORIGINAL' from ID USER@EMAIL of org ORG is: 'EXPANDED'"
      // match[1] = userEmail, match[2] = org, match[3] = expanded query
      const userEmail = match[1];
      const org = match[2];
      const query = match[3]; // Store the expanded query

      // Convert timestamp
      const timestamp = convertTimestamp(logEntry.ts);

      return {
        timestamp,
        query,
        user_email: userEmail,
        org
      };
    }
  } catch (err) {
    // Malformed JSON, skip silently
  }

  return null;
}

/**
 * Populate database from dummy file
 */
async function populateDatabase() {
  try {
    console.log('[POPULATE] Initializing database...');
    db.init();

    if (!fs.existsSync(DUMMY_FILE)) {
      console.error(`[POPULATE] Dummy file not found: ${DUMMY_FILE}`);
      process.exit(1);
    }

    console.log(`[POPULATE] Reading logs from: ${DUMMY_FILE}`);
    const content = fs.readFileSync(DUMMY_FILE, 'utf-8');
    const lines = content.split('\n');

    let insertedCount = 0;
    let skippedCount = 0;

    for (const line of lines) {
      if (!line.trim()) continue;

      const parsedData = parseLogLine(line);
      if (parsedData) {
        try {
          db.insertQuery(
            parsedData.timestamp,
            parsedData.query,
            parsedData.user_email,
            parsedData.org
          );
          insertedCount++;
          console.log(`  ✓ Inserted: ${parsedData.user_email} - ${parsedData.query.substring(0, 50)}...`);
        } catch (err) {
          if (err.message.includes('UNIQUE')) {
            skippedCount++;
          } else {
            console.error(`[POPULATE] Error inserting query:`, err.message);
          }
        }
      } else {
        skippedCount++;
      }
    }

    // Get stats
    const stats = db.getStats();

    console.log('\n[POPULATE] Import Summary:');
    console.log(`  Total lines read: ${lines.length}`);
    console.log(`  Successfully inserted: ${insertedCount}`);
    console.log(`  Skipped/duplicates: ${skippedCount}`);
    console.log('\n[POPULATE] Database Statistics:');
    console.log(`  Total queries in DB: ${stats.total_queries}`);
    console.log(`  Unique users: ${stats.unique_users}`);
    console.log(`  Date range: ${stats.date_range.earliest} to ${stats.date_range.latest}`);

    console.log('\n[POPULATE] ✅ Database population complete!');
    process.exit(0);
  } catch (err) {
    console.error('[POPULATE] Error:', err.message);
    process.exit(1);
  }
}

// Run
populateDatabase();
