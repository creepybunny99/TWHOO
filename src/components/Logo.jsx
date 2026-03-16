import React from 'react';

export const Logo = ({ size = 60, className = "" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 120 120" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <defs>
      {/* Radial Gradient for the green sphere background */}
      <radialGradient id="logo-sphere" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
        <stop offset="0%" stopColor="#adff2f" />
        <stop offset="70%" stopColor="#32cd32" />
        <stop offset="100%" stopColor="#006400" />
      </radialGradient>
      
      {/* Drop shadow and glow effects */}
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>

      {/* Path for the arc text */}
      <path id="top-arc" d="M 20,60 A 40,40 0 1,1 100,60" />
      <path id="bottom-arc" d="M 20,60 A 40,40 0 0,0 100,60" />
    </defs>

    {/* Black Square Background (as seen in image) */}
    <rect width="120" height="120" fill="black" rx="8" />

    {/* Green Glow Sphere */}
    <circle cx="60" cy="60" r="45" fill="url(#logo-sphere)" fillOpacity="0.9" />
    
    {/* Stylized TWH Block Design */}
    <g transform="translate(30, 32) scale(0.6)">
      {/* T (Top) */}
      <path d="M0 0 H100 V20 H0 V0Z" fill="black" stroke="white" strokeWidth="2" />
      <path d="M40 0 V60 H60 V0 H40Z" fill="black" stroke="white" strokeWidth="2" />
      
      {/* W (Bottom) joined with H */}
      <path d="M40 40 V100 H60 V40 H40Z" fill="black" stroke="white" strokeWidth="2" />
      <path d="M10 40 V100 H30 V60 H70 V100 H90 V40 H10Z" fill="black" stroke="white" strokeWidth="2" />
      
      {/* H crossbar integration - the blocks are already shaped to imply TWH */}
    </g>

    {/* Top Text Arc */}
    <text fill="white" fontSize="7" fontWeight="900" fontFamily="Arial Black, sans-serif">
      <textPath href="#top-arc" startOffset="50%" textAnchor="middle">
        TANKLESS WATER HEATERS
      </textPath>
    </text>

    {/* Bottom Text Arc */}
    <text fill="white" fontSize="8" fontWeight="900" fontFamily="Arial Black, sans-serif" dy="8">
      <textPath href="#bottom-arc" startOffset="50%" textAnchor="middle">
        OF ORLANDO
      </textPath>
    </text>

    {/* Phone Number at Bottom */}
    <text x="60" y="112" fill="white" fontSize="9" fontWeight="900" textAnchor="middle" fontFamily="Arial Black, sans-serif">
      407-466-0177
    </text>
  </svg>
);
