require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const logMonitor = require('./log-monitor');
const llmClient = require('./llm-client');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || 'localhost';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// Request logging
app.use((req, res, next) => {
  console.log(`[SERVER] ${req.method} ${req.path}`);
  next();
});

/**
 * POST /api/query
 * Convert natural language question to SQL and execute it
 */
app.post('/api/query', async (req, res) => {
  try {
    const { question } = req.body;

    if (!question || typeof question !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Invalid request: question is required'
      });
    }

    // Convert NLQ to SQL
    console.log('[API] Converting question to SQL:', question);
    const sql = await llmClient.convertNLQtoSQL(question);

    // Execute SQL
    console.log('[API] Executing SQL:', sql);
    const results = db.executeQuery(sql);

    return res.json({
      success: true,
      sql,
      results,
      count: results.length
    });
  } catch (err) {
    console.error('[API] Error in /api/query:', err.message);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to process query'
    });
  }
});

/**
 * GET /api/stats
 * Get basic statistics
 */
app.get('/api/stats', (req, res) => {
  try {
    const stats = db.getStats();
    return res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error('[API] Error in /api/stats:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve stats'
    });
  }
});

/**
 * GET / - Serve frontend
 */
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

/**
 * Error handler
 */
app.use((err, req, res, next) => {
  console.error('[SERVER] Unhandled error:', err.message);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  });
});

/**
 * Start server
 */
function start() {
  try {
    // Initialize database
    db.init();

    // Start log monitoring
    logMonitor.startMonitoring();

    // Start server
    app.listen(PORT, HOST, () => {
      console.log(`[SERVER] Running on http://${HOST}:${PORT}`);
    });
  } catch (err) {
    console.error('[SERVER] Failed to start:', err.message);
    process.exit(1);
  }
}

/**
 * Graceful shutdown
 */
process.on('SIGINT', () => {
  console.log('[SERVER] Shutting down gracefully...');
  logMonitor.stopMonitoring();
  db.close();
  process.exit(0);
});

// Start the server
start();
