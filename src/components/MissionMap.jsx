import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './MissionMap.css';

// Premium SVG Marker
const createPremiumIcon = (color) => L.divIcon({
  className: 'custom-premium-marker',
  html: `<div style="
    background: ${color};
    width: 24px;
    height: 24px;
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
    border: 3px solid white;
    box-shadow: 0 4px 10px rgba(0,0,0,0.3);
  "></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24]
});

const statusColors = {
  'Dispatched': '#adff2f',
  'Scheduled': '#3b82f6',
  'In Progress': '#8b5cf6',
  'Emergency': '#ef4444',
  'Completed': '#10b981'
};


// Handle map movement explicitly
const MoveToPoint = ({ center, trigger }) => {
  const map = useMap();
  useEffect(() => {
    if (center && trigger > 0) {
      map.flyTo(center, 15, { duration: 1.5 });
    }
  }, [trigger, center, map]);
  return null;
};

export function MissionMap({ jobs, fleet = [], focusedUnit = null, focusTrigger = 0 }) {
  const [markers, setMarkers] = useState([]);
  const [mapCenter, setMapCenter] = useState([28.5383, -81.3792]);
  const [flyToTrigger, setFlyToTrigger] = useState(0);

  useEffect(() => {
    if (focusedUnit && focusTrigger > 0) {
      const unit = fleet.find(u => u.id === focusedUnit || u.name === focusedUnit);
      if (unit && unit.lat && unit.lng) {
        setMapCenter([parseFloat(unit.lat), parseFloat(unit.lng)]);
        setFlyToTrigger(focusTrigger);
      }
    }
  }, [focusedUnit, focusTrigger, fleet]);

  useEffect(() => {
    const geocodeJobs = async () => {
      const activeJobs = jobs.filter(j => 
        ['Dispatched', 'Scheduled', 'In Progress', 'Emergency'].includes(j.status) || 
        (j.timeFrame === 'EMERGENCY' && j.status !== 'Completed')
      );

      const processed = await Promise.all(activeJobs.map(async (job, idx) => {
        // Simple Nominatim Geocoding (Free, open-source)
        try {
          const searchAddr = job.address.includes('FL') ? job.address : `${job.address}, Orlando, FL`;
          const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchAddr)}&limit=1`);
          const data = await response.json();

          if (data && data.length > 0) {
            return {
              ...job,
              lat: parseFloat(data[0].lat),
              lng: parseFloat(data[0].lon)
            };
          }
        } catch (e) {
          console.warn("Geocoding failed for:", job.address);
        }

        // HQ fallback
        return {
          ...job,
          lat: 28.5383 + (Math.random() - 0.5) * 0.1,
          lng: -81.3792 + (Math.random() - 0.5) * 0.1,
          isMocked: true
        };
      }));

      setMarkers(processed);
    };

    geocodeJobs();
  }, [jobs]);

  // Create a ref map for tech markers to auto-open popups
  const techRefs = {};

  const activeUnits = (fleet || []).filter(u => 
    (u.status === 'online' || u.status === 'active') && 
    u.lat && u.lng
  );

  useEffect(() => {
    if (focusedUnit && focusTrigger > 0 && techRefs[focusedUnit]) {
      techRefs[focusedUnit].openPopup();
    }
  }, [focusedUnit, focusTrigger]);

  return (
    <div className="mission-map-container">
      <div className="mission-map-overlay">
        <div className="map-status-pill">
          <div className="map-pulse"></div>
          TACTICAL MONITOR ACTIVE
        </div>
      </div>

      <MapContainer 
        center={mapCenter} 
        zoom={11} 
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        />
        
        <MoveToPoint center={mapCenter} trigger={flyToTrigger} />

        {/* Real Job Markers */}
        {markers.map((job) => (
          <Marker 
            key={job.id} 
            position={[parseFloat(job.lat), parseFloat(job.lng)]}
            icon={createPremiumIcon(job.timeFrame === 'EMERGENCY' ? statusColors['Emergency'] : (statusColors[job.status] || '#94a3b8'))}
          >
            <Popup>
              <div className="map-popup-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <h4 style={{ margin: 0 }}>{job.customerName}</h4>
                  <div className="status-blip onsite" style={{ position: 'static' }}></div>
                </div>
                <p style={{ fontWeight: 800, fontSize: '0.75rem', color: '#94a3b8' }}>{job.address.toUpperCase()}</p>
                <p style={{ marginTop: '8px', fontSize: '0.8rem', opacity: 0.9 }}>{job.jobType}</p>
                <div className="map-popup-status" style={{ background: job.timeFrame === 'EMERGENCY' ? '#ef4444' : 'black', color: job.timeFrame === 'EMERGENCY' ? 'white' : '#adff2f', padding: '4px 12px', marginTop: '12px' }}>
                  {job.timeFrame === 'EMERGENCY' ? '🚨 CRITICAL ERROR' : (job.status || 'ACTIVE').toUpperCase()}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Real Tech Markers */}
        {activeUnits.map((u, idx) => (
          <Marker 
            key={`tech-${u.id}-${idx}`}
            ref={(ref) => { if (ref) techRefs[u.id] = ref; }}
            position={[parseFloat(u.lat), parseFloat(u.lng)]}
            icon={L.divIcon({
              className: 'tech-marker',
              html: `<div style="background: #3b82f6; width: 14px; height: 14px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 15px #3b82f6; animation: mapPulse 2s infinite;"></div>`,
              iconSize: [14, 14]
            })}
          >
            <Popup>
               <div className="map-popup-card" style={{ minWidth: '180px' }}>
                 <div style={{ fontSize: '0.65rem', fontWeight: 900, color: '#3b82f6', letterSpacing: '1.5px', marginBottom: '8px' }}>
                   📡 LIVE UNIT: {u.name.toUpperCase()}
                 </div>
                 
                 {/* Current Job Lookup - CASE INSENSITIVE */}
                 {(() => {
                   const techJob = jobs.find(j => 
                     (j.tech?.toLowerCase() === u.name?.toLowerCase() || j.workerName?.toLowerCase() === u.name?.toLowerCase()) && 
                     j.status !== 'Completed'
                   );
                   if (techJob) {
                     return (
                       <div style={{ background: 'rgba(173, 255, 47, 0.1)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(173, 255, 47, 0.2)', marginBottom: '10px' }}>
                         <div style={{ fontSize: '0.6rem', color: '#adff2f', fontWeight: 900, marginBottom: '4px' }}>CURRENT DEPLOYMENT</div>
                         <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>{techJob.customerName}</div>
                         <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>{techJob.jobType}</div>
                       </div>
                     );
                   }
                   return <div style={{ marginBottom: '10px', opacity: 0.5, fontSize: '0.75rem', fontWeight: 600 }}>IDLE / ON STANDBY</div>;
                 })()}

                 <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: 0.8 }}>
                   <span style={{ fontSize: '0.7rem', fontWeight: 700 }}>Signal</span>
                   <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#adff2f' }}>{u.signal}% AES</span>
                 </div>
                 <div style={{ marginTop: '12px' }}>
                   <a 
                     href={`https://www.google.com/maps/search/?api=1&query=${u.lat},${u.lng}`} 
                     target="_blank" 
                     rel="noopener noreferrer" 
                     style={{ 
                       display: 'block',
                       background: 'rgba(59, 130, 246, 0.15)',
                       border: '1px solid rgba(59, 130, 246, 0.4)',
                       color: '#3b82f6',
                       padding: '6px 0',
                       textAlign: 'center',
                       borderRadius: '6px',
                       fontSize: '0.75rem',
                       fontWeight: 800,
                       textDecoration: 'none',
                       letterSpacing: '0.5px'
                     }}
                   >
                     📍 OPEN IN GPS
                   </a>
                 </div>
               </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
