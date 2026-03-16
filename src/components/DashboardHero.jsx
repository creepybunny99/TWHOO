export const DashboardHero = () => (
  <svg width="100%" height="200" viewBox="0 0 800 200" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="hero-grad" x1="0" y1="0" x2="800" y2="0">
        <stop offset="0%" stopColor="#d1fae5" />
        <stop offset="100%" stopColor="#ffffff" />
      </linearGradient>
      <linearGradient id="pipe-grad" x1="0" y1="0" x2="0" y2="100%">
        <stop offset="0%" stopColor="#000000" />
        <stop offset="50%" stopColor="#10b981" />
        <stop offset="100%" stopColor="#000000" />
      </linearGradient>
    </defs>
    
    <rect width="800" height="200" fill="url(#hero-grad)" opacity="0.5"/>
    
    {/* Stylized Pipes Background */}
    <path d="M-50 150 L200 150 Q250 150 250 100 L250 50" stroke="url(#pipe-grad)" strokeWidth="20" opacity="0.2" fill="none"/>
    <path d="M100 220 L100 120 Q100 80 140 80 L300 80" stroke="url(#pipe-grad)" strokeWidth="14" opacity="0.2" fill="none"/>
    <path d="M600 -20 L600 80 Q600 130 550 130 L400 130" stroke="url(#pipe-grad)" strokeWidth="18" opacity="0.2" fill="none"/>
    
    {/* Abstract Flow Lines */}
    <path d="M0 180 Q200 120 400 180 T800 180" stroke="#10b981" strokeWidth="2" opacity="0.3" fill="none"/>
    <path d="M0 190 Q200 130 400 190 T800 190" stroke="#34d399" strokeWidth="2" opacity="0.3" fill="none"/>
    
    {/* Tech Circles */}
    <circle cx="700" cy="50" r="80" stroke="#10b981" strokeWidth="1" opacity="0.1" />
    <circle cx="700" cy="50" r="60" stroke="#10b981" strokeWidth="1" strokeDasharray="10 10" opacity="0.1" />
  </svg>
);
