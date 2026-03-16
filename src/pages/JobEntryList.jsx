import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { TrashIcon, ExclamationIcon, ChevronLeftIcon } from '../components/Icons';

function JobEntryList({ user, type }) { // type: 'assessments' | 'quotes'
  const navigate = useNavigate();
  const location = useLocation();
  const [drafts, setDrafts] = useState([]);
  const [submitted, setSubmitted] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'draft' | 'submitted'
  const [search, setSearch] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);


  useEffect(() => {
    const loadData = async (isInitial = false) => {
      if (isInitial) setLoading(true);
      const savedDrafts = JSON.parse(localStorage.getItem('job_entry_sessions') || '[]');
      const savedJobs = await StitchService.getJobs();

      if (type === 'assessments') {
        // Show drafts that actually have some content entered, ignore completely blank fallbacks
        // ONLY show drafts that aren't already submitted (no numeric DB id or UUID)
        const isRealJob = (jobId) => jobId && typeof jobId !== 'object' && !String(jobId).startsWith('client-') && !String(jobId).startsWith('session-');
        
        setDrafts(savedDrafts.filter(s => 
          !isRealJob(s.formData?.id) &&
          !s.formData?.assessmentConfirmed &&
          (s.formData?.customerName || s.formData?.address || s.formData?.assessmentNotes || s.formData?.jobType || s.formData?.email)
        ));
        setSubmitted(savedJobs.filter(j =>
          (j.assessmentNotes && j.assessmentNotes.length > 5) ||
          (j.assessmentPhotos && j.assessmentPhotos.length > 0) ||
          j.status === 'Assessment' ||
          j.assessmentConfirmed === true
        ));
      } else {
        // Quotes: show drafts that have quote items + all submitted
        const isRealJob = (jobId) => jobId && typeof jobId !== 'object' && !String(jobId).startsWith('client-') && !String(jobId).startsWith('session-');
        setDrafts(savedDrafts.filter(s =>
          !isRealJob(s.formData?.id) &&
          !s.formData?.quoteSent &&
          s.formData.quoteItems && s.formData.quoteItems.length > 0
        ));
        setSubmitted(savedJobs.filter(j =>
          (j.quoteItems && j.quoteItems.length > 0) && (j.status === 'Quote' || j.quoteApproved === true)
        ));
      }
      setLoading(false);
    };
    loadData(true);

    // Real-time subscription (requires Supabase Realtime enabled)
    const sub = StitchService.subscribeToTable('jobs', (payload) => {
      console.log('[JobEntryList Sync] Refreshing...', payload.eventType);
      loadData();
    });
    // Polling fallback: refresh every 20s regardless of WebSocket status
    const pollInterval = setInterval(loadData, 20000);

    return () => {
      StitchService.unsubscribe(sub);
      clearInterval(pollInterval);
    };
  }, [type]);

  const title = type === 'assessments' ? 'Site Assessments' : 'Customer Quotes';
  const icon = type === 'assessments' ? '🔬' : '💰';
  const section = type === 'assessments' ? 'assessments' : 'quotes';
  const newLabel = type === 'assessments' ? '+ New Assessment' : '+ New Quote';
  const contextPath = `/job-entry/${section}/new`;

  // UI Theme Logic
  const theme = useMemo(() => {
    return type === 'assessments' 
      ? {
          bgClass: 'assessments-theme',
          headerGradient: 'linear-gradient(135deg, rgba(99,102,241,0.1), rgba(139,92,246,0.1))',
          iconBg: 'rgba(99,102,241,0.15)',
          iconColor: '#6366f1',
          draftColor: '#3b82f6',
          draftBg: 'rgba(59,130,246,0.1)',
          submittedColor: '#8b5cf6',
          submittedBg: 'rgba(139,92,246,0.1)',
          btnBg: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
          textColor: '#2e1065',
        }
      : {
          bgClass: 'quotes-theme',
          headerGradient: 'linear-gradient(135deg, rgba(245,158,11,0.1), rgba(217,119,6,0.1))',
          iconBg: 'rgba(245,158,11,0.15)',
          iconColor: '#f59e0b',
          draftColor: '#f59e0b',
          draftBg: 'rgba(245,158,11,0.1)',
          submittedColor: '#10b981',
          submittedBg: 'rgba(16,185,129,0.1)',
          btnBg: 'linear-gradient(135deg, #f59e0b, #d97706)',
          textColor: '#78350f',
        };
  }, [type]);

  // When creating new — navigate to targeted sub-route
  const handleNew = () => {
    // If we arrived from a specific client page, forward that client's data to the new form
    navigate(contextPath, { state: { section, job: location.state?.job } });
  };



  const renderCard = (item, isDraft) => {
    const data = isDraft ? item.formData : item;
    const rawDate = data.date || data.updatedAt || data.createdAt;
    const date = rawDate ? new Date(rawDate).toLocaleDateString() : '—';
    const value = (data.quoteItems || []).reduce((sum, i) => sum + (i.qty * i.unitRate), 0);
    const hasPhotos = data.assessmentPhotos?.length > 0;
    const hasNotes = data.assessmentNotes?.length > 5;

    return (
      <div
        key={isDraft ? item.id : item.id}
        className="glass-card hover-lift animate-enter"
        style={{
          padding: '20px',
          cursor: 'pointer',
          borderLeft: isDraft ? `4px solid ${theme.draftColor}` : `4px solid ${theme.submittedColor}`,
          background: 'rgba(255,255,255,0.02)',
          boxShadow: `0 4px 20px ${isDraft ? theme.draftBg : theme.submittedBg}`
        }}
        onClick={() => navigate(contextPath, { state: { job: data, section } })}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
              {data.customerName || 'Unnamed Client'}
            </div>
            <div style={{ fontSize: '0.78rem', opacity: 0.45, marginTop: '2px' }}>{date}</div>
          </div>
          <span style={{
            fontSize: '0.68rem', fontWeight: 900, padding: '4px 10px', borderRadius: '6px',
            background: isDraft ? theme.draftBg : theme.submittedBg,
            color: isDraft ? theme.draftColor : theme.submittedColor
          }}>
            {isDraft ? 'IN PROGRESS' : 'SUBMITTED'}
          </span>
        </div>

        <div style={{ fontSize: '0.88rem', marginBottom: '16px', display: 'grid', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.75 }}>
            <span>📍</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {data.address || 'No Address Listed'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.75 }}>
            <span>🛠️</span>
            <span>{data.jobType || 'Standard Service'}</span>
          </div>
        </div>

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.06)'
        }}>
          <div style={{ display: 'flex', gap: '10px', fontSize: '0.82rem', opacity: 0.7 }}>
            {hasPhotos && <span>📸 {data.assessmentPhotos.length} photo{data.assessmentPhotos.length > 1 ? 's' : ''}</span>}
            {hasNotes && <span>📝 Notes</span>}
            {!hasPhotos && !hasNotes && <span>⏳ Pending Data</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ fontWeight: 900, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
              {type === 'quotes' ? `$${value.toFixed(2)}` : null}
            </div>
            
              <button 
                className="btn" 
                style={{ 
                  padding: '6px', 
                  background: deleteConfirmId === (isDraft ? item.id : item.id) ? '#ef4444' : 'rgba(239,68,68,0.1)', 
                  color: deleteConfirmId === (isDraft ? item.id : item.id) ? 'white' : '#ef4444', 
                  border: '1px solid rgba(239,68,68,0.2)', 
                  height: '32px', 
                  width: '32px', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: deleteConfirmId === (isDraft ? item.id : item.id) ? '1.2rem' : '1rem',
                  transition: '0.2s'
                }}
                onClick={async (e) => {
                  e.stopPropagation();
                  const itemId = isDraft ? item.id : item.id;

                  if (deleteConfirmId === itemId) {
                    // Extract the underlying job ID
                    const realJobId = isDraft ? item.formData?.id : item.id;
                    
                    // 1. Wipe from Cloud / Jobs Database (if it has a real ID)
                    if (realJobId) {
                      await StitchService.deleteJob(realJobId);
                      setSubmitted(prev => prev.filter(d => d.id !== realJobId));
                    }
                    
                    // 2. Wipe from Local Sessions (wipe by session ID or matching formData.id)
                    const saved = localStorage.getItem('job_entry_sessions');
                    if (saved) {
                      const sessionIdToRemove = isDraft ? item.id : null;
                      const list = JSON.parse(saved).filter(s => 
                        s.id !== sessionIdToRemove && s.formData?.id !== realJobId
                      );
                      localStorage.setItem('job_entry_sessions', JSON.stringify(list));
                      setDrafts(prev => prev.filter(d => 
                        d.id !== sessionIdToRemove && d.formData?.id !== realJobId
                      ));
                    }
                    setDeleteConfirmId(null);
                  } else {
                    setDeleteConfirmId(itemId);
                    setTimeout(() => setDeleteConfirmId(null), 3000);
                  }
                }}
                title="Delete item"
              >
                {deleteConfirmId === (isDraft ? item.id : item.id) ? '!' : <TrashIcon size={16} />}
              </button>

          </div>
        </div>
      </div>

    );
  };

  const filteredItems = useMemo(() => {
    const all = [
      ...drafts.map(d => ({ ...d, _isDraft: true })),
      ...submitted.map(s => ({ ...s, _isDraft: false }))
    ];

    const seen = new Set();
    const result = [];

    // Prioritize submitted cloud records over local drafts
    // Group by ID first, then by Customer Name + Address
    const sorted = all.sort((a, b) => {
      if (a._isDraft !== b._isDraft) return a._isDraft ? 1 : -1;
      const da = (a.formData || a).updatedAt || (a.formData || a).date || '';
      const db = (b.formData || b).updatedAt || (b.formData || b).date || '';
      return new Date(db) - new Date(da);
    });

    for (const item of sorted) {
      const data = item._isDraft ? item.formData : item;
      const id = data.id || item.id;
      const clientKey = `${(data.customerName || '').toLowerCase()}|${(data.address || '').toLowerCase()}`;
      
      // If we have a search term, filter now
      if (search.trim()) {
        const name = (data.customerName || '').toLowerCase();
        if (!name.includes(search.toLowerCase())) continue;
      }

      // If we have a status filter, respect it
      if (filter === 'draft' && !item._isDraft) continue;
      if (filter === 'submitted' && item._isDraft) continue;

      // DEDUPLICATION LOGIC
      // 1. If we've seen this ID, skip
      if (id && seen.has(id)) continue;
      // 2. If we've seen this Client+Address combo in a Submitted state, skip this draft
      if (clientKey && seen.has(clientKey)) continue;

      result.push(item);
      if (id) seen.add(id);
      if (clientKey.length > 5) seen.add(clientKey);
    }

    return result;
  }, [drafts, submitted, search, filter]);

  return (
    <div className={`pg-page-container fade-in ${theme.bgClass}`} style={{ minHeight: '100vh', paddingBottom: '100px' }}>

      {/* ── Updated Header (Match Clients UI) ── */}
      <header className="pg-header">
        <div className="pg-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <button className="pg-back" onClick={() => navigate('/dashboard')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8' }}>
              <ChevronLeftIcon size={14} color="#94a3b8" /> DASHBOARD
            </button>
            <span style={{ opacity: 0.2 }}>|</span>
            <span style={{ fontSize: '0.65rem', fontWeight: 900, color: '#94a3b8' }}>{type.toUpperCase()}</span>
          </div>
          <h1 className="pg-title" style={{ marginTop: 0 }}>{title}</h1>
          <p className="pg-sub">
            {type === 'assessments' ? 'Manage field diagnostics and site evidence.' : 'Build and manage active pricing estimates.'}
          </p>
        </div>
        <div className="pg-header-right">
          <button className="btn btn-primary" onClick={handleNew}>
            {newLabel}
          </button>
        </div>
      </header>

      {/* ── Search + Filter bar ── */}
      <div style={{ marginBottom: '32px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
          {/* Search bar centered */}
          <div className="search-box-premium" style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            borderRadius: '12px', padding: '14px 24px',
            width: '100%',
            maxWidth: '700px', 
            boxShadow: '0 4px 15px rgba(0,0,0,0.06)',
            background: '#fff', border: '1px solid rgba(0,0,0,0.08)'
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: '20px', opacity: 0.5 }}>search</span>
            <input
              type="text"
              placeholder="Search by client name or address..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                border: 'none', background: 'transparent', outline: 'none',
                fontSize: '1rem', color: 'var(--text-primary)', width: '100%',
                fontWeight: 500
              }}
            />
            {search && (
              <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', opacity: 0.5, fontSize: '1rem', padding: 0 }}>✕</button>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%', maxWidth: '700px', position: 'relative' }}>
            {/* Filter pills centered */}
            <div style={{ display: 'flex', gap: '8px', padding: '4px', background: '#f1f5f9', borderRadius: '12px', margin: '0 auto' }}>
              {[
                { id: 'all', label: 'ALL RECORDS' },
                { id: 'draft', label: 'IN PROGRESS' },
                { id: 'submitted', label: 'SUBMITTED' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  style={{
                    padding: '10px 24px', fontSize: '0.75rem', fontWeight: 900,
                    borderRadius: '8px', cursor: 'pointer', border: 'none',
                    background: filter === f.id ? '#ffffff' : 'transparent',
                    color: filter === f.id ? '#1a1a1a' : '#64748b',
                    boxShadow: filter === f.id ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.2s',
                    letterSpacing: '0.05em'
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div style={{ position: 'absolute', right: 0, fontSize: '0.75rem', opacity: 0.4, fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
              {filteredItems.length} FOUND
            </div>
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '80px' }}>
          <div className="spinner" style={{ margin: '0 auto 20px auto' }}></div>
          <div style={{ fontWeight: 700, opacity: 0.4 }}>Loading records...</div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="glass-card" style={{ padding: '70px', textAlign: 'center', background: 'rgba(255,255,255,0.02)' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '16px' }}>📁</div>
          <h3 style={{ fontWeight: 800, marginBottom: '10px' }}>
            {search ? `No results for "${search}"` : 'No records yet'}
          </h3>
          <p style={{ opacity: 0.5, maxWidth: '360px', margin: '0 auto' }}>
            {search
              ? 'Try a different name or clear the search.'
              : `Click "${newLabel}" above to get started.`}
          </p>
          {!search && (
            <button className="btn btn-primary" style={{ marginTop: '28px' }} onClick={handleNew}>
              {newLabel}
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
          {filteredItems.map(item => renderCard(item, item._isDraft))}
        </div>
      )}
    </div>
  );
}

export default JobEntryList;
