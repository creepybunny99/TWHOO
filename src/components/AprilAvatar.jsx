export const AprilAvatar = ({ size = 64 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="stitch-grad" x1="0" y1="0" x2="100" y2="100">
        <stop offset="0%" stopColor="#60a5fa" />
        <stop offset="100%" stopColor="#3b82f6" />
      </linearGradient>
      <filter id="glow">
        <feGaussianBlur stdDeviation="3.5" result="coloredBlur"/>
        <feMerge>
          <feMergeNode in="coloredBlur"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
      <animateTransform 
        attributeName="transform" 
        attributeType="XML" 
        type="rotate" 
        from="0 50 50" 
        to="360 50 50" 
        dur="10s" 
        repeatCount="indefinite" 
        id="spin"
      />
    </defs>
    
    <circle cx="50" cy="50" r="45" stroke="url(#stitch-grad)" strokeWidth="2" opacity="0.5" />
    <circle cx="50" cy="50" r="35" stroke="url(#stitch-grad)" strokeWidth="4" strokeDasharray="60 40" filter="url(#glow)">
       <animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="8s" repeatCount="indefinite" />
    </circle>
    
    <circle cx="50" cy="50" r="20" fill="white" fillOpacity="0.9" filter="url(#glow)">
      <animate attributeName="r" values="20;22;20" dur="2s" repeatCount="indefinite" />
    </circle>
    
    {/* Eyes/Face */}
    <circle cx="42" cy="48" r="3" fill="#3b82f6">
        <animate attributeName="cy" values="48;46;48" dur="4s" repeatCount="indefinite" />
    </circle>
    <circle cx="58" cy="48" r="3" fill="#3b82f6">
        <animate attributeName="cy" values="48;46;48" dur="4s" repeatCount="indefinite" />
    </circle>
    <path d="M45 56 Q50 60 55 56" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
