import { Link, useLocation } from 'react-router-dom'
import './Header.css'

function Header({ user, onLogout }) {
  const location = useLocation()

  return (
    <header className="header">
      <div className="header-container">
        <div className="header-brand">
          <div className="logo-placeholder">
            {/* COMPANY LOGO GOES HERE */}
            <span className="logo-text">TWHOO</span>
          </div>
          <div className="brand-info">
            <h1 className="company-name">Tankless Water Heaters of Orlando</h1>
            <p className="license-number">CFC1432448 • Licensed & Insured</p>
          </div>
        </div>

        <nav className="header-nav">
          <Link 
            to="/dashboard" 
            className={`nav-link ${location.pathname === '/dashboard' ? 'active' : ''}`}
          >
            📊 Dashboard
          </Link>
          <Link 
            to="/schedule" 
            className={`nav-link ${location.pathname === '/schedule' ? 'active' : ''}`}
          >
            📅 Schedule
          </Link>
          <Link 
            to="/clients" 
            className={`nav-link ${location.pathname === '/clients' ? 'active' : ''}`}
          >
            👥 Clients
          </Link>
          {user?.role === 'field' && (
            <Link 
              to="/job-entry" 
              className={`nav-link ${location.pathname === '/job-entry' ? 'active' : ''}`}
            >
              📝 Job Entry
            </Link>
          )}
          <Link 
            to="/inventory" 
            className={`nav-link ${location.pathname === '/inventory' ? 'active' : ''}`}
          >
            📦 Inventory
          </Link>
        </nav>

        <div className="header-user">
          <div className="user-info">
            <span className="user-name">{user?.name}</span>
            <span className="user-role">{user?.role === 'admin' ? 'Administrator' : 'Field Tech'}</span>
          </div>
          <button onClick={onLogout} className="btn-logout">
            Logout
          </button>
        </div>
      </div>
    </header>
  )
}

export default Header
