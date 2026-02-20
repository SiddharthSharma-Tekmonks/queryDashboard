const fs = require('fs');
const path = require('path');
const db = require('./db');
const config = require('./config.json');

let logFilePath = process.env.LOG_FILE_PATH;
let lastReadSize = 0;
let watcherActive = false;
let processedLines = new Set();

// Regex pattern to extract query, user email, and org
// New format: "The query expansion for query 'ORIGINAL' from ID USER@EMAIL of org ORG is: 'EXPANDED'"
const PATTERN = /The query expansion for query '.+?' from ID ([^\s]+@[^\s]+) of org (.+?) is: '([\s\S]+?)(?:\\n)?'$/;

/**
 * Convert timestamp format from "YYYY:MM:DD:HH:MM:SS" to "YYYY-MM-DD HH:MM:SS"
 */
function convertTimestamp(logTimestamp) {
  // Assuming timestamp is in format: YYYY:MM:DD:HH:MM:SS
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
      const timestamp = convertTimestamp(logEntry.ts || logEntry.time || logEntry.timestamp || new Date().toISOString());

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
 * Read and process new log entries
 */
function processNewLogs() {
  try {
    if (!fs.existsSync(logFilePath)) {
      console.log(`[LOG-MONITOR] Log file not found: ${logFilePath}`);
      return;
    }

    const stats = fs.statSync(logFilePath);
    const currentSize = stats.size;

    // If file is smaller than before, it was likely rotated
    if (currentSize < lastReadSize) {
      console.log('[LOG-MONITOR] Log file rotated detected, resetting read position');
      lastReadSize = 0;
      processedLines.clear();
    }

    // Only read if file size has changed
    if (currentSize <= lastReadSize) {
      return;
    }

    // Read new content
    const buffer = Buffer.alloc(currentSize - lastReadSize);
    const fd = fs.openSync(logFilePath, 'r');
    fs.readSync(fd, buffer, 0, currentSize - lastReadSize, lastReadSize);
    fs.closeSync(fd);

    const newContent = buffer.toString('utf-8');
    const lines = newContent.split('\n');

    for (const line of lines) {
      if (!line.trim()) continue;

      // Skip if we've already processed this line
      const lineHash = `${lastReadSize}:${line}`.slice(0, 100);
      if (processedLines.has(lineHash)) continue;
      processedLines.add(lineHash);

      const parsedData = parseLogLine(line);
      if (parsedData) {
        try {
          db.insertQuery(
            parsedData.timestamp,
            parsedData.query,
            parsedData.user_email,
            parsedData.org
          );
          console.log(`[LOG-MONITOR] Inserted query from ${parsedData.user_email}`);
        } catch (err) {
          console.error('[LOG-MONITOR] Error inserting query:', err.message);
        }
      }
    }

    lastReadSize = currentSize;
  } catch (err) {
    console.error('[LOG-MONITOR] Error processing logs:', err.message);
  }
}

/**
 * Load existing logs on startup
 */
function loadExistingLogs() {
  try {
    if (!fs.existsSync(logFilePath)) {
      console.log(`[LOG-MONITOR] Log file not found: ${logFilePath}`);
      return;
    }

    console.log('[LOG-MONITOR] Loading existing logs...');
    const content = fs.readFileSync(logFilePath, 'utf-8');
    const lines = content.split('\n');
    let insertedCount = 0;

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
        } catch (err) {
          // Ignore duplicate key errors
          if (!err.message.includes('UNIQUE')) {
            console.error('[LOG-MONITOR] Error inserting query:', err.message);
          }
        }
      }
    }

    const stats = fs.statSync(logFilePath);
    lastReadSize = stats.size;
    console.log(`[LOG-MONITOR] Loaded ${insertedCount} queries from existing log`);
  } catch (err) {
    console.error('[LOG-MONITOR] Error loading existing logs:', err.message);
  }
}

/**
 * Start monitoring log file for changes
 */
function startMonitoring() {
  if (watcherActive) {
    console.log('[LOG-MONITOR] Already monitoring');
    return;
  }

  if (!logFilePath) {
    console.error('[LOG-MONITOR] LOG_FILE_PATH not set in environment');
    return;
  }

  console.log(`[LOG-MONITOR] Starting to monitor: ${logFilePath}`);

  // Load existing logs first
  loadExistingLogs();

  // Set up file watcher
  const watcher = fs.watch(logFilePath, (eventType, filename) => {
    if (eventType === 'change') {
      processNewLogs();
    }
  });

  // Also set up periodic check as fallback
  const intervalId = setInterval(processNewLogs, config.log.watchInterval);

  watcherActive = true;

  console.log('[LOG-MONITOR] Monitoring started');

  return {
    stop: () => {
      watcher.close();
      clearInterval(intervalId);
      watcherActive = false;
      console.log('[LOG-MONITOR] Monitoring stopped');
    }
  };
}

/**
 * Stop monitoring
 */
function stopMonitoring() {
  watcherActive = false;
  console.log('[LOG-MONITOR] Monitoring stopped');
}

module.exports = {
  startMonitoring,
  stopMonitoring,
  processNewLogs
};
