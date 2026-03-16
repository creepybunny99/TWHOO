import React from 'react';

/**
 * Simple SVG Line Chart for Trends
 * Proves "Graphs" without Heavy Libraries
 */
export function RevenueTrendChart({ data, width = '100%', height = 200 }) {
  // Data format: [{ label: 'Mon', value: 1000 }, ...]
  const padding = 40;
  // Use viewBox for intrinsic sizing
  const svgWidth = 600; 
  const svgHeight = 250;
  
  const maxValue = Math.max(...data.map(d => d.value)) * 1.2;

  // Generate points for polyline
  const points = data.map((d, i) => {
    const x = padding + (i / (data.length - 1)) * (svgWidth - padding * 2);
    const y = svgHeight - padding - ((d.value / maxValue) * (svgHeight - padding * 2));
    return `${x},${y}`;
  }).join(' ');

  return (
    <div className="chart-container" style={{ width: '100%', height: 'auto', minHeight: height, position: 'relative' }}>
      <svg 
        viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
        className="w-full h-full" 
        preserveAspectRatio="xMidYMid meet"
        style={{ overflow: 'visible' }}
      >
        {/* Grid Lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((p, i) => {
           const y = svgHeight - padding - (p * (svgHeight - padding*2));
           return (
             <g key={i}>
               <line 
                 x1={padding} 
                 y1={y} 
                 x2={svgWidth - padding} 
                 y2={y} 
                 stroke="#e5e7eb" 
                 strokeWidth="1" 
                 strokeDasharray="4"
               />
               <text x={padding - 10} y={y + 4} textAnchor="end" fontSize="12" fill="#9ca3af">
                 ${Math.round(p * maxValue / 1000)}k
               </text>
             </g>
           );
        })}

        {/* Area Gradient */}
        <defs>
          <linearGradient id="gradientRevenue" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
          </linearGradient>
        </defs>
        
        {/* Fill Area (Closed path) */}
        <path
          d={`M${padding},${svgHeight-padding} L${points.split(' ')[0]} ${points.replace(/,/g, ',')} L${svgWidth-padding},${svgHeight-padding} Z`}
          fill="url(#gradientRevenue)"
          stroke="none"
        />

        {/* Line */}
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="3"
          points={points}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points & Labels */}
        {data.map((d, i) => {
           const x = padding + (i / (data.length - 1)) * (svgWidth - padding * 2);
           const y = svgHeight - padding - ((d.value / maxValue) * (svgHeight - padding * 2));
           
           return (
             <g key={i} className="chart-point Group">
               <circle cx={x} cy={y} r="6" fill="white" stroke="#10b981" strokeWidth="2" />
               
               {/* Label (Day) */}
               <text x={x} y={svgHeight - 10} textAnchor="middle" fontSize="12" fill="#6b7280" fontWeight="500">
                 {d.label}
               </text>
               
               {/* Value Tooltip (Static for now) */}
               <text x={x} y={y - 12} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#047857">
                 ${d.value}
               </text>
             </g>
           );
        })}
      </svg>
    </div>
  );
}

/**
 * Simple SVG Bar Chart for Activity
 */
export function JobActivityChart({ data, width = '100%', height = 200 }) {
   const padding = 30;
   const svgWidth = 600;
   const svgHeight = 250;
   const maxValue = Math.max(...data.map(d => d.value)) * 1.2;
   const barWidth = 40;
   const gap = (svgWidth - (padding * 2) - (data.length * barWidth)) / (data.length - 1);

   return (
    <div className="chart-container" style={{ width: '100%', height: 'auto', minHeight: height }}>
      <svg 
        viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
        className="w-full h-full"
        preserveAspectRatio="xMidYMid meet"
      >
         {data.map((d, i) => {
           const x = padding + (i * (barWidth + gap));
           const barH = (d.value / maxValue) * (svgHeight - padding * 2);
           const y = svgHeight - padding - barH;
           
           return (
             <g key={i} className="chart-bar-group">
               {/* Bar */}
               <rect 
                 x={x} 
                 y={y} 
                 width={barWidth} 
                 height={barH} 
                 rx="4" 
                 fill="#3b82f6"
                 opacity="0.9"
               >
                 <animate attributeName="height" from="0" to={barH} dur="0.8s" fill="freeze" calcMode="spline" keySplines="0.4 0 0.2 1" />
                 <animate attributeName="y" from={svgHeight-padding} to={y} dur="0.8s" fill="freeze" calcMode="spline" keySplines="0.4 0 0.2 1" />
               </rect>
               
               {/* Label */}
               <text x={x + barWidth/2} y={svgHeight - 10} textAnchor="middle" fontSize="12" fill="#6b7280">{d.label}</text>
               
               {/* Value */}
               <text x={x + barWidth/2} y={y - 5} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1e40af">{d.value}</text>
             </g>
           );
         })}
      </svg>
    </div>
   );
}

/**
 * Horizontal Bar Chart for Stock Levels
 * Visualization for Inventory Page
 */
export function StockLevelChart({ data, width = '100%', height = 300 }) {
   // Dynamic sizing based on row count
   const rowHeight = 50;
   const padding = { top: 20, right: 60, bottom: 20, left: 140 }; 
   const svgWidth = 600;
   const contentHeight = data.length * rowHeight;
   const svgHeight = contentHeight + padding.top + padding.bottom;

   const maxValue = Math.max(50, ...data.map(d => d.value)) * 1.2;

   return (
    <div className="chart-container" style={{ width: '100%', height: 'auto', maxHeight: '400px', overflowY: 'auto', overflowX: 'hidden' }}>
      <svg 
        viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
        className="w-full"
        preserveAspectRatio="xMidYMid meet"
        style={{ minHeight: svgHeight }}
      >
         {data.map((d, i) => {
           const y = padding.top + (i * rowHeight);
           const barMaxWidth = svgWidth - padding.left - padding.right;
           const barW = (d.value / maxValue) * barMaxWidth;
           
           // Color logic: Red if low, Green if good
           const isLow = d.value <= (d.min || 10);
           const barColor = isLow ? '#ef4444' : '#10b981';
           
           return (
             <g key={i} className="chart-bar-group">
               {/* Label */}
               <text 
                 x={padding.left - 15} 
                 y={y + 25} 
                 textAnchor="end" 
                 fontSize="13" 
                 fill="#374151" 
                 fontWeight="600"
                 dominantBaseline="middle"
               >
                 {d.label}
               </text>
               
               {/* Background Track */}
               <rect 
                 x={padding.left} 
                 y={y + 10} 
                 width={barMaxWidth} 
                 height="30" 
                 rx="6" 
                 fill="#f3f4f6"
               />

               {/* Value Bar */}
               <rect 
                 x={padding.left} 
                 y={y + 10} 
                 width={barW} 
                 height="30" 
                 rx="6" 
                 fill={barColor}
               >
                 <animate attributeName="width" from="0" to={barW} dur="1s" fill="freeze" calcMode="spline" keySplines="0.4 0 0.2 1" />
               </rect>
               
               {/* Value Label */}
               <text 
                 x={padding.left + barW + 10} 
                 y={y + 25} 
                 fontSize="12" 
                 fontWeight="bold" 
                 fill={isLow ? '#ef4444' : '#059669'}
                 dominantBaseline="middle"
               >
                 {d.value}
               </text>
             </g>
           );
         })}
      </svg>
    </div>
   );
}
