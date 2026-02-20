const axios = require('axios');
const config = require('./config.json');

const LLM_ENDPOINT = process.env.LLM_API_ENDPOINT;
const LLM_MODEL = process.env.LLM_MODEL || 'llama3';
const LLM_TIMEOUT = config.llm.timeout || 30000;

const SYSTEM_PROMPT = `You are a SQL query generator. Convert natural language questions to SQL queries for a SQLite database.

Database Schema:
- Table: queries
- Columns:
  - id (INTEGER, primary key)
  - timestamp (TEXT, format: "YYYY-MM-DD HH:MM:SS")
  - query (TEXT, the original query text)
  - user_email (TEXT, user's email address)
  - org (TEXT, organization name)
  - created_at (DATETIME, when record was inserted)

Rules:
1. Return ONLY the SQL query, no explanation or markdown formatting
2. Use proper SQL syntax for SQLite
3. Always use SELECT statements (no INSERT/UPDATE/DELETE)
4. For time-based queries, use datetime() and strftime() functions
5. Be case-insensitive for user emails (use COLLATE NOCASE)
6. For date comparisons, use date() function
7. For counting, use COUNT(*) and alias as 'count'

Examples:
- "show me queries from the last hour" → SELECT * FROM queries WHERE datetime(timestamp) >= datetime('now', '-1 hour')
- "how many queries did user@example.com ask" → SELECT COUNT(*) as count FROM queries WHERE user_email = 'user@example.com' COLLATE NOCASE
- "queries asked today" → SELECT * FROM queries WHERE date(timestamp) = date('now')
- "top 5 most active users" → SELECT user_email, COUNT(*) as query_count FROM queries GROUP BY user_email ORDER BY query_count DESC LIMIT 5`;

/**
 * Convert natural language question to SQL
 */
async function convertNLQtoSQL(question) {
  if (!LLM_ENDPOINT) {
    throw new Error('LLM_API_ENDPOINT not configured');
  }

  try {
    const payload = {
      model: LLM_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: question }
      ],
      temperature: config.llm.temperature || 0.1,
      max_tokens: config.llm.max_tokens || 500
    };

    console.log('[LLM] Sending request to:', LLM_ENDPOINT);

    const response = await axios.post(LLM_ENDPOINT, payload, {
      timeout: LLM_TIMEOUT,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (!response.data.choices || response.data.choices.length === 0) {
      throw new Error('No response from LLM');
    }

    let sql = response.data.choices[0].message.content.trim();

    // Remove markdown code blocks if present
    sql = sql.replace(/^```sql\s*/i, '').replace(/\s*```$/, '');
    sql = sql.replace(/^```\s*/i, '').replace(/\s*```$/, '');
    sql = sql.trim();

    // Basic validation
    if (!sql.toUpperCase().startsWith('SELECT')) {
      throw new Error('LLM did not return a SELECT statement');
    }

    console.log('[LLM] Generated SQL:', sql);
    return sql;
  } catch (err) {
    if (err.response) {
      console.error('[LLM] API Error:', err.response.status, err.response.data);
      throw new Error(`LLM API Error: ${err.response.status}`);
    } else if (err.code === 'ECONNREFUSED') {
      throw new Error('LLM server not reachable. Make sure your LLM endpoint is running.');
    } else if (err.code === 'ENOTFOUND') {
      throw new Error('LLM endpoint hostname not found. Check LLM_API_ENDPOINT configuration.');
    } else {
      throw new Error(`Failed to call LLM: ${err.message}`);
    }
  }
}

module.exports = {
  convertNLQtoSQL
};
