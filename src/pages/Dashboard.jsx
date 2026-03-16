import { useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import './Dashboard.css';
import { AprilAvatar } from '../components/AprilAvatar';
import { StitchService } from '../services/stitch';
import { TacticalService } from '../services/tactical';
import WeatherWidget from '../components/WeatherWidget';
import { AnimatedGear, AnimatedFlow, AnimatedPulse } from '../components/AnimatedSVGs';
import { MissionMap } from '../components/MissionMap';


function Dashboard({ user }) {
  const isWorker = user?.role !== 'admin';
  const navigate = useNavigate();
  const [insight, setInsight] = useState({
    title: "MISSION BRIEFING",
    message: "Awaiting synchronization with fleet operations.",
    action: "View My Schedule"
  });
  const [recentJobs, setRecentJobs] = useState([]);
  const [metrics, setMetrics] = useState({
    jobsToday: 0,
    materialsLow: 0,
    weeklySales: '$0',
    projected: '$0',
    pendingCollection: 0
  });
  const [recentFieldActivity, setRecentFieldActivity] = useState([]);
  const [activeTechCount, setActiveTechCount] = useState(0);
  const [avgSignal, setAvgSignal] = useState(100);
  const [fleetMembers, setFleetMembers] = useState([]);
  const [focusedUnit, setFocusedUnit] = useState(null);
  const [fleetFocusTrigger, setFleetFocusTrigger] = useState(0);

  useEffect(() => {
    const fetchMetrics = async () => {

      const allRaw = await StitchService.getJobs();
      const fleet = await StitchService.getFleetMembers();
      setFleetMembers(fleet || []);
      
      // Calculate truly "Active" techs (lastSeen within 10 mins)
      const tenMinsAgo = new Date(Date.now() - 10 * 60000);
      const active = (fleet || []).filter(u => u.status === 'online' && new Date(u.lastSeen) > tenMinsAgo);
      setActiveTechCount(active.length);

      if (active.length > 0) {
        const sumSignal = active.reduce((sum, u) => sum + (u.signal || 100), 0);
        setAvgSignal(Math.round(sumSignal / active.length));
      } else {
        setAvgSignal(0);
      }
      const jobs = allRaw.filter(j => !['Lead', 'Draft', 'Assessment', 'Quote'].includes(j.status));
      const inventory = await StitchService.getInventory();
      const lowStockCount = inventory.filter(i => i.stock <= i.min).length;
      
      const revenueCollected = jobs.filter(j => j.status === 'Completed' && j.isPaid).reduce((sum, job) => sum + (parseFloat(job.finalAmount || job.amount) || 0), 0);
      const revenueProjected = jobs.filter(j => j.status !== 'Completed').reduce((sum, job) => sum + (parseFloat(job.amount) || 0), 0);
      const pendingCount = jobs.filter(j => j.status === 'Completed' && !j.isPaid).length;

      setMetrics({
        jobsToday: jobs.length,
        materialsLow: lowStockCount,
        weeklySales: `$${revenueCollected.toLocaleString()}`,
        projected: `$${revenueProjected.toLocaleString()}`,
        pendingCollection: pendingCount
      });

      // Update Recent Jobs
      setRecentJobs(jobs.slice(0, 3));

      // Generate Intelligence Insight
      if (isWorker) {
          const todaysJobs = jobs.length;
          setInsight({
            title: "APRIL INTELLIGENCE",
            message: todaysJobs > 0 
              ? `You have **${todaysJobs} deployment${todaysJobs > 1 ? 's' : ''}** scheduled for today. Safety protocols are engaged.` 
              : "No active deployments assigned for the current window. Stand by for command dispatch.",
            action: "Open Schedule",
            path: "/schedule"
          });
      } else {
          // Admin Intelligence
          const optAlerts = await TacticalService.getGlobalOptimizationAlerts();
          const criticalOpt = optAlerts.find(a => a.type === 'CRITICAL');
          const warningOpt = optAlerts.find(a => a.type === 'WARNING' || a.type === 'INFO');

          const fieldAlerts = jobs.filter(j => j.jobPhotos?.length > 0 || j.description).length;
          
          if (criticalOpt) {
            setInsight({
              title: "TACTICAL ALERT",
              message: criticalOpt.message,
              action: criticalOpt.action,
              path: criticalOpt.path
            });
          } else if (warningOpt) {
            setInsight({
              title: "TACTICAL BRIEF",
              message: warningOpt.message,
              action: warningOpt.action,
              path: warningOpt.path
            });
          } else if (lowStockCount > 0) {
            const criticalItem = inventory.find(i => i.stock <= i.min);
            setInsight({
              title: "APRIL INTELLIGENCE",
              message: `Supply chain alert detected. **${criticalItem?.name || 'Supply'}** is at ${criticalItem?.stock || 0} units. Restock suggested before next dispatch.`,
              action: "Process Restock",
              path: "/restock"
            });
          } else if (pendingCount > 0) {
            setInsight({
              title: "APRIL INTELLIGENCE",
              message: `Command, I've identified **${pendingCount} completed job${pendingCount > 1 ? 's' : ''}** awaiting collection. Immediate follow-up suggested to clear receivables.`,
              action: "Review Collections",
              path: "/schedule"
            });
          } else if (fieldAlerts > 0) {
            setInsight({
              title: "APRIL INTELLIGENCE",
              message: `Fleet reporting active. **${fieldAlerts} site update${fieldAlerts > 1 ? 's' : ''}** received in the last window. All systems operational.`,
              action: "Review Activity",
              path: "/monitor"
            });
          } else {
            setInsight({
              title: "APRIL INTELLIGENCE",
              message: "Supply chain is stable. Current inventory valuation is trending normally. No immediate actions required.",
              action: "Review Schedule",
              path: "/schedule"
            });
          }
      }

      // Admin Tactical Monitor Data
      if (!isWorker) {
        const activity = [];
        jobs.forEach(j => {
          if (j.jobPhotos && j.jobPhotos.length > 0) {
            activity.push({
              tech: j.tech || 'Field Tech',
              client: j.customerName,
              photo: j.jobPhotos[j.jobPhotos.length - 1],
              note: j.notes || 'Photo uploaded from site.',
              time: new Date(j.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });
          } else if (j.notes) {
            activity.push({
              tech: j.tech || 'Field Tech',
              client: j.customerName,
              photo: null,
              note: j.notes,
              time: new Date(j.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });
          }
        });
        setRecentFieldActivity(activity.slice(0, 4));
      }
    };

    fetchMetrics();
    const jobsChannel = StitchService.subscribeToTable('jobs', fetchMetrics);
    const invChannel = StitchService.subscribeToTable('inventory', fetchMetrics);
    // Polling fallback every 5s
    const pollInterval = setInterval(fetchMetrics, 5000);
    
    return () => {
      StitchService.unsubscribe(jobsChannel);
      StitchService.unsubscribe(invChannel);
      clearInterval(pollInterval);
    };
  }, []);

  useEffect(() => {
    // Keep clean and professional
    const style = document.createElement('style');
    style.id = 'premium-hub-style-override';
    style.innerHTML = `
      .dashboard-container { 
        padding: 24px !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      const el = document.getElementById('premium-hub-style-override');
      if (el) el.remove();
    };
  }, []);

  return (
    <div className="dashboard-container fade-in">
      <header className="dashboard-top-bar animate-enter">
        {/* Left: Title */}
        <div className="dash-header-left">
          <p className="pg-sub">Operations Command Hub</p>
          <h1 className="pg-title">Operations Dashboard</h1>
        </div>

        {/* Center: Quick Status Pills */}
        <div className="dash-header-center">
          <div className="dash-status-pill">
            <span className="dash-pill-dot" style={{ background: metrics.jobsToday > 0 ? '#10b981' : '#94a3b8' }}></span>
            <span className="dash-pill-label">Active Jobs</span>
            <span className="dash-pill-value">{metrics.jobsToday}</span>
          </div>
          <div className="dash-status-pill">
            <span className="dash-pill-dot" style={{ background: '#3b82f6' }}></span>
            <span className="dash-pill-label">Fleet</span>
            <span className="dash-pill-value">{fleetMembers.filter(u => u.status === 'online' || u.status === 'active').length > 0 ? 'Active' : 'Standby'}</span>
          </div>
          <div className="dash-status-pill">
            <span className="dash-pill-dot" style={{ background: '#bef264' }}></span>
            <span className="dash-pill-label">Today</span>
            <span className="dash-pill-value">{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          </div>
        </div>

        {/* Right: Weather + System Status */}
        <div className="dash-header-right">
          <div className="dash-system-status">
            <span className="dash-pill-dot" style={{ background: '#10b981', boxShadow: '0 0 6px #10b981' }}></span>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#10b981' }}>System Online</span>
          </div>
          <WeatherWidget />
        </div>
      </header>

      <div className="dashboard-layout">
        <main className="dashboard-main">
          {/* Metrics Grid */}
          <div className="metrics-grid">
            <div className="premium-metric-card" onClick={() => navigate('/schedule')}>
              <div className="icon-blob"></div>
              <span className="metric-label-caps">Active Fleet Jobs</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px' }}>
                <span className="metric-value-large">{metrics.jobsToday}</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--success-color)', fontWeight: 800 }}>ACTIVE</span>
              </div>
              <div style={{ width: '100%', height: '2px', background: 'rgba(0,0,0,0.05)', marginTop: '16px', borderRadius: '2px' }}>
                <div style={{ width: '100%', height: '100%', background: 'var(--hub-primary)', borderRadius: '2px' }}></div>
              </div>
            </div>
            
            {!isWorker && (
              <div className="premium-metric-card" onClick={() => navigate('/inventory')}>
                <div className="icon-blob" style={{ background: metrics.materialsLow > 0 ? 'rgba(239, 68, 68, 0.4)' : 'rgba(173, 255, 47, 0.4)' }}></div>
                <span className="metric-label-caps">Inventory Integrity</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px' }}>
                    <span className="metric-value-large">{100 - (metrics.materialsLow * 5)}%</span>
                    <span style={{ fontSize: '0.8rem', color: metrics.materialsLow > 0 ? 'var(--error-color)' : 'var(--success-color)', fontWeight: 800 }}>
                        {metrics.materialsLow > 0 ? 'ALERTS' : 'OPTIMAL'}
                    </span>
                </div>
                <div style={{ width: '100%', height: '2px', background: 'rgba(0,0,0,0.05)', marginTop: '16px', borderRadius: '2px' }}>
                  <div style={{ width: `${100 - (metrics.materialsLow * 5)}%`, height: '100%', background: metrics.materialsLow > 0 ? 'var(--error-color)' : 'var(--brand-lime)', borderRadius: '2px' }}></div>
                </div>
              </div>
            )}

            {user.role === 'admin' && (
              <div className="premium-metric-card" onClick={() => navigate('/revenue')}>
                <div className="icon-blob" style={{ background: 'rgba(59, 130, 246, 0.4)' }}></div>
                <span className="metric-label-caps">Revenue Pulse</span>
                <span className="metric-value-large">{metrics.weeklySales}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                    <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3b82f6', boxShadow: '0 0 8px #3b82f6' }}></div>
                    <span style={{ color: '#3b82f6', fontSize: '0.75rem', fontWeight: 800 }}>Pipeline: {metrics.projected}</span>
                </div>
              </div>
            )}
          </div>

          <section id="monitor" className="field-monitor-section tactical-container">
            <div className="tactical-hud-header">
              <div className="hud-left">
                <div className="hud-title-pair">
                  <h3 className="hud-main-title">TACTICAL OPERATIONS COMMAND</h3>
                  <div className="hud-status">
                    <span className="pulse-dot-green"></span>
                    <span className="hud-status-text">LIVE TELEMETRY ACTIVE</span>
                  </div>
                </div>
              </div>

              <div className="hud-center-metrics">
                <div className="hud-mini-metric">
                  <span className="mini-label">ACTIVE MISSIONS</span>
                  <span className="mini-value text-glow">{metrics.jobsToday}</span>
                </div>
                <div className="hud-mini-metric">
                  <span className="mini-label">FIELD UNITS</span>
                  <span className="mini-value text-glow">{fleetMembers.length}</span>
                </div>
                <div className="hud-mini-metric">
                  <span className="mini-label">FLEET STATUS</span>
                  <span className="mini-value text-glow">{activeTechCount > 0 ? 'NOMINAL' : 'STANDBY'}</span>
                </div>
              </div>
              
              <div className="hud-right-actions">
                <button className="hud-btn-icon" onClick={() => window.print()} title="Print Log">🖨️</button>
              </div>
            </div>

            <div className="tactical-monitor-layout">
              <div className="map-view-container">
                <MissionMap jobs={recentJobs} fleet={fleetMembers} focusedUnit={focusedUnit} focusTrigger={fleetFocusTrigger} />
                <div className="map-overlay-fx"></div>
                <div className="map-coordinate-readout">
                  LOC: ORLANDO_HQ // SECURE_LINK_AES_256
                </div>
              </div>

              <div className="fleet-sidebar">
                <div className="sidebar-sub-header">
                  <span>ACTIVE FLEET</span>
                  <span className="count-pill">{fleetMembers.length}</span>
                </div>
                <div className="fleet-unit-list">
                  {fleetMembers.length > 0 ? (
                    fleetMembers.map(u => {
                      const isOnline = u.status === 'online';
                      const isMe = u.name === user.name;
                      const lastSeenDate = new Date(u.lastSeen);
                      const secondsAgo = Math.floor((new Date() - lastSeenDate) / 1000);
                      const timeLabel = secondsAgo < 120 ? 'JUST NOW' : `${Math.floor(secondsAgo/60)}m ago`;
                      
                      return (
                        <div 
                          key={u.id} 
                          className={`fleet-unit-card ${focusedUnit === u.id ? 'active' : ''} ${isOnline ? 'online' : 'offline'}`} 
                          onClick={() => {
                            setFocusedUnit(u.id);
                            setFleetFocusTrigger(prev => prev + 1);
                          }}
                        >
                          <div className="unit-header">
                            <div className={`status-blip ${isOnline ? 'moving' : ''}`}></div>
                            <span className="unit-name">{u.name} {isMe ? '(YOU)' : ''}</span>
                          </div>
                          <div className="unit-stats">
                            <span className="unit-role-tag">{u.role?.toUpperCase()}</span>
                            <span className="unit-signal">📶 {u.signal || 100}% · {timeLabel}</span>
                          </div>
                          {isOnline && u.lat && (
                            <button 
                              className="unit-track-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                window.open(`https://www.google.com/maps/search/?api=1&query=${u.lat},${u.lng}`, '_blank');
                              }}
                            >
                              📍 GPS TRACK
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="empty-fleet-state">
                      NO FLEET ASSETS DETECTED
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="tactical-action-grid">
               <button className="btn-tactical-hud" onClick={() => navigate('/admin')}>
                 <span className="hud-icon">🛡️</span> SYSTEM SECURITY
               </button>
               <button className="btn-tactical-hud" onClick={() => navigate('/revenue')}>
                 <span className="hud-icon">📈</span> LIVE REVENUE
               </button>
               <button className="btn-tactical-hud" onClick={() => navigate('/inventory')}>
                 <span className="hud-icon">📦</span> STOCK AUDIT
               </button>
               <button className="btn-tactical-hud" onClick={() => navigate('/schedule')}>
                 <span className="hud-icon">📅</span> DAILY LOGS
               </button>
            </div>
          </section>

          <section className="dispatch-section" style={{ marginTop: '40px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Quick Launchpad</h2>
            </div>
            <div className="quick-launch-grid">
              <div className="launch-card" onClick={() => navigate('/schedule')}>
                <div className="launch-icon-box">📅</div>
                <div className="launch-text">
                  <h4 style={{ margin: 0, fontWeight: 700 }}>Schedule</h4>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Daily deployments</div>
                </div>
              </div>
              {user.role === 'admin' && (
                <div className="launch-card" onClick={() => navigate('/inventory')}>
                  <div className="launch-icon-box">📦</div>
                  <div className="launch-text">
                    <h4 style={{ margin: 0, fontWeight: 700 }}>Inventory</h4>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Control stock levels</div>
                  </div>
                </div>
              )}
              <div className="launch-card" onClick={() => navigate('/messages')}>
                <div className="launch-icon-box">📢</div>
                <div className="launch-text">
                  <h4 style={{ margin: 0, fontWeight: 700 }}>Messages</h4>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Internal comms</div>
                </div>
              </div>
            </div>
          </section>

          {recentJobs.length > 0 && (
            <section className="recent-activity-section" style={{ marginTop: '32px' }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                 <div style={{ width: '10px', height: '10px', background: 'var(--brand-lime)', borderRadius: '2px' }}></div>
                 <h3 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1.5px', color: 'var(--text-secondary)' }}>Recent Deployments</h3>
               </div>
               <div className="activity-feed" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
                  {recentJobs.map(job => (
                    <div key={job.id} className="premium-metric-card" style={{ padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                       <div>
                           <div style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '4px' }}>
                             {job.timeFrame === 'EMERGENCY' ? '🚨 EMERGENCY' : job.customerName}
                           </div>
                           <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{job.jobType} · {job.address.split(',')[0]}</div>
                       </div>
                       <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '1rem' }}>${parseFloat(job.amount || 0).toFixed(2)}</div>
                          <div style={{ fontSize: '0.6rem', color: 'var(--text-secondary)', background: 'rgba(0,0,0,0.05)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700, marginTop: '6px', display: 'inline-block' }}>
                             {(job.status || 'Dispatched').toUpperCase()}
                          </div>
                       </div>
                    </div>
                  ))}
               </div>
            </section>
          )}
        </main>

        <aside className="agent-sidebar">
          <div className="tactical-briefing-panel">
            <div className="briefing-header">
              <div style={{ position: 'relative' }}>
                <AprilAvatar size={64} />
                <div className="status-indicator online"></div>
              </div>
              <div className="briefing-title-area">
                <span className="briefing-label">INTELLIGENCE FEED</span>
                <h3 className="briefing-title">{insight.title}</h3>
              </div>
            </div>

            <div className="briefing-content">
              <div className="briefing-message-container">
                <p 
                  className="briefing-message" 
                  dangerouslySetInnerHTML={{ __html: insight.message.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') }} 
                />
              </div>
              
              <button className="btn-briefing-action" onClick={() => {
                if (insight.path === 'MESSAGES') navigate('/messages');
                else if (insight.path) navigate(insight.path);
              }}>
                {insight.action.toUpperCase()}
                <span className="btn-glow"></span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default Dashboard;
