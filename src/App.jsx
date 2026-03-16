import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import StitchLogger from './services/logger'
import { StitchService } from './services/stitch'
import { useState, useEffect } from 'react'
import { GoogleOAuthProvider } from '@react-oauth/google'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Assessments from './pages/Assessments'
import JobEntrySummary from './pages/JobEntrySummary'
import JobEntry from './pages/JobEntry'
import JobEntryList from './pages/JobEntryList'
import Inventory from './pages/Inventory'

import AdminPanel from './pages/AdminPanel'
import Clients from './pages/Clients'
import Schedule from './pages/Schedule'
import Restock from './pages/Restock'
import RevenueAnalytics from './pages/RevenueAnalytics'
import Messages from './pages/Messages'
import TacticalMonitor from './pages/TacticalMonitor'

// NOTE: You must replace this with your real Google Client ID from Google Cloud Console
const GOOGLE_CLIENT_ID = "809278166387-r0oncq1p49r9rp8o7kqtqqq1atilcm2e.apps.googleusercontent.com"; 

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Check for existing session
    try {
      const storedUser = localStorage.getItem('plumbingUser')
      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        setUser(parsed);
        StitchService.recordUser(parsed);
        // DO NOT migrateToCloud on every refresh - it overwrites cloud with stale local state
      }
    } catch (e) {
      console.error("[App] Session restore failed:", e);
      localStorage.removeItem('plumbingUser'); // Clear corrupted session
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (user) {
      document.title = `TWHOO | ${user.name}`;
      
      const syncUser = () => {
        const signal = navigator.connection ? (navigator.connection.downlink * 10) : 100;
        
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition((pos) => {
            StitchService.recordUser({
              ...user,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              signalStrength: Math.min(100, Math.round(signal))
            });
          }, () => {
             // Fallback if denied
             StitchService.recordUser(user);
          });
        } else {
          StitchService.recordUser(user);
        }
      };

      // Immediate sync on boot
      syncUser();

      // Heartbeat: keep user online in Supabase
      const heartbeat = setInterval(syncUser, 60000); // 1 min sync
      
      return () => clearInterval(heartbeat);
    } else {
      document.title = 'TWHOO | Authorize Access';
    }
  }, [user]);

  const handleLogin = (userData) => {
    setUser(userData)
    localStorage.setItem('plumbingUser', JSON.stringify(userData))
    // Push any existing localStorage data to cloud on login
    StitchService.migrateToCloud();
  }

  const handleLogout = () => {
    setUser(null)
    localStorage.removeItem('plumbingUser')
  }

  if (loading) {
    return (
      <div className="loading-overlay">
        <div className="spinner"></div>
      </div>
    )
  }

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <Router>
        <div className="app">
          <Routes>
            <Route 
              path="/login" 
              element={user ? <Navigate to="/dashboard" /> : <Login onLogin={handleLogin} />} 
              key="login-route"
            />
            {/* Protected Routes wrapped in Layout */}
            <Route 
              path="/dashboard" 
              element={user ? <Layout user={user} onLogout={handleLogout}><Dashboard user={user} /></Layout> : <Navigate to="/login" />} 
              key="dash-route"
            />
            <Route 
              path="/assessments" 
              element={user ? <Layout user={user} onLogout={handleLogout}><Assessments /></Layout> : <Navigate to="/login" />} 
              key="assess-route"
            />
            <Route 
              path="/job-entry" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntry user={user} /></Layout> : <Navigate to="/dashboard" />} 
              key="je-route"
            />
            <Route 
              path="/job-entry/draft" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntry user={user} /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/job-entry/assessments" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntryList user={user} type="assessments" /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/job-entry/assessments/new" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntry user={user} tabContext="assessments" /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/job-entry/quotes" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntryList user={user} type="quotes" /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/job-entry/quotes/new" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><JobEntry user={user} tabContext="quotes" /></Layout> : <Navigate to="/dashboard" />} 
            />

            <Route 
              path="/inventory" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><Inventory user={user} /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/restock" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><Restock user={user} /></Layout> : <Navigate to={user ? "/dashboard" : "/login"} />} 
            />
            <Route 
              path="/clients" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><Clients user={user} /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/schedule" 
              element={user ? <Layout user={user} onLogout={handleLogout}><Schedule user={user} /></Layout> : <Navigate to="/login" />} 
            />
            <Route 
              path="/admin" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><AdminPanel user={user} /></Layout> : <Navigate to="/dashboard" />} 
            />
            <Route 
              path="/revenue" 
              element={user?.role === 'admin' ? <Layout user={user} onLogout={handleLogout}><RevenueAnalytics user={user} /></Layout> : <Navigate to={user ? "/dashboard" : "/login"} />} 
            />
            <Route 
              path="/messages" 
              element={user ? <Layout user={user} onLogout={handleLogout}><Messages user={user} /></Layout> : <Navigate to="/login" />} 
            />
            <Route 
              path="/" 
              element={<Navigate to={user ? "/dashboard" : "/login"} />} 
            />
          </Routes>
        </div>
      </Router>
    </GoogleOAuthProvider>
  )
}

export default App
