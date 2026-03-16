import { useState, useEffect, useRef } from 'react';
import StitchLogger from '../services/logger';

export function DebugTab() {
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const scrollRef = useRef(null);
  const [autoScroll, setAutoScroll] = useState(true);

  const [viewMode, setViewMode] = useState('app'); // 'app' or 'terminal'
  const [terminalLogs, setTerminalLogs] = useState([]);
  const [terminalLoading, setTerminalLoading] = useState(false);

  useEffect(() => {
    // Initial load for app logs
    setLogs(StitchLogger.getLogs());

    // Subscribe to new logs
    const unsubscribe = StitchLogger.subscribe((newLog) => {
      if (newLog === null) {
        setLogs([]);
      } else {
        setLogs(prev => [newLog, ...prev].slice(0, 500));
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (viewMode === 'terminal') {
      loadTerminalLogs();
    }
  }, [viewMode]);

  const loadTerminalLogs = async () => {
    setTerminalLoading(true);
    const data = await StitchService.getTerminalLogs();
    setTerminalLogs(data || []);
    setTerminalLoading(false);
  };

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [logs, terminalLogs, autoScroll]);

  const filteredLogs = logs.filter(l => {
    const matchesSearch = !filter || 
      l.message.toLowerCase().includes(filter.toLowerCase()) ||
      l.tag.toLowerCase().includes(filter.toLowerCase()) ||
      l.user.toLowerCase().includes(filter.toLowerCase());
    
    const matchesLevel = levelFilter === 'all' || l.level === levelFilter;
    
    return matchesSearch && matchesLevel;
  });

  const clearLogs = () => {
    if (window.confirm('Clear all activity logs from this device?')) {
      StitchLogger.clearLogs();
    }
  };

  return (
    <div className="admin-section fade-in debug-tab-container">
      <div className="section-header" style={{ marginBottom: '16px' }}>
        <div>
          <h2 style={{ margin: 0 }}>🪲 System Monitoring</h2>
          <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.6 }}>Real-time system telemetry and process output</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', padding: '4px', borderRadius: '8px' }}>
             <button 
               className={`btn btn-sm ${viewMode === 'app' ? 'btn-primary' : 'btn-secondary'}`} 
               style={{ border: 'none', background: viewMode === 'app' ? 'var(--hub-primary)' : 'transparent', color: viewMode === 'app' ? 'black' : 'white' }}
               onClick={() => setViewMode('app')}
             >
               App Activity
             </button>
             <button 
               className={`btn btn-sm ${viewMode === 'terminal' ? 'btn-primary' : 'btn-secondary'}`} 
               style={{ border: 'none', background: viewMode === 'terminal' ? 'var(--hub-primary)' : 'transparent', color: viewMode === 'terminal' ? 'black' : 'white' }}
               onClick={() => setViewMode('terminal')}
             >
               Terminal Output
             </button>
          </div>
          {viewMode === 'app' && (
            <>
              <button className="btn btn-secondary btn-sm" onClick={() => StitchLogger.exportCSV()}>Export CSV</button>
              <button className="btn btn-danger btn-sm" onClick={clearLogs}>Clear Logs</button>
            </>
          )}
          {viewMode === 'terminal' && (
            <button className="btn btn-secondary btn-sm" onClick={loadTerminalLogs} disabled={terminalLoading}>
              {terminalLoading ? 'Syncing...' : 'Refresh Logs'}
            </button>
          )}
        </div>
      </div>

      {viewMode === 'app' ? (
        <>
          <div className="debug-controls" style={{ 
            display: 'flex', 
            gap: '12px', 
            marginBottom: '16px', 
            padding: '12px', 
            background: '#f8fafc', 
            borderRadius: '8px',
            alignItems: 'center'
          }}>
            <div style={{ flex: 1, position: 'relative' }}>
              <input 
                type="text" 
                placeholder="Search message, tag, or user..." 
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                style={{ 
                  width: '100%', 
                  padding: '8px 12px', 
                  borderRadius: '6px', 
                  border: '1px solid #e2e8f0',
                  fontSize: '0.9rem'
                }}
              />
            </div>
            
            <select 
              value={levelFilter} 
              onChange={(e) => setLevelFilter(e.target.value)}
              style={{ 
                padding: '8px', 
                borderRadius: '6px', 
                border: '1px solid #e2e8f0',
                fontSize: '0.9rem',
                minWidth: '120px'
              }}
            >
              <option value="all">All Levels</option>
              {Object.entries(StitchLogger.LOG_LEVELS).map(([val, meta]) => (
                <option key={val} value={val}>{meta.emoji} {meta.label}</option>
              ))}
            </select>

            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
              Auto-scroll
            </label>
          </div>

          <div 
            ref={scrollRef}
            className="log-viewer" 
            style={{ 
              background: '#0f172a', 
              borderRadius: '12px', 
              height: '600px', 
              overflowY: 'auto',
              padding: '12px',
              fontFamily: "'Fira Code', 'Courier New', monospace",
              fontSize: '0.85rem',
              color: '#e2e8f0'
            }}
          >
            {filteredLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '100px', opacity: 0.3 }}>
                No logs matching filters
              </div>
            ) : (
              filteredLogs.map(log => {
                const meta = StitchLogger.getLevelMeta(log.level);
                return (
                  <div key={log.id} className="log-entry" style={{ 
                    marginBottom: '8px', 
                    padding: '4px 8px', 
                    borderLeft: `3px solid ${meta.color}`,
                    background: 'rgba(255,255,255,0.03)',
                    borderRadius: '0 4px 4px 0'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.5, fontSize: '0.7rem', marginBottom: '2px' }}>
                      <span>{new Date(log.timestamp).toLocaleTimeString()} • {log.user}</span>
                      <span style={{ color: meta.color, fontWeight: 'bold' }}>{meta.emoji} {meta.label}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <span style={{ color: '#adff2f', fontWeight: 'bold', minWidth: '60px' }}>[{log.tag}]</span>
                      <span style={{ wordBreak: 'break-all' }}>{log.message}</span>
                    </div>
                    {log.detail && (
                      <pre style={{ 
                        marginTop: '6px', 
                        padding: '8px', 
                        background: 'rgba(0,0,0,0.3)', 
                        borderRadius: '4px', 
                        fontSize: '0.75rem',
                        color: '#94a3b8',
                        overflowX: 'auto'
                      }}>
                        {log.detail}
                      </pre>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        <div className="terminal-logs-view">
           <div 
            ref={scrollRef}
            style={{ 
              background: '#0a0a0a', 
              borderRadius: '12px', 
              height: '600px', 
              overflowY: 'auto',
              padding: '24px',
              fontFamily: "'Courier New', monospace",
              fontSize: '0.85rem',
              color: '#adff2f',
              border: '1px solid #333',
              boxShadow: 'inset 0 0 20px rgba(0,0,0,0.5)'
            }}
          >
            {terminalLoading ? (
              <div style={{ textAlign: 'center', padding: '100px', opacity: 0.5 }}>
                <div className="spinner" style={{ margin: '0 auto 12px' }}></div>
                Authenticating & Loading Remote Terminal Cache...
              </div>
            ) : terminalLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '100px', opacity: 0.3 }}>
                No synced terminal logs found. Run the local sync script to push logs to the cloud.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
                {['deploy', 'build', 'error'].map(type => {
                  const logArr = terminalLogs.filter(l => l.type === type);
                  if (logArr.length === 0) return null;
                  const log = logArr[0]; // Get latest of each type
                  return (
                    <div key={type} className="terminal-block">
                      <div style={{ 
                        display: 'flex', 
                        justifyContent: 'space-between', 
                        background: '#222', 
                        padding: '6px 12px', 
                        borderRadius: '6px 6px 0 0',
                        fontSize: '0.7rem',
                        fontWeight: 900,
                        color: type === 'error' ? '#ef4444' : '#adff2f',
                        textTransform: 'uppercase'
                      }}>
                        <span>STITCH-TERM: /var/log/{type}_output</span>
                        <span>{new Date(log.timestamp).toLocaleString()}</span>
                      </div>
                      <pre style={{ 
                        margin: 0, 
                        padding: '16px', 
                        background: 'rgba(0,0,0,0.8)', 
                        borderRadius: '0 0 6px 6px',
                        overflowX: 'auto',
                        whiteSpace: 'pre-wrap',
                        border: '1px solid #222',
                        borderTop: 'none'
                      }}>
                        {log.content}
                      </pre>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
