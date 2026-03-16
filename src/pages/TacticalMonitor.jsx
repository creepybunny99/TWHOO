import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { TacticalService } from '../services/tactical';
import { MissionMap } from '../components/MissionMap';
import { AprilAvatar } from '../components/AprilAvatar';
import { ChevronLeftIcon, ZapIcon, CompassIcon, ClockIcon } from '../components/Icons';
import './TacticalMonitor.css';

function TacticalMonitor() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [fleetStatus, setFleetStatus] = useState([]);
  const [metrics, setMetrics] = useState({
    activeMissions: 0,
    onlineUnits: 0,
    fleetEfficiency: 98,
    avgResponseTime: '14m'
  });
  const [focusedUnit, setFocusedUnit] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [showOverlay, setShowOverlay] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      const allJobs = await StitchService.getJobs();
      const activeJobs = allJobs.filter(j => 
        !['Completed', 'Cancelled', 'Draft', 'Lead', 'Assessment', 'Quote'].includes(j.status)
      );
      setJobs(activeJobs);

      const fleet = await StitchService.getFleetMembers();
      setFleetStatus(fleet || []);

      const online = (fleet || []).filter(u => u.status === 'online').length;
      setMetrics(prev => ({
        ...prev,
        activeMissions: activeJobs.length,
        onlineUnits: online
      }));
    };

    fetchData();
    const jobsSub = StitchService.subscribeToTable('jobs', fetchData);
    const fleetSub = StitchService.subscribeToTable('fleet', fetchData);
    const interval = setInterval(fetchData, 8000);

    return () => {
      StitchService.unsubscribe(jobsSub);
      StitchService.unsubscribe(fleetSub);
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="tactical-monitor-page">
      {/* ── TOP HUD ── */}
      <header className="monitor-hud-top">
        <div className="hud-left">
          <button className="hud-back-btn" onClick={() => navigate('/dashboard')}>
            <ChevronLeftIcon size={16} />
          </button>
          <div className="hud-title-group">
            <h1 className="hud-main-title">OPERATIONS COMMAND</h1>
            <div className="hud-status-indicator">
              <span className="pulse-dot-green"></span>
              <span className="hud-status-text">LIVE TELEMETRY ACTIVE</span>
            </div>
          </div>
        </div>

        <div className="hud-center">
          <div className="hud-metric">
            <span className="hud-metric-label">ACTIVE MISSIONS</span>
            <span className="hud-metric-value">{metrics.activeMissions}</span>
          </div>
          <div className="hud-metric">
            <span className="hud-metric-label">FIELD UNITS</span>
            <span className="hud-metric-value">{metrics.onlineUnits}</span>
          </div>
          <div className="hud-metric">
            <span className="hud-metric-label">FLEET EFFICIENCY</span>
            <span className="hud-metric-value">{metrics.fleetEfficiency}%</span>
          </div>
        </div>

        <div className="hud-right">
          <div className="hud-time-group">
            <span className="hud-date">{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            <span className="hud-clock">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT AREA ── */}
      <div className="monitor-main-grid">
        {/* Left Sidebar: Fleet List */}
        <aside className="monitor-sidebar-left">
          <div className="sidebar-header">
            <h3>FLEET ASSETS</h3>
          </div>
          <div className="asset-list">
            {fleetStatus.map(unit => (
              <div 
                key={unit.id} 
                className={`asset-card ${focusedUnit === unit.id ? 'active' : ''} ${unit.status === 'online' ? 'online' : 'offline'}`}
                onClick={() => setFocusedUnit(unit.id)}
              >
                <div className="asset-top">
                  <div className="unit-name">{unit.name}</div>
                  <div className="unit-status-pill">{unit.status.toUpperCase()}</div>
                </div>
                <div className="asset-bottom">
                  <div className="asset-info">
                    <ZapIcon size={12} />
                    <span>Signal: {unit.signal || 100}%</span>
                  </div>
                  <div className="asset-info">
                    <ClockIcon size={12} />
                    <span>Last: 2m ago</span>
                  </div>
                </div>
                {focusedUnit === unit.id && (
                  <div className="asset-expanded-actions fade-in">
                    <button className="asset-btn primary">DIRECT LINK</button>
                    <button className="asset-btn">GEOFENCE</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </aside>

        {/* Center: Large Tactical Map */}
        <main className="monitor-map-container">
          <div className="map-wrapper">
            <MissionMap 
              jobs={jobs} 
              fleet={fleetStatus} 
              focusedUnit={focusedUnit}
              onJobClick={setSelectedJob}
            />
            {/* Map Overlays */}
            <div className="map-overlay-info bottom-left">
              <div className="scanline"></div>
              <div className="coordinate-readout">
                LAT: 28.5383° N <br />
                LNG: 81.3792° W
              </div>
            </div>
          </div>
        </main>

        {/* Right Sidebar: Active Mission Pulse */}
        <aside className="monitor-sidebar-right">
          <div className="sidebar-header">
            <h3>MISSION PULSE</h3>
          </div>
          <div className="mission-feed">
            {jobs.length === 0 ? (
              <div className="no-missions">NO ACTIVE DEPLOYMENTS</div>
            ) : (
              jobs.map(job => (
                <div 
                  key={job.id} 
                  className={`mission-feed-item ${job.timeFrame === 'EMERGENCY' ? 'emergency' : ''}`}
                  onClick={() => setSelectedJob(job)}
                >
                  <div className="mission-time">{job.timeFrame === 'EMERGENCY' ? '🚨 NOW' : job.timeFrame}</div>
                  <div className="mission-details">
                    <div className="mission-client">{job.customerName}</div>
                    <div className="mission-type">{job.jobType}</div>
                  </div>
                  <div className="mission-status-dot"></div>
                </div>
              ))
            )}
          </div>

          <div className="april-intelligence-box">
             <div className="april-header">
               <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left' }}><AprilAvatar /></div>
               <span>APRIL ADVISORY</span>
             </div>
             <div className="april-content">
               {metrics.activeMissions > 0 
                 ? `"Command, all ${metrics.activeMissions} missions are currently within projected time envelopes. Fleet stability is optimal."` 
                 : `"Standing by for deployment authorization. All field units are in holding patterns."`}
             </div>
          </div>
        </aside>
      </div>

      {/* ── FULL SCREEN SCANLINES & FX ── */}
      <div className="monitor-fx-overlay"></div>
    </div>
  );
}

export default TacticalMonitor;
