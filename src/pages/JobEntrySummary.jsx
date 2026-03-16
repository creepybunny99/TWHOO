import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { AprilAvatar } from '../components/AprilAvatar';
import { WarehouseIcon, ZapIcon } from '../components/Icons';

function JobEntrySummary({ user }) {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  
  useEffect(() => {
    const saved = localStorage.getItem('job_entry_sessions');
    if (saved) {
      setSessions(JSON.parse(saved));
    }
  }, []);

  const totalValue = sessions.reduce((acc, session) => {
    if (!session || !session.formData) return acc;
    const mats = session.formData.materials || {};
    const materialsCost = Object.entries(mats).reduce((sum, [k, v]) => {
      return sum + (parseFloat(v||0) * 15);
    }, 0);
    const quoteTotal = (session.formData.quoteItems || []).reduce((sum, i) => sum + (parseFloat(i.qty||0) * (parseFloat(i.unitRate||0))), 0);
    return acc + materialsCost + quoteTotal;
  }, 0);

  return (
    <div className="dashboard-content animate-enter">
      <header className="page-header" style={{ marginBottom: '32px' }}>
        <div>
          <h2 style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '8px', color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
            Job Entry Control Center
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
            Overview of all active dispatches, assessments, and quotes in draft.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="btn btn-primary" onClick={() => navigate('/job-entry/draft')}>
            + New Dispatch
          </button>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '24px', marginBottom: '32px' }}>
        <div className="glass-card stat-card">
          <div className="stat-title">Active Drafts</div>
          <div className="stat-value">{sessions.length}</div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-title">Assessments Pending</div>
          <div className="stat-value">{sessions.filter(s => s.formData.assessmentNotes?.length > 10).length}</div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-title">Drafted Value</div>
          <div className="stat-value" style={{ color: 'var(--primary-color)' }}>${totalValue.toFixed(2)}</div>
        </div>
      </div>

      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 24px 0', fontWeight: 800 }}>Active Dispatch Sessions</h3>
        {sessions.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', opacity: 0.5 }}>
            <WarehouseIcon size={48} />
            <p style={{ marginTop: '16px', fontWeight: 700 }}>No active draft sessions. Create a new dispatch to begin.</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
            {sessions.map(session => {
              if (!session || !session.formData) return null;
              const items = session.formData.quoteItems || [];
              const quoteTotal = items.reduce((sum, i) => sum + (parseFloat(i.qty||0) * parseFloat(i.unitRate||0)), 0);
              const isEmergency = session.formData.timeFrame === 'EMERGENCY';
              return (
                <div 
                  key={session.id} 
                  className="glass-card hover-lift" 
                  style={{ padding: '16px', cursor: 'pointer', borderLeft: isEmergency ? '4px solid #ef4444' : '4px solid var(--primary-color)' }}
                  onClick={() => navigate('/job-entry/draft', { state: { job: session.formData } })}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>{session.formData.customerName || 'Unnamed Client'}</div>
                    {isEmergency && <span style={{ background: '#fee2e2', color: '#ef4444', padding: '4px 8px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 800 }}>EMERGENCY</span>}
                  </div>
                  
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '16px', display: 'grid', gap: '6px' }}>
                    <span>📍 {session.formData.address || 'No Address'}</span>
                    <span>🛠️ {session.formData.jobType || 'Uncategorized'}</span>
                  </div>
                  
                  <div style={{ display: 'flex', gap: '8px', borderTop: '1px solid rgba(0,0,0,0.05)', paddingTop: '12px' }}>
                    <button className="btn btn-secondary" style={{ flex: 1, padding: '6px', fontSize: '0.75rem' }} onClick={(e) => { e.stopPropagation(); navigate('/job-entry/draft', { state: { incomingId: session.id } }); }}>
                      Open
                    </button>
                    <button className="btn btn-secondary" style={{ flex: 1, padding: '6px', fontSize: '0.75rem' }} onClick={(e) => { e.stopPropagation(); navigate('/job-entry/assessments', { state: { incomingId: session.id } }); }}>
                      Assessments
                    </button>
                    <button className="btn btn-secondary" style={{ flex: 1, padding: '6px', fontSize: '0.75rem' }} onClick={(e) => { e.stopPropagation(); navigate('/job-entry/quotes', { state: { incomingId: session.id } }); }}>
                      Quotes (${quoteTotal.toFixed(2)})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default JobEntrySummary;
