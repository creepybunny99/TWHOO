import { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { AprilAvatar } from '../components/AprilAvatar';
import { TrashIcon, ExclamationIcon } from '../components/Icons';
import { MessagesPanel } from '../components/MessagesPanel';
import './Clients.css';

function Clients({ user }) {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  
  const [clients, setClients] = useState([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [activeChatClient, setActiveChatClient] = useState(null);
  const [isResearching, setIsResearching] = useState(false);
  const [researchLabel, setResearchLabel] = useState("");
  
  const [showNewModal, setShowNewModal] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', address: '', phone: '', email: '' });

  
  const [allJobs, setAllJobs] = useState([]);
  const [allDrafts, setAllDrafts] = useState([]);
  const justSavedRef = useRef(false);
  const ADDRESS_SYNONYMS = {
    'street': 'st', 'st.': 'st', 'avenue': 'ave', 'ave.': 'ave', 
    'road': 'rd', 'rd.': 'rd', 'drive': 'dr', 'dr.': 'dr', 
    'court': 'ct', 'ct.': 'ct', 'boulevard': 'blvd', 'blvd.': 'blvd', 
    'lane': 'ln', 'ln.': 'ln', 'place': 'pl', 'pl.': 'pl'
  };

  const nTermAddress = (t) => nTerm(t);

  const nTerm = (t) => {
    if (!t) return '';
    let str = t.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
    const parts = str.split(' ');
    // Handle Address Synonyms
    return parts.map(p => ADDRESS_SYNONYMS[p] || p).join(' ');
  };

  useEffect(() => {
    const loadClients = async () => {
      try {
        // 1. Fetch ALL jobs including soft-deleted ones (for history persistence)
        const jobs = await StitchService.getJobs(true);
        const drafts = JSON.parse(localStorage.getItem('job_entry_sessions') || '[]');
        setAllJobs(jobs || []);
        setAllDrafts(Array.isArray(drafts) ? drafts : []);

        const clientMap = new Map();

        const processRecord = (record, source) => {
          if (!record.customerName && !record.name) return;
          
          const name = (record.customerName || record.name || '').trim();
          const addr = (record.address || '').trim();
          const phone = (record.phone || '').replace(/\D/g, ''); 

          // Standardized Key
          const stdAddr = nTermAddress(addr);
          let key = '';
          if (stdAddr && phone) key = `ap-${stdAddr}-${phone}`;
          else if (stdAddr) key = `a-${stdAddr}`;
          else if (phone) key = `p-${phone}`;
          else key = `n-${nTerm(name)}`;

          const existing = clientMap.get(key);
          const currentData = {
              id: record.id || Date.now(),
              name: name,
              address: addr,
              phone: record.phone || '',
              email: record.email || '',
              status: record.status === 'Completed' ? 'Active' : (existing?.status || 'Lead'),
              fromCloud: source === 'cloud',
              updatedAt: record.updatedAt || record.date || new Date(0).toISOString(),
              deleted: !!record.deleted
          };

          if (!existing) {
            clientMap.set(key, currentData);
          } else {
            const useNew = new Date(currentData.updatedAt) > new Date(existing.updatedAt);
            clientMap.set(key, {
              ...existing,
              name: useNew ? currentData.name : existing.name,
              email: record.email || existing.email,
              phone: record.phone || existing.phone,
              address: record.address || existing.address,
              status: record.status === 'Completed' ? 'Active' : existing.status,
              updatedAt: useNew ? currentData.updatedAt : existing.updatedAt,
              deleted: useNew ? currentData.deleted : existing.deleted
            });
          }
        };

        // Process Cloud Jobs (including deleted ones for history)
        (jobs || []).forEach(j => processRecord(j, 'cloud'));
        
        // Process Manual Clients
        const localClients = await StitchService.getManualClients();
        (localClients || []).forEach(c => processRecord(c, 'local'));

        // 3. Pre-calculate progress/stages
        const finalizedClients = Array.from(clientMap.values()).map(client => {
          const cName = nTerm(client.name);
          const cAddrS = nTermAddress(client.address);

          const isMatch = (jName, jAddr) => {
            const nJName = nTerm(jName);
            const nJAddr = nTermAddress(jAddr);
            if (!cName && !cAddrS) return false;
            return (cName && nJName && (cName.includes(nJName) || nJName.includes(cName))) ||
                   (cAddrS && nJAddr && (cAddrS === nJAddr));
          };

          // Filter jobs for this client (including deleted for history)
          const cJobs = (jobs || []).filter(j => isMatch(j.customerName, j.address));
          const cDrafts = (drafts || []).filter(d => isMatch(d.formData?.customerName, d.formData?.address));

          // Calculate Progress Label
          let progress = { label: 'NEW CLIENT', color: '#94a3b8', target: '/job-entry/assessments', job: { id: client.id, customerName: client.name, address: client.address, phone: client.phone, email: client.email || '' } };
          
          // Prefer non-deleted jobs for status, but use deleted ones for "Logged" if nothing else exists
          const activeJobs = cJobs.filter(j => !j.deleted);
          const liveDispatch = activeJobs.find(j => ['Scheduled', 'Dispatched', 'In Progress'].includes(j.status));
          
          if (liveDispatch) {
            progress = { label: 'DISPATCHED', color: '#10b981', target: '/job-entry/draft', job: liveDispatch };
          } else {
            const quoteJob = activeJobs.find(j => j.status === 'Quote' || (j.quoteItems && j.quoteItems.length > 0 && !['Completed', 'Canceled'].includes(j.status)));
            const quoteDraft = cDrafts.find(d => d.formData?.quoteItems && d.formData.quoteItems.length > 0);
            if (quoteJob) progress = { label: 'QUOTE LOGGED', color: '#f59e0b', target: '/job-entry/quotes', job: quoteJob };
            else if (quoteDraft) progress = { label: 'DRAFTING QUOTE', color: '#f59e0b', target: '/job-entry/quotes', job: quoteDraft.formData };
            else {
              const assessmentJob = activeJobs.find(j => j.status === 'Assessment' || (j.assessmentNotes || (j.assessmentPhotos && j.assessmentPhotos.length > 0)) && !['Completed', 'Canceled'].includes(j.status));
              const assessmentDraft = cDrafts.find(d => d.formData?.assessmentNotes || (d.formData?.assessmentPhotos && d.formData.assessmentPhotos.length > 0));
              if (assessmentJob) progress = { label: 'ASSESSED', color: '#6366f1', target: '/job-entry/assessments', job: assessmentJob };
              else if (assessmentDraft) progress = { label: 'ASSESSING', color: '#6366f1', target: '/job-entry/assessments', job: assessmentDraft.formData };
              else {
                const completedJob = activeJobs.find(j => j.status === 'Completed');
                if (completedJob) progress = { label: 'COMPLETED', color: '#10b981', target: '/job-entry/draft', job: completedJob };
                else if (cDrafts.length > 0) progress = { label: 'IN PROGRESS', color: '#8b5cf6', target: '/job-entry/assessments', job: cDrafts[0].formData };
              }
            }
          }

          const stages = {
            assessed: activeJobs.some(j => (j.assessmentNotes && j.assessmentNotes.length > 2) || (j.assessmentPhotos && j.assessmentPhotos.length > 0) || j.status === 'Assessment'),
            quoted: activeJobs.some(j => (j.quoteItems && j.quoteItems.length > 0) || j.status === 'Quote'),
            dispatched: activeJobs.some(j => ['Scheduled', 'Dispatched', 'In Progress'].includes(j.status))
          };

          return { ...client, _progress: progress, _stages: stages };
        });

        setClients(finalizedClients);

      } catch(e) {
        console.error('[Clients] Failed to load clients:', e);
      }
    };

    loadClients();

    // Listen for changes to the active tab from other windows or JobEntry
    const handleActiveTabSync = () => {
      loadClients(); 
    };
    window.addEventListener('storage', handleActiveTabSync);
    window.addEventListener('job_entry_tab_sync', handleActiveTabSync);
    
    // REAL-TIME SYNC: Listen for changes in jobs/dispatch/clients from other admins
    const jobSub = StitchService.subscribeToTable('jobs', (payload) => {
      console.log('[Clients Sync] Real-time job update received:', payload.eventType);
      if (!justSavedRef.current) loadClients();
    });
    const clientSub = StitchService.subscribeToTable('clients', (payload) => {
      console.log('[Clients Sync] Real-time client update received:', payload.eventType);
      if (!justSavedRef.current) loadClients();
    });
    const msgSub = StitchService.subscribeToTable('messages', (payload) => {
      const rec = payload?.new?.recipient || payload?.old?.recipient || '';
      // If it's a job or client sync message, reload
      if (rec.startsWith('system_job_sync') || rec.startsWith('system_clients_sync')) {
        console.log('[Clients Sync] Detected job/client change in messages, reloading...');
        loadClients();
      }
    });

    // Refresh when window regains focus (user navigates back) — but not if we just saved
    const focusHandler = () => { if (!justSavedRef.current) loadClients(); };
    window.addEventListener('focus', focusHandler);
    // Polling fallback: refresh every 5s so other admins see updates quickly — guard against just-saved flicker
    const pollInterval = setInterval(() => { if (!justSavedRef.current) loadClients(); }, 5000);

    return () => {
      window.removeEventListener('focus', focusHandler);
      window.removeEventListener('storage', handleActiveTabSync);
      window.removeEventListener('job_entry_tab_sync', handleActiveTabSync);
      StitchService.unsubscribe(jobSub);
      StitchService.unsubscribe(clientSub);
      StitchService.unsubscribe(msgSub);
      clearInterval(pollInterval);
    };
  }, []);

  const filteredClients = useMemo(() => {
    return clients.filter(client => {
      if (!client || !client.name || client.deleted) return false;
      
      const search = searchTerm.toLowerCase();
      const matchesSearch = 
        client.name.toLowerCase().includes(search) ||
        (client.address && client.address.toLowerCase().includes(search));
      
      if (!matchesSearch) return false;

      const status = (client.status || 'Active').toLowerCase();

      if (filterType === 'newest') {
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        return client.updatedAt && new Date(client.updatedAt) > weekAgo;
      }
      if (filterType === 'review') {
        return !!client.urgent;
      }
      if (filterType === 'failed') {
        return !!client.failed;
      }
      if (filterType !== 'all') {
        return status === filterType;
      }
      return true;
    });
  }, [clients, searchTerm, filterType]);

  const handleDeleteClient = async (client, e) => {
    if (e) e.stopPropagation();
    
    // Check if we are already confirm state
    if (deleteConfirmId === client.id) {
      try {
        // Optimistically remove from UI
        setClients(prev => prev.filter(c => 
          c.id !== client.id && 
          c.name?.toLowerCase() !== client.name?.toLowerCase()
        ));
        
        setDeleteConfirmId(null);
        
        // Mark as just saved to prevent real-time sync from bringing it back immediately 
        // while the cloud operation completes
        justSavedRef.current = true;
        setTimeout(() => { justSavedRef.current = false; }, 4000);

        // Actual deletion
        await StitchService.deleteClient(client);
        
      } catch (err) {
        console.error("Deletion failed", err);
        // On failure, reload clients to restore UI
        // loadClients(); // I'd need to expose loadClients or trigger a refresh via state
      }
    } else {
      setDeleteConfirmId(client.id);
      setTimeout(() => {
        setDeleteConfirmId(prev => (prev === client.id ? null : prev));
      }, 3000);
    }
  };

  return (
    <div className="clients-page-container fade-in">
      <header className="pg-header">
        <div className="pg-header-left">
          <h1 className="pg-title">Clients</h1>
          <p className="pg-sub">{clients.length} client records • SYSTEM V3 SYNC ONLINE</p>
        </div>
        <div className="pg-header-right">
          <button className="btn btn-primary" onClick={() => setShowNewModal(true)}>
            + New Client
          </button>
        </div>
      </header>

      {showNewModal && createPortal(
        <div className="photo-modal-backdrop" onClick={() => setShowNewModal(false)} style={{ zIndex: 9999 }}>
          <div className="photo-modal-content glass-card animate-enter" style={{ maxWidth: '400px', width: '90%', padding: '32px' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ marginBottom: '24px', fontWeight: 800 }}>👤 Create New Client</h3>
            <div className="form-group">
              <label className="form-label">Client Name</label>
              <input type="text" className="form-input" value={newClient.name} onChange={e => setNewClient({ ...newClient, name: e.target.value })} placeholder="First & Last Name" autoFocus />
            </div>
            <div className="form-group">
              <label className="form-label">Service Address</label>
              <input type="text" className="form-input" value={newClient.address} onChange={e => setNewClient({ ...newClient, address: e.target.value })} placeholder="123 Example St" />
            </div>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input type="tel" className="form-input" value={newClient.phone} onChange={e => setNewClient({ ...newClient, phone: e.target.value })} placeholder="(000) 000-0000" />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input type="email" className="form-input" value={newClient.email} onChange={e => setNewClient({ ...newClient, email: e.target.value })} placeholder="email@example.com" />
            </div>
            <div style={{ display: 'flex', gap: '12px', marginTop: '32px' }}>
              <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setShowNewModal(false)}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 1, background: '#bef264', color: 'black', fontWeight: 950 }} onClick={async () => {
                if (!newClient.name) return;
                const defaultProgress = { label: 'NEW CLIENT', color: '#94a3b8', target: '/job-entry/assessments', job: { id: `client-${Date.now()}`, customerName: newClient.name, address: newClient.address, phone: newClient.phone, email: newClient.email || '' } };
                const defaultStages = { assessed: false, quoted: false, dispatched: false };
                const now = new Date().toISOString();
                const c = { id: `client-${Date.now()}`, ...newClient, status: 'Lead', createdAt: now, updatedAt: now, fromCloud: false, _progress: defaultProgress, _stages: defaultStages };
                
                // Optimistically add immediately
                setClients(prev => [c, ...prev]);
                justSavedRef.current = true;
                setTimeout(() => { justSavedRef.current = false; }, 4000);
                
                setShowNewModal(false);
                setNewClient({ name: '', address: '', phone: '', email: '' });

                try {
                  await StitchService.saveManualClient(c);
                } catch(e) { 
                  console.error("Could not save new client", e); 
                }
              }}>
                Create Client
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}


      <div className="clients-layout">
        <main className="clients-main" style={{ gridColumn: '1 / -1' }}>
          <div className="search-box-premium glass-card" style={{ position: 'relative', display: 'flex', gap: '20px', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
              <span style={{ fontSize: '1.2rem' }}>🔍</span>
              <input 
                type="text" 
                placeholder="Search global network for name, location, or credentials..." 
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  if (e.target.value.length > 2) {
                    setIsResearching(true);
                    setResearchLabel(`LOCATING IDENTITY: "${e.target.value.toUpperCase()}" IN GLOBAL DATABASE...`);
                    setTimeout(() => setIsResearching(false), 1000);
                  }
                }}
              />
            </div>

            <div className="filter-dropdown-container" style={{ borderLeft: '1px solid rgba(0,0,0,0.08)', paddingLeft: '20px', minWidth: '160px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '0.62rem', fontWeight: 900, opacity: 0.4, letterSpacing: '0.05em', color: 'var(--text-primary)' }}>FILTER</span>
              <select 
                className="filter-select-premium"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  outline: 'none',
                  width: '100%',
                  display: 'block',
                  padding: 0,
                  margin: 0
                }}
              >
                <option value="all">All Clients</option>
                <option value="newest">Newest</option>
                <option value="review">Needs Review</option>
                <option value="failed">Failed Jobs</option>
                <option value="active">Active Only</option>
              </select>
            </div>

            {isResearching && (
              <div className="ai-search-overlay fade-in" style={{ position: 'absolute', top: '100%', left: 0, right: 0, padding: '6px 16px', background: '#0f172a', color: '#adff2f', fontSize: '0.65rem', fontWeight: 900, borderRadius: '0 0 12px 12px', zIndex: 50, border: '1px solid rgba(173, 255, 47, 0.2)', borderTop: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div className="inv-spinner" style={{ width: '10px', height: '10px', borderWidth: '1px' }} />
                <span>{researchLabel}</span>
              </div>
            )}
          </div>

          <div className="client-grid-premium">
            {filteredClients.length > 0 ? filteredClients.map(client => (
              <div 
                key={client.id} 
                className="client-card-premium glass-card hover-lift" 
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  const progress = client._progress;
                  navigate(progress.target, { state: { job: progress.job } });
                }}
              >
                <div className="client-header">
                  <div className="client-avatar-bot">
                    {client.name.charAt(0)}
                  </div>
                  <div className="client-header-right" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {localStorage.getItem('job_entry_active_tab')?.includes(client.id) && (
                      <div className="active-mission-tag" style={{ background: '#adff2f', color: 'black', fontWeight: 900, fontSize: '0.6rem', padding: '4px 8px', borderRadius: '6px', border: '1px solid black', display: 'flex', alignItems: 'center', gap: '4px' }}>
                         <span className="pulse-dot"></span> ACTIVE MISSION
                      </div>
                    )}
                    <div className="status-tag" style={{ background: client._progress.color, color: 'white', fontWeight: 800, padding: '4px 8px', borderRadius: '8px' }}>
                      {client._progress.label}
                    </div>
                      <button 
                        className="client-delete-btn" 
                        onClick={(e) => handleDeleteClient(client, e)}
                        style={{ 
                          background: deleteConfirmId === client.id ? '#bef264' : 'rgba(239, 68, 68, 0.1)', 
                          color: deleteConfirmId === client.id ? 'black' : '#ef4444', 
                          border: 'none',
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: '0.2s',
                          fontSize: deleteConfirmId === client.id ? '1.2rem' : '1rem',
                          fontWeight: 900,
                          zIndex: 10
                        }}
                      >
                        {deleteConfirmId === client.id ? <ExclamationIcon size={14} /> : <TrashIcon size={14} />}
                      </button>
                  </div>
                </div>
                <div className="client-body">
                  <h3>{client.name}</h3>
                  <p className="loc">📍 {client.address}</p>
                  <p className="ph">📞 {client.phone}</p>
                </div>
                {client.urgent && <div className="urgent-badge">⚠️ NEEDS REVIEW</div>}
                {client.failed && <div className="failed-badge">❌ FAILED JOB</div>}
                
                <div style={{ display: 'flex', gap: '8px', borderTop: '1px solid rgba(0,0,0,0.05)', paddingTop: '12px', marginTop: '12px' }}>
                  <a href={`tel:${client.phone}`} className="btn btn-secondary" style={{ flex: 1, padding: '8px', fontSize: '1.2rem', display: 'flex', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }} onClick={e => e.stopPropagation()} title="Call Client">📞</a>
                  <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${client.email}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ flex: 1, padding: '8px', fontSize: '1.2rem', display: 'flex', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }} onClick={e => e.stopPropagation()} title="Email via Gmail">✉️</a>
                  <button className="btn btn-primary" style={{ flex: 3, padding: '8px', fontSize: '0.85rem', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'linear-gradient(135deg, #1e293b, #0f172a)', color: '#adff2f', fontWeight: '900', border: '1px solid #adff2f' }} onClick={(e) => { e.stopPropagation(); setActiveChatClient(client); }}>💬 MESSAGES</button>
                </div>
                
                <div style={{ display: 'flex', gap: '8px', paddingTop: '8px', marginTop: '8px' }}>
                  {(() => {
                    const stages = client._stages;
                    const progress = client._progress;

                    const stageBtn = (label, done, color, icon, path) => (
                      <button
                        onClick={(e) => { e.stopPropagation(); navigate(path, { state: { job: progress.job } }); }}
                        style={{
                          flex: 1, padding: '7px 4px', fontSize: '0.72rem', fontWeight: 800,
                          borderRadius: '10px', border: 'none', cursor: 'pointer',
                          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                          transition: 'all 0.2s',
                          background: done ? `${color}18` : 'rgba(255,255,255,0.03)',
                          color: done ? color : '#94a3b8',
                          boxShadow: done ? `0 0 0 1.5px ${color}55, 0 2px 8px ${color}22` : '0 0 0 1px rgba(255,255,255,0.1)',
                          zIndex: 10
                        }}
                      >
                        <span style={{ fontSize: '0.9rem' }}>{done ? icon : '○'}</span>
                        <span>{label}</span>
                      </button>
                    );

                    return (
                      <>
                        {stageBtn('Assessment', stages.assessed, '#6366f1', '🔬', '/job-entry/assessments')}
                        {stageBtn('Quote', stages.quoted, '#f59e0b', '💰', '/job-entry/quotes')}
                        {stageBtn('Dispatch', stages.dispatched, '#10b981', '🚀', '/job-entry/draft')}
                      </>
                    );
                  })()}
                </div>
              </div>
            )) : (
              <div className="no-results glass-card">
                <p>No connections found matching those parameters.</p>
              </div>
            )}
          </div>
        </main>
      </div>

      {activeChatClient && createPortal(
        <div className="photo-modal-backdrop messages-modal-backdrop" style={{ zIndex: 100001 }} onClick={() => setActiveChatClient(null)}>
          <div className="photo-modal-content messages-modal-override" onClick={e => e.stopPropagation()}>
             <div className="messages-modal-header">
               <h2 style={{ margin: 0, color: 'white', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                 <span>💬</span> Client Comms: {activeChatClient.name}
               </h2>
               <button onClick={() => setActiveChatClient(null)} className="messages-modal-close">×</button>
             </div>
             <div className="messages-modal-body">
                <MessagesPanel user={user} preSelectContact={{ name: activeChatClient.name, isChannel: true, id: 'client_' + activeChatClient.name.replace(/\s+/g, '').toLowerCase(), phone: activeChatClient.phone || '' }} clientMode={true} />
             </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default Clients;

