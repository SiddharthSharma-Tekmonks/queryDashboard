// DOM Elements
const questionInput = document.getElementById('questionInput');
const submitBtn = document.getElementById('submitBtn');
const loadingIndicator = document.getElementById('loadingIndicator');
const errorMessage = document.getElementById('errorMessage');
const resultsSection = document.getElementById('resultsSection');
const resultsTable = document.getElementById('resultsTable');
const resultsBody = document.getElementById('resultsBody');
const resultsCount = document.getElementById('resultsCount');
const sqlDisplay = document.getElementById('sqlDisplay');
const sqlCode = document.getElementById('sqlCode');
const sqlToggleBtn = document.getElementById('sqlToggleBtn');
const downloadBtn = document.getElementById('downloadBtn');

// Current results storage
let currentResults = [];
let currentQuestion = '';

// Event Listeners
submitBtn.addEventListener('click', handleSubmit);
questionInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.ctrlKey) {
    handleSubmit();
  }
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadStats();
  // Refresh stats every 30 seconds
  setInterval(loadStats, 30000);
});

/**
 * Load and display statistics
 */
async function loadStats() {
  try {
    const response = await fetch('/api/stats');
    const data = await response.json();

    if (data.success) {
      const stats = data.stats;
      document.getElementById('totalQueries').textContent = stats.total_queries.toLocaleString();
      document.getElementById('uniqueUsers').textContent = stats.unique_users;

      if (stats.date_range.earliest && stats.date_range.latest) {
        const earliest = new Date(stats.date_range.earliest).toLocaleDateString();
        const latest = new Date(stats.date_range.latest).toLocaleDateString();
        document.getElementById('dateRange').textContent = `${earliest} to ${latest}`;
      } else {
        document.getElementById('dateRange').textContent = 'No data';
      }
    }
  } catch (err) {
    console.error('Error loading stats:', err);
  }
}

/**
 * Handle submit button click
 */
async function handleSubmit() {
  const question = questionInput.value.trim();

  if (!question) {
    showError('Please enter a question');
    return;
  }

  await submitQuestion(question);
}

/**
 * Submit question to backend
 */
async function submitQuestion(question) {
  showLoading();
  hideError();
  hideResults();

  try {
    const response = await fetch('/api/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ question })
    });

    const data = await response.json();

    hideLoading();

    if (data.success) {
      displayResults(data.results, data.sql, data.count);
    } else {
      showError(data.error || 'An error occurred');
    }
  } catch (err) {
    hideLoading();
    showError('Failed to connect to server: ' + err.message);
  }
}

/**
 * Display results in table (dynamic columns)
 */
function displayResults(results, sql, count) {
  // Store current results for download
  currentResults = results;

  // Display SQL
  sqlCode.textContent = sql;

  // Clear table
  resultsBody.innerHTML = '';
  const thead = resultsTable.querySelector('thead tr');
  thead.innerHTML = '';

  // Handle empty results
  if (results.length === 0) {
    thead.innerHTML = '<th style="text-align: center;">No Results</th>';
    resultsBody.innerHTML = '<tr><td style="text-align: center; color: #999;">No results found</td></tr>';
  } else {
    // Get all unique column names from results
    const columns = [...new Set(results.flatMap(row => Object.keys(row)))];

    // Create table headers dynamically
    columns.forEach((col) => {
      const th = document.createElement('th');
      th.textContent = formatColumnName(col);
      thead.appendChild(th);
    });

    // Populate table rows
    results.forEach((row) => {
      const tr = document.createElement('tr');
      columns.forEach((col) => {
        const td = document.createElement('td');
        let value = row[col];

        // Format different column types
        if (col === 'query' && value) {
          // Truncate long query text
          td.innerHTML = `<span class="query-cell" title="${value}">${truncateText(value, 50)}</span>`;
        } else if (typeof value === 'number') {
          // Format numbers with proper spacing
          td.textContent = value.toLocaleString();
        } else if (value === null || value === undefined) {
          td.textContent = '-';
        } else {
          td.textContent = String(value);
        }
        tr.appendChild(td);
      });
      resultsBody.appendChild(tr);
    });
  }

  // Update count
  resultsCount.textContent = `Found ${count} result${count !== 1 ? 's' : ''}`;

  // Show results section
  resultsSection.classList.remove('hidden');
  scrollToResults();
}

/**
 * Format column name for display
 */
function formatColumnName(col) {
  return col
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Show loading indicator
 */
function showLoading() {
  loadingIndicator.classList.remove('hidden');
}

/**
 * Hide loading indicator
 */
function hideLoading() {
  loadingIndicator.classList.add('hidden');
}

/**
 * Show error message
 */
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.classList.remove('hidden');
  scrollToError();
}

/**
 * Hide error message
 */
function hideError() {
  errorMessage.classList.add('hidden');
}

/**
 * Hide results section
 */
function hideResults() {
  resultsSection.classList.add('hidden');
}

/**
 * Toggle SQL display
 */
function toggleSQL() {
  sqlDisplay.classList.toggle('hidden');
  const text = sqlToggleBtn.textContent;
  sqlToggleBtn.textContent = text === 'Show Generated SQL' ? 'Hide Generated SQL' : 'Show Generated SQL';
}

/**
 * Select suggestion and submit
 */
function selectSuggestion(suggestion) {
  questionInput.value = suggestion;
  submitQuestion(suggestion);
}

/**
 * Truncate text with ellipsis
 */
function truncateText(text, maxLength) {
  if (text.length > maxLength) {
    return text.substring(0, maxLength) + '...';
  }
  return text;
}

/**
 * Scroll to results
 */
function scrollToResults() {
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Scroll to error
 */
function scrollToError() {
  errorMessage.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Download results as CSV
 */
function downloadResults() {
  if (currentResults.length === 0) {
    showError('No results to download');
    return;
  }

  const csv = convertToCSV(currentResults);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const filename = `query-results-${timestamp}.csv`;

  downloadFile(csv, filename, 'text/csv');
}

/**
 * Convert results array to CSV format
 */
function convertToCSV(results) {
  if (results.length === 0) return '';

  // Get all column names
  const columns = [...new Set(results.flatMap(row => Object.keys(row)))];

  // Create header row
  const header = columns.map(col => `"${col}"`).join(',');

  // Create data rows
  const rows = results.map(row => {
    return columns.map(col => {
      const value = row[col];
      if (value === null || value === undefined) {
        return '';
      }
      // Escape quotes and wrap in quotes
      const escaped = String(value).replace(/"/g, '""');
      return `"${escaped}"`;
    }).join(',');
  });

  return [header, ...rows].join('\n');
}

/**
 * Trigger file download
 */
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
