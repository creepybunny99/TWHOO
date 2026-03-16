import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { DebugTab } from '../components/DebugTab';
import './AdminPanel.css';

function AdminPanel({ user }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('security');
  const [integrationView, setIntegrationView] = useState('integrations');
  const [fleetMembers, setFleetMembers] = useState([]);
  const [complianceUpdates, setComplianceUpdates] = useState([]);
  const [loadingCode, setLoadingCode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    const loadMembers = async () => {
      try {
        const members = await StitchService.getFleetMembers();
        setFleetMembers(members || []);
      } catch (err) {
        console.error("Failed to load fleet members:", err);
      }
    };
    
    const loadLiveCode = async () => {
      setLoadingCode(true);
      try {
        const updates = await StitchService.fetchLiveCodeUpdates();
        setComplianceUpdates(updates || []);
      } catch (err) {
        console.error("Failed to fetch live code updates:", err);
      }
      setLoadingCode(false);
    };

    loadMembers();
    loadLiveCode();
  }, []);

  const menuItems = [
    { id: 'security', label: '🛡️ Security & Access' },
    { id: 'compliance', label: '📜 Code & Compliance' },
    { id: 'integrations', label: '🔗 Connected Services' },
    { id: 'debug', label: '🪲 Activity & Debug' }
  ];

  return (
    <div className="admin-container fade-in">
      <div style={{ height: '40px' }}></div>
      <header className="pg-header">
        <div className="pg-header-left">
          <h1 className="pg-title">System Administration</h1>
          <p className="pg-sub">Core oversight & security protocols</p>
        </div>
        <div className="pg-header-right">
          <button className="btn btn-secondary" onClick={() => navigate('/dashboard')}>Back to Dashboard</button>
        </div>
      </header>

      <div className="admin-layout">
        <aside className="admin-sidebar" style={{ minWidth: 240 }}>
          <div className="admin-sidebar-header" style={{ padding: '12px', fontSize: '0.7rem', fontWeight: 900, opacity: 0.5, letterSpacing: '0.1em' }}>
            CONTROL MODULES
          </div>
          {menuItems.map(item => (
            <button 
              key={item.id}
              className={`admin-nav-item ${activeTab === item.id ? 'active' : ''}`} 
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
            </button>
          ))}
          <div style={{ marginTop: 'auto', padding: '20px' }}>
             <div className="system-status-pill" style={{ background: '#adff2f1a', color: '#adff2f', padding: '8px 12px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, border: '1px solid #adff2f33' }}>
                <span className="pulse-dot" style={{ display: 'inline-block', marginRight: '8px', width: '8px', height: '8px', background: '#adff2f', borderRadius: '50%' }}></span>
                SECURITY ACTIVE
             </div>
          </div>
        </aside>

        <main className="admin-content">
          {activeTab === 'compliance' && (
            <div className="admin-section fade-in">
              <div className="section-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <h2>Regulatory Updates</h2>
                  <span className="status-badge" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#10b981', animation: 'pulse 2s infinite' }}></span>
                    Live Web Scan
                  </span>
                </div>
                <button 
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    localStorage.removeItem('stitch_compliance_cache');
                    setLoadingCode(true);
                    const updates = await StitchService.fetchLiveCodeUpdates();
                    setComplianceUpdates(updates || []);
                    setLoadingCode(false);
                  }}
                  disabled={loadingCode}
                >
                  {loadingCode ? 'Scanning Web...' : 'Force Live Check'}
                </button>
              </div>
              
              <div className="compliance-feed" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {loadingCode && complianceUpdates.length === 0 ? (
                   <div style={{ textAlign: 'center', padding: '40px', opacity: 0.5, fontSize: '0.9rem' }}>
                     <div className="spinner" style={{ margin: '0 auto 12px' }}></div>
                     Querying Live Florida Public Records...
                   </div>
                ) : (
                  complianceUpdates.map(update => (
                    <div key={update.id} className="glass-card" style={{ padding: '20px', borderLeft: update.severity === 'high' ? '4px solid #ef4444' : '4px solid #fbbf24' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <h3 style={{ margin: 0 }}>{update.title}</h3>
                        <span style={{ fontSize: '0.8rem', opacity: 0.6 }}>{update.date}</span>
                      </div>
                      <p style={{ margin: '0 0 16px 0', fontSize: '0.95rem' }}>{update.content}</p>
                      <div style={{ display: 'flex', gap: '12px' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => alert('Update Acknowledged')}>Acknowledge</button>
                        <button className="btn btn-primary btn-sm" onClick={async () => {
                          await StitchService.sendMessage('Admin', `🚨 BROADCAST: ${update.title}. ${update.content}`, 'field', 'ai');
                          alert('Broadcast sent to all field units.');
                        }}>Broadcast to Fleet</button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="admin-section fade-in">
              <div className="section-header">
                <h2>Security Protocols</h2>
                <div style={{ fontSize: '0.7rem', fontWeight: 900, background: '#fee2e2', color: '#ef4444', padding: '4px 8px', borderRadius: '4px' }}>🛡️ ENCRYPTED ACCESS</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px' }}>
                {/* Admin Whitelist */}
                <div className="pg-card">
                  <h3 style={{ fontSize: '1rem', marginBottom: '16px' }}>Admin Gmail Whitelist</h3>
                  <p style={{ fontSize: '0.8rem', opacity: 0.6, marginBottom: '20px' }}>Only these Gmail addresses can claim the "Admin" role during cloud authentication.</p>
                  
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
                    <input 
                      id="admin-email-input"
                      type="email" 
                      placeholder="Enter gmail address..." 
                      className="form-control"
                      style={{ flex: 1 }}
                    />
                    <button 
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const input = document.getElementById('admin-email-input');
                        if (input.value) {
                          StitchService.addAdminEmail(input.value);
                          input.value = '';
                          const currTab = activeTab;
                          setActiveTab('compliance');
                          setTimeout(() => setActiveTab(currTab), 10);
                        }
                      }}
                    >
                      ADD
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {StitchService.getAdminEmails().map(email => (
                      <div key={email} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '8px 12px', borderRadius: '8px' }}>
                        <span style={{ fontSize: '0.85rem' }}>{email}</span>
                        <button 
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1.2rem' }}
                          onClick={() => {
                            StitchService.removeAdminEmail(email);
                            const currTab = activeTab;
                            setActiveTab('compliance');
                            setTimeout(() => setActiveTab(currTab), 10);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Banned Users */}
                <div className="pg-card">
                  <h3 style={{ fontSize: '1rem', marginBottom: '16px' }}>Deactivated Accounts</h3>
                  <p style={{ fontSize: '0.8rem', opacity: 0.6, marginBottom: '20px' }}>Blocked users cannot access any part of the terminal.</p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {StitchService.getBannedUsers().length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '20px', opacity: 0.4, fontSize: '0.8rem' }}>No users currently banned.</div>
                    ) : (
                      StitchService.getBannedUsers().map(id => (
                        <div key={id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fef2f2', padding: '8px 12px', borderRadius: '8px', border: '1px solid #fee2e2' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#991b1b' }}>{id}</span>
                          <button 
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '4px 8px', fontSize: '0.7rem' }}
                            onClick={async () => {
                              await StitchService.unbanUser(id);
                              const currTab = activeTab;
                              setActiveTab('compliance');
                              setTimeout(() => setActiveTab(currTab), 10);
                            }}
                          >
                            RESTORE
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Full User Audit List */}
              <div className="pg-card" style={{ marginTop: '32px' }}>
                <h3 style={{ fontSize: '1rem', marginBottom: '16px' }}>Global Access Audit</h3>
                <table className="inv-table">
                  <thead>
                    <tr className="pg-table-header">
                      <th>Identity</th>
                      <th>Email</th>
                      <th>Last Seen</th>
                      <th style={{ textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetMembers.map(m => (
                      <tr key={m.name}>
                        <td data-label="Identity"><strong style={{ fontWeight: 800 }}>{m.name}</strong></td>
                        <td data-label="Email" style={{ opacity: 0.6 }}>{m.email || 'Internal Account'}</td>
                        <td data-label="Last Seen" style={{ fontSize: '0.75rem' }}>{m.lastSeen ? new Date(m.lastSeen).toLocaleString() : 'N/A'}</td>
                        <td data-label="Action" style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                          {m.name !== user?.name && (
                            <>
                              <button 
                                className="btn btn-danger btn-sm"
                                style={{ padding: '4px 12px', fontSize: '0.7rem' }}
                                onClick={async () => {
                                  if (window.confirm(`TERMINATE ACCESS: Are you sure you want to ban ${m.name}?`)) {
                                    await StitchService.banUser(m.email || m.name);
                                    StitchService.getFleetMembers().then(setFleetMembers);
                                  }
                                }}
                              >
                                BAN
                              </button>
                              
                              {confirmDelete === m.name ? (
                                <div style={{ display: 'flex', gap: '4px' }}>
                                  <button 
                                    className="btn btn-primary btn-sm"
                                    style={{ padding: '4px 8px', fontSize: '0.65rem' }}
                                    onClick={async () => {
                                      await StitchService.deleteUser(m.email || m.name);
                                      setConfirmDelete(null);
                                      StitchService.getFleetMembers().then(setFleetMembers);
                                    }}
                                  >
                                    CONFIRM
                                  </button>
                                  <button 
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '4px 8px', fontSize: '0.65rem' }}
                                    onClick={() => setConfirmDelete(null)}
                                  >
                                    ❌
                                  </button>
                                </div>
                              ) : (
                                <button 
                                  className="btn btn-secondary btn-sm"
                                  style={{ padding: '4px 12px', fontSize: '0.7rem', color: '#ef4444', borderColor: '#ef4444' }}
                                  onClick={() => setConfirmDelete(m.name)}
                                >
                                  REMOVE
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'integrations' && (
            <div className="admin-section fade-in">
              <div className="section-header" style={{ marginBottom: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <h2>Connected Services</h2>
                  <span className="status-badge">Fleet Procurement & Integrations</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', background: '#f1f5f9', padding: '6px', borderRadius: '12px' }}>
                  <button 
                    style={{ padding: '6px 14px', fontSize: '0.75rem', fontWeight: 700, borderRadius: '8px', border: 'none', background: integrationView === 'integrations' ? 'white' : 'transparent', color: integrationView === 'integrations' ? '#0f172a' : '#64748b', boxShadow: integrationView === 'integrations' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
                    onClick={() => setIntegrationView('integrations')}
                  >
                    Integrations
                  </button>
                  <button 
                    style={{ padding: '6px 14px', fontSize: '0.75rem', fontWeight: 700, borderRadius: '8px', border: 'none', background: integrationView === 'suppliers' ? 'white' : 'transparent', color: integrationView === 'suppliers' ? '#0f172a' : '#64748b', boxShadow: integrationView === 'suppliers' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
                    onClick={() => setIntegrationView('suppliers')}
                  >
                    Suppliers
                  </button>
                </div>
              </div>

              {integrationView === 'suppliers' && (
                <div className="fade-in">
                  <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '28px' }}>
                    Manage the master list of approved material suppliers for restocking and quoting.
                  </p>
                  
                  <div className="pg-card" style={{ marginBottom: '24px' }}>
                    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                      <input 
                        id="new-supplier-name"
                        type="text" 
                        placeholder="Supplier Name (e.g. Tempaco Orlando)" 
                        className="form-control"
                        style={{ flex: 1.5 }}
                      />
                      <input 
                        id="new-supplier-website"
                        type="url" 
                        placeholder="Website or Portal URL (optional)" 
                        className="form-control"
                        style={{ flex: 1 }}
                      />
                      <button 
                        className="btn btn-primary"
                        onClick={() => {
                          const nameInput = document.getElementById('new-supplier-name');
                          const urlInput = document.getElementById('new-supplier-website');
                          if (nameInput.value) {
                            StitchService.addSupplier({
                              name: nameInput.value,
                              url: urlInput.value,
                              status: 'active'
                            });
                            nameInput.value = '';
                            urlInput.value = '';
                            setIntegrationView('suppliers'); // force re-render
                          }
                        }}
                      >
                        ADD SUPPLIER
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
                    {StitchService.getSuppliers().map((supplier, idx) => (
                      <div key={idx} className="glass-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '4px solid #3b82f6' }}>
                         <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#0f172a' }}>{supplier.name}</h3>
                            <span style={{ background: '#d1fae5', color: '#065f46', fontSize: '0.65rem', fontWeight: 900, padding: '3px 8px', borderRadius: '20px' }}>
                              ACTIVE
                            </span>
                         </div>
                         {supplier.url && (
                           <a href={supplier.url.startsWith('http') ? supplier.url : `https://${supplier.url}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', color: '#3b82f6', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}>
                             🌐 Vendor Portal ↗
                           </a>
                         )}
                         <div style={{ marginTop: 'auto', paddingTop: '12px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                           <button 
                             style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                             onClick={() => {
                               if(window.confirm(`Remove ${supplier.name} from approved suppliers?`)) {
                                 StitchService.removeSupplier(supplier.name);
                                 setIntegrationView('suppliers');
                               }
                             }}
                           >
                             REMOVE
                           </button>
                         </div>
                      </div>
                    ))}
                    {StitchService.getSuppliers().length === 0 && (
                       <div style={{ gridColumn: '1 / -1', padding: '40px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', color: '#94a3b8' }}>
                         No approved suppliers defined. Add your first vendor above.
                       </div>
                    )}
                  </div>
                </div>
              )}

              {integrationView === 'integrations' && (
                <div className="fade-in">
                  <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '28px' }}>
                    These are the external platforms and services this application is connected to and depends on.
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
                {[
                  {
                    name: 'Fly.io',
                    icon: '🚀',
                    role: 'Hosting & Deployment',
                    description: 'Hosts the live production application. All deploys run through Fly.io via Docker containers.',
                    status: 'live',
                    statusLabel: 'LIVE',
                    color: '#7c3aed',
                    link: 'https://fly.io/apps/twhoo-ops'
                  },
                  {
                    name: 'Supabase',
                    icon: '🗄️',
                    role: 'Database & Real-Time Sync',
                    description: 'Provides the PostgreSQL database, real-time subscriptions, and cloud authentication layer.',
                    status: 'live',
                    statusLabel: 'CONNECTED',
                    color: '#10b981',
                    link: 'https://supabase.com'
                  },
                  {
                    name: 'GitHub',
                    icon: '🐙',
                    role: 'Source Code Repository',
                    description: 'Stores all source code and version history. The codebase is managed and deployed from this repo.',
                    status: 'live',
                    statusLabel: 'CONNECTED',
                    color: '#0f172a',
                    link: 'https://github.com'
                  },
                  {
                    name: 'Google Gemini AI',
                    icon: '🤖',
                    role: 'April AI Engine',
                    description: 'Powers the April AI assistant — receipt scanning, inventory categorization, and smart responses.',
                    status: 'live',
                    statusLabel: 'ACTIVE',
                    color: '#3b82f6',
                    link: 'https://ai.google.dev'
                  },
                  {
                    name: 'Google Fonts',
                    icon: '🔤',
                    role: 'Typography CDN',
                    description: 'Serves the Inter and Outfit typefaces used throughout the entire application UI.',
                    status: 'live',
                    statusLabel: 'ACTIVE',
                    color: '#f59e0b',
                    link: 'https://fonts.google.com'
                  },
                  {
                    name: 'Google Material Icons',
                    icon: '🎨',
                    role: 'Icon Library',
                    description: 'Provides the system icon set used across navigation, buttons, and UI elements.',
                    status: 'live',
                    statusLabel: 'ACTIVE',
                    color: '#ef4444',
                    link: 'https://fonts.google.com/icons'
                  }
                ].map(service => (
                  <div key={service.name} className="pg-card" style={{ borderTop: `4px solid ${service.color}`, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ fontSize: '1.8rem' }}>{service.icon}</div>
                        <div>
                          <div style={{ fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>{service.name}</div>
                          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: service.color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{service.role}</div>
                        </div>
                      </div>
                      <span style={{ background: '#d1fae5', color: '#065f46', fontSize: '0.65rem', fontWeight: 900, padding: '3px 8px', borderRadius: '20px', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>
                        ● {service.statusLabel}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.82rem', color: '#64748b', margin: 0, lineHeight: 1.5 }}>{service.description}</p>
                    <a href={service.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.75rem', fontWeight: 700, color: service.color, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: 'auto' }}>
                      View Dashboard →
                    </a>
                  </div>
                ))}
              </div>
            </div>
            )}
            </div>
          )}

          {activeTab === 'debug' && <DebugTab />}
        </main>
      </div>
    </div>
  );
}

export default AdminPanel;
