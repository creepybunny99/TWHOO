/**
 * StitchLogger — Global Activity & Debug Logger
 * 
 * Captures all key events across the app and stores them in localStorage.
 * The Admin Panel reads from this to display a real-time activity feed.
 * 
 * Auto-intercepts: console.log, console.warn, console.error
 * Manual events: StitchLogger.log(level, tag, message, detail)
 */

const STORAGE_KEY = 'stitch_activity_log';
const MAX_LOGS = 500; // keep the last 500 entries

const LOG_LEVELS = {
  info:    { label: 'INFO',    color: '#3b82f6', emoji: 'ℹ️' },
  success: { label: 'SUCCESS', color: '#10b981', emoji: '✅' },
  warn:    { label: 'WARN',    color: '#f59e0b', emoji: '⚠️' },
  error:   { label: 'ERROR',   color: '#ef4444', emoji: '🔴' },
  debug:   { label: 'DEBUG',   color: '#8b5cf6', emoji: '🔍' },
  upload:  { label: 'UPLOAD',  color: '#06b6d4', emoji: '☁️' },
  auth:    { label: 'AUTH',    color: '#adff2f', emoji: '🔐' },
  nav:     { label: 'NAV',     color: '#a855f7', emoji: '🧭' },
  db:      { label: 'DB',      color: '#f97316', emoji: '🗄️' },
};

let _listeners = [];

const StitchLogger = {
  log(level = 'info', tag = 'APP', message = '', detail = null) {
    const entry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      tag,
      message: String(message).slice(0, 500),
      detail: detail ? JSON.stringify(detail).slice(0, 1000) : null,
      user: (() => {
        try {
          const u = JSON.parse(localStorage.getItem('stitch_current_user') || '{}');
          return u.name || u.email || 'guest';
        } catch { return 'guest'; }
      })(),
    };

    try {
      const existing = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      const updated = [entry, ...existing].slice(0, MAX_LOGS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      // Silently fail — logger must never crash the app
    }

    // Notify any live listeners (for real-time UI updates)
    _listeners.forEach(fn => { try { fn(entry); } catch {} });

    return entry;
  },

  info:    (tag, msg, detail) => StitchLogger.log('info',    tag, msg, detail),
  success: (tag, msg, detail) => StitchLogger.log('success', tag, msg, detail),
  warn:    (tag, msg, detail) => StitchLogger.log('warn',    tag, msg, detail),
  error:   (tag, msg, detail) => StitchLogger.log('error',   tag, msg, detail),
  debug:   (tag, msg, detail) => StitchLogger.log('debug',   tag, msg, detail),
  upload:  (tag, msg, detail) => StitchLogger.log('upload',  tag, msg, detail),
  auth:    (tag, msg, detail) => StitchLogger.log('auth',    tag, msg, detail),
  nav:     (tag, msg, detail) => StitchLogger.log('nav',     tag, msg, detail),
  db:      (tag, msg, detail) => StitchLogger.log('db',      tag, msg, detail),

  getLogs(limit = MAX_LOGS) {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').slice(0, limit);
    } catch { return []; }
  },

  clearLogs() {
    localStorage.removeItem(STORAGE_KEY);
    _listeners.forEach(fn => { try { fn(null); } catch {} });
  },

  subscribe(fn) {
    _listeners.push(fn);
    return () => { _listeners = _listeners.filter(l => l !== fn); };
  },

  exportCSV() {
    const logs = StitchLogger.getLogs();
    const header = 'Timestamp,Level,Tag,User,Message,Detail\n';
    const rows = logs.map(l =>
      `"${l.timestamp}","${l.level}","${l.tag}","${l.user}","${l.message.replace(/"/g, "'")}","${(l.detail || '').replace(/"/g, "'")}"`
    ).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twhoo_log_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  getLevelMeta(level) {
    return LOG_LEVELS[level] || LOG_LEVELS.info;
  },

  LOG_LEVELS,
};

// ── Console Interceptor ────────────────────────────────────────────────────
// Wraps native console methods to also send to StitchLogger
const _origLog   = console.log.bind(console);
const _origWarn  = console.warn.bind(console);
const _origError = console.error.bind(console);

console.log = (...args) => {
  _origLog(...args);
  const str = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  if (str.startsWith('[Stitch') || str.startsWith('[TWHOO')) {
    const tag = str.match(/\[([^\]]+)\]/)?.[1] || 'APP';
    StitchLogger.info(tag, str.replace(/^\[[^\]]+\]\s*/, ''));
  }
};

console.warn = (...args) => {
  _origWarn(...args);
  const str = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  const tag = str.match(/\[([^\]]+)\]/)?.[1] || 'APP';
  StitchLogger.warn(tag, str.replace(/^\[[^\]]+\]\s*/, ''));
};

console.error = (...args) => {
  _origError(...args);
  const str = args.map(a => {
    if (a instanceof Error) return `${a.name}: ${a.message}`;
    if (typeof a === 'object') return JSON.stringify(a);
    return String(a);
  }).join(' ');
  const tag = str.match(/\[([^\]]+)\]/)?.[1] || 'ERROR';
  StitchLogger.error(tag, str.replace(/^\[[^\]]+\]\s*/, ''));
};

// ── Navigation Tracker ─────────────────────────────────────────────────────
// Logs hash-based SPA route changes
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    StitchLogger.nav('ROUTER', `Navigated to ${window.location.hash || '/'}`);
  });

  // Log uncaught errors
  window.addEventListener('error', (e) => {
    StitchLogger.error('UNCAUGHT', `${e.message} (${e.filename}:${e.lineno})`, { stack: e.error?.stack });
  });

  window.addEventListener('unhandledrejection', (e) => {
    StitchLogger.error('PROMISE', `Unhandled rejection: ${e.reason?.message || e.reason}`);
  });
}

export default StitchLogger;
