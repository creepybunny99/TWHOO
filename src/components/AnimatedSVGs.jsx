import './AnimatedSVGs.css'

export const AnimatedGear = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke={color} 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    className="svg-animate-spin"
  >
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2 2 2 0 0 1-2 2 2 2 0 0 0-2 2 2 2 0 0 1-2 2 2 2 0 0 0-2 2v.44a2 2 0 0 0 2 2 2 2 0 0 1 2 2 2 2 0 0 0 2 2 2 2 0 0 1 2 2 2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2 2 2 0 0 1 2-2 2 2 0 0 0 2-2 2 2 0 0 1 2-2 2 2 0 0 0 2-2v-.44a2 2 0 0 0-2-2 2 2 0 0 1-2-2 2 2 0 0 0-2-2 2 2 0 0 1-2-2 2 2 0 0 0-2-2z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
);

export const AnimatedPulse = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    className="svg-animate-pulse"
  >
    <circle cx="12" cy="12" r="8" fill={color} fillOpacity="0.2" />
    <circle cx="12" cy="12" r="4" fill={color} />
  </svg>
);

export const AnimatedFlow = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke={color} 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
  >
    <path className="svg-flow-path" d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

export const AnimatedShield = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke={color} 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    className="svg-shield-bob"
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
    <path d="M12 8v4" />
    <path d="M12 16h.01" />
  </svg>
);

export const AnimatedSend = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} height={size} viewBox="0 0 24 24" fill="none" 
    stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className="svg-animate-fly"
  >
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" className="svg-thrust-color" />
  </svg>
);

export const AnimatedRadar = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} height={size} viewBox="0 0 24 24" fill="none" 
    stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className="svg-radar-container"
  >
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2v10l5 5" className="svg-radar-sweep" />
    <circle cx="12" cy="12" r="4" className="svg-animate-pulse" fill={color} fillOpacity="0.3" />
  </svg>
);

export const AnimatedSweep = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} height={size} viewBox="0 0 24 24" fill="none" 
    stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className="svg-animate-shake-hover"
  >
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <line x1="10" y1="11" x2="10" y2="17" className="svg-sweep-line-1" />
    <line x1="14" y1="11" x2="14" y2="17" className="svg-sweep-line-2" />
  </svg>
);

export const AnimatedSearch = ({ size = 24, color = "currentColor" }) => (
  <svg 
    width={size} height={size} viewBox="0 0 24 24" fill="none" 
    stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className="svg-search-bounce"
  >
    <circle cx="11" cy="11" r="8" className="svg-search-glass" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
