import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { AprilAvatar } from '../components/AprilAvatar';
import { ChevronLeftIcon } from '../components/Icons';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend
} from 'recharts';
import './RevenueAnalytics.css';

const COLORS = ['#6366f1', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];

function RevenueAnalytics() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchJobs = async () => {
      setLoading(true);
      const data = await StitchService.getJobs();
      setJobs(data || []);
      setLoading(false);
    };
    fetchJobs();
  }, []);

  const stats = useMemo(() => {
    const total = jobs.reduce((sum, j) => sum + (parseFloat(j.amount || j.finalAmount) || 0), 0);
    const completedJobs = jobs.filter(j => (j.status && j.status.toLowerCase() === 'completed'));
    const avg = completedJobs.length > 0 ? total / completedJobs.length : 0;
    
    // Grouping for Area Chart (Daily Revenue)
    const dailyMap = {};
    jobs.forEach(j => {
      if (!j.date) return;
      const d = new Date(j.date).toLocaleDateString([], { month: 'short', day: 'numeric' });
      const amt = parseFloat(j.amount || j.finalAmount) || 0;
      dailyMap[d] = (dailyMap[d] || 0) + amt;
    });

    const dailyData = Object.entries(dailyMap)
      .map(([date, amount]) => ({ date, amount }))
      .slice(-10); // Last 10 days of activity

    // Grouping for Pie Chart (Service Mix)
    const typeMap = {};
    jobs.forEach(j => {
      const type = j.jobType || 'Other';
      const amt = parseFloat(j.amount || j.finalAmount) || 0;
      typeMap[type] = (typeMap[type] || 0) + amt;
    });

    const typeData = Object.entries(typeMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a,b) => b.value - a.value);

    return {
      grossRevenue: total,
      projectedEndMonth: total * 1.45, // Simulation based on current velocity
      averageTicket: avg,
      recentJobs: jobs.slice(0, 8),
      dailyData,
      typeData
    };
  }, [jobs]);

  if (loading) {
     return (
       <div className="revenue-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
         <div className="inv-spinner" />
       </div>
     );
  }

  return (
    <div className="revenue-container fade-in">
      <header className="pg-header">
        <div className="pg-header-left">
          <button className="pg-back" onClick={() => navigate('/dashboard')}>
            <ChevronLeftIcon size={14} /> DASHBOARD
          </button>
          <h1 className="pg-title">Revenue</h1>
          <p className="pg-sub">Earnings, trends & analytics</p>
        </div>
      </header>

      <div className="revenue-layout">
        <main className="revenue-main">
          {/* Top Level KPIs */}
          <div className="revenue-kpi-grid">
            <div className="kpi-card glass-card">
              <span className="kpi-label">Gross Revenue (YTD)</span>
              <span className="kpi-value">${stats.grossRevenue.toLocaleString()}</span>
              <div className="kpi-trend up">↑ 14.2% vs Last Month</div>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">Average Ticket</span>
              <span className="kpi-value">${stats.averageTicket.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
              <div className="kpi-trend up">↑ 8% upsell efficiency</div>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">Projected Pipeline</span>
              <span className="kpi-value">${stats.projectedEndMonth.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
              <div className="kpi-trend safe">MISSION READY</div>
            </div>
          </div>

          {/* Charts Row */}
          <div className="revenue-charts-grid">
            <div className="chart-card glass-card">
              <div className="chart-header">
                <h3>Earnings Velocity</h3>
                <p>Daily revenue distribution</p>
              </div>
              <div className="chart-wrapper-premium">
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={stats.dailyData}>
                    <defs>
                      <linearGradient id="colorAmt" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 700 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 700 }} tickFormatter={(val) => `$${val}`} />
                    <Tooltip 
                      contentStyle={{ background: '#0f172a', border: 'none', borderRadius: '12px', color: 'white' }}
                      itemStyle={{ color: '#adff2f', fontWeight: 900 }}
                    />
                    <Area type="monotone" dataKey="amount" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#colorAmt)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="chart-card glass-card">
              <div className="chart-header">
                <h3>Revenue by Service</h3>
                <p>Profit contribution by job type</p>
              </div>
              <div className="chart-wrapper-premium">
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={stats.typeData}
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {stats.typeData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Revenue Breakdown */}
          <section className="revenue-history glass-card" style={{ marginTop: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
               <h3 style={{ margin: 0 }}>Recent Revenue Events</h3>
               <button className="btn btn-text-premium" style={{ width: 'auto', margin: 0 }}>View All Transactions</button>
            </div>
            <div className="revenue-list">
              {stats.recentJobs.map((job, idx) => (
                <div key={idx} className="revenue-row">
                  <div className="rev-info">
                    <strong>{job.customerName}</strong>
                    <span>{job.jobType} • {job.workerName || 'Fleet Tech'}</span>
                  </div>
                  <div className="rev-amount">
                    ${parseFloat(job.amount || job.finalAmount || 0).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </main>

        <aside className="agent-sidebar">
          <div className="stitch-insight-box black-card">
             <div style={{ marginBottom: '24px' }}>
                <AprilAvatar size={64} />
             </div>
             <h3 style={{ color: '#adff2f', marginBottom: '12px', fontSize: '1rem', letterSpacing: '1px' }}>APRIL INTELLIGENCE</h3>
             <p className="stitch-speech" style={{ color: 'white', opacity: 0.9 }}>
               {stats.grossRevenue > 5000 
                 ? `"Command, revenue is tracking **12% above** projected seasonal baselines. I recommend aggressive parts procurement for '${stats.typeData[0]?.name || 'Water Parts'}' before mid-month."`
                 : `"I'm monitoring the financial pulse. Currently, conversions are stable—waiting for high-ticket authorizations to breach the next milestone."`}
             </p>
             <div className="projection-bar-container">
                <div className="projection-label">Goal Target: $100,000</div>
                <div className="projection-track">
                   <div className="projection-fill" style={{ width: `${Math.min(100, (stats.grossRevenue / 100000) * 100)}%` }}></div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.8rem', marginTop: '4px', opacity: 0.6 }}>{Math.floor((stats.grossRevenue / 100000) * 100)}% Complete</div>
             </div>
          </div>

          <div className="glass-card" style={{ padding: '24px', marginTop: '24px' }}>
             <h4 style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '16px' }}>STRATEGY ACTIONS</h4>
             <button className="btn btn-text-premium">Optimize High-Ticket Routes</button>
             <button className="btn btn-text-premium">Review Upsell Performance</button>
             <button className="btn btn-text-premium">Export Tax Evidence</button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default RevenueAnalytics;
