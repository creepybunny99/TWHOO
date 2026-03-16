import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import './Layout.css';

function Layout({ children, user, onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();
  
  const [profileImage, setProfileImage] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isMobileView, setIsMobileView] = useState(window.innerWidth <= 1024);
  const [inventoryExpanded, setInventoryExpanded] = useState(false);
  const [jobEntryExpanded, setJobEntryExpanded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    // If localStorage was left in a broken 'true' state from the old Mission Control
    // build, we reset it to false once. User can re-enable from settings.
    const saved = localStorage.getItem('twhoo_dark_mode');
    const sessionCleaned = sessionStorage.getItem('theme_cleaned');
    if (saved === 'true' && !sessionCleaned) {
      // First load after a potentially broken deploy — start light
      localStorage.setItem('twhoo_dark_mode', 'false');
      sessionStorage.setItem('theme_cleaned', '1');
      return false;
    }
    return saved === 'true';
  });

  // Apply theme class to root
  useEffect(() => {
    if (darkMode) {
      document.body.setAttribute('data-theme', 'dark');
    } else {
      document.body.removeAttribute('data-theme');
    }
  }, [darkMode]);

  localStorage.setItem('twhoo_dark_mode', darkMode);

  useEffect(() => {
    const handleResize = () => setIsMobileView(window.innerWidth <= 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (user) {
      const savedImage = localStorage.getItem(`user_avatar_${user.name}_${user.role}`);
      if (savedImage) setProfileImage(savedImage);
      
      const checkUnread = () => {
        const count = StitchService.getUnreadMessageCount(user.role, user.name);
        setUnreadCount(count);
      };
      
      checkUnread();
      const interval = setInterval(checkUnread, 3000);
      return () => clearInterval(interval);
    }
  }, [user]);

  // Auto-expand menus based on route
  useEffect(() => {
    const p = location.pathname;
    if (p === '/clients' || p.startsWith('/job-entry')) {
      setJobEntryExpanded(true);
    }
    if (p === '/inventory' || p === '/restock') {
      setInventoryExpanded(true);
    }
  }, [location.pathname]);



  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result;
        setProfileImage(base64);
        localStorage.setItem(`user_avatar_${user.name}_${user.role}`, base64);
        StitchService.recordUser({ ...user, profileImage: base64 });
      };
      reader.readAsDataURL(file);
    }
  };

  const menuItems = [
    { title: 'Dashboard',    icon: 'grid_view',           path: '/dashboard',  roles: ['admin', 'field'] },
    { title: 'Messages',     icon: 'forum',               path: '/messages',   roles: ['admin', 'field'], badge: unreadCount },
    { title: 'Schedule',     icon: 'calendar_today',      path: '/schedule',   roles: ['admin', 'field'] },
    { title: 'Job Entry',    icon: 'work',                path: '/job-entry',  roles: ['admin', 'field'], hasSubmenu: true, subkey: 'jobEntry' },
    { title: 'Inventory',    icon: 'inventory_2',         path: '/inventory',  roles: ['admin'],           hasSubmenu: true, subkey: 'inventory' },
    { title: 'System Admin', icon: 'admin_panel_settings',path: '/admin',      roles: ['admin'] },
  ];




  if (!user) return <>{children}</>;

  const visibleMenuItems = menuItems.filter(item => {
    const roleMatch = item.roles.includes(user.role);
    if (!roleMatch) return false;
    if (isMobileView && item.desktopOnly) return false;
    if (!isMobileView && item.mobileOnly) return false;
    return true;
  });
  const bottomTabItems = visibleMenuItems.slice(0, 4);

  return (
    <div className="app-shell">

      {/* ── DESKTOP / TABLET SIDEBAR ── */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="logo-container" onClick={() => navigate('/dashboard')} style={{ cursor: 'pointer' }}>
            <span className="logo-symbol">TW</span>
          </div>
          <div className="header-text">
            <h1 className="header-title" onClick={() => navigate('/dashboard')} style={{ cursor: 'pointer' }}>TWHOO Portal</h1>
            <p className="header-subtitle">CFC1432448 • Plumbing Excellence</p>
          </div>
        </div>

        <div className="sidebar-search-container">
           <div className="global-search-bar">
              <span className="material-symbols-outlined search-icon">search</span>
              <input 
                type="text" 
                placeholder="Intelligence Search..." 
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = e.target.value.toLowerCase();
                    if (val.includes('inv') || val.includes('stock')) navigate('/inventory');
                    else if (val.includes('job') || val.includes('sched')) navigate('/schedule');
                    else navigate('/schedule', { state: { search: e.target.value } });
                  }
                }}
              />
           </div>
        </div>
        
        <nav className="sidebar-nav">
          {/* Quick Role Context Switcher if Authorized */}
          {StitchService.getAdminEmails().map(e => e.toLowerCase()).includes(user.email?.toLowerCase()) && (
            <div style={{ display: 'flex', gap: '8px', padding: '0.25rem 0.5rem 1rem', borderBottom: '1px solid rgba(0,0,0,0.05)', marginBottom: '1rem' }}>
              <button 
                onClick={() => {
                  const newUser = { ...user, role: 'admin' };
                  localStorage.setItem('plumbingUser', JSON.stringify(newUser));
                  window.location.reload(); // Force refresh to re-init all contexts
                }}
                style={{ 
                  flex: 1, padding: '8px', borderRadius: '8px', fontSize: '10px', fontWeight: 900, 
                  background: user.role === 'admin' ? 'var(--brand-lime)' : '#f1f5f9',
                  border: user.role === 'admin' ? 'none' : '1px solid #e2e8f0',
                  color: '#111827', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>admin_panel_settings</span>
                ADMIN
              </button>
              <button 
                onClick={() => {
                  const newUser = { ...user, role: 'field' };
                  localStorage.setItem('plumbingUser', JSON.stringify(newUser));
                  window.location.reload();
                }}
                style={{ 
                  flex: 1, padding: '8px', borderRadius: '8px', fontSize: '10px', fontWeight: 900, 
                  background: user.role === 'field' ? 'var(--brand-lime)' : '#f1f5f9',
                  border: user.role === 'field' ? 'none' : '1px solid #e2e8f0',
                  color: '#111827', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>engineering</span>
                FIELD
              </button>
            </div>
          )}
          {visibleMenuItems.map((item) => {
            const isInventory = item.subkey === 'inventory';
            const isJobEntry = item.subkey === 'jobEntry';
            const isActive = location.pathname.startsWith(item.path);
            
            const isExpanded = isInventory ? inventoryExpanded : (isJobEntry ? jobEntryExpanded : false);

            return (
              <div key={item.path} style={{ display: 'flex', flexDirection: 'column' }}>
                <button
                  className={`nav-item nav-main-category ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    if (isInventory) {
                      setInventoryExpanded(prev => !prev);
                    } else if (isJobEntry) {
                      setJobEntryExpanded(prev => !prev);
                    } else {
                      navigate(item.path);
                    }
                  }}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="icon-box">
                      <span className="material-symbols-outlined">{item.icon}</span>
                      {item.badge && <span className="nav-badge-pulse"></span>}
                    </div>
                    <span className="nav-label">{item.title}</span>
                  </div>
                  {item.hasSubmenu && (
                    <span 
                      className="material-symbols-outlined" 
                      style={{ 
                        fontSize: '18px', 
                        opacity: 0.5, 
                        transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s',
                        marginRight: '12px'
                      }}
                    >
                      expand_more
                    </span>
                  )}
                </button>
                
                {item.hasSubmenu && isExpanded && (
                  <div className="submenu-container">
                    {isInventory && (
                      <>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname === '/inventory' ? 'active' : ''}`} 
                          onClick={() => navigate('/inventory')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">warehouse</span>
                          </div>
                          <span className="nav-label">Warehouse</span>
                        </button>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname === '/restock' ? 'active' : ''}`} 
                          onClick={() => navigate('/restock')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">local_shipping</span>
                          </div>
                          <span className="nav-label">Restock</span>
                        </button>
                      </>
                    )}
                    {isJobEntry && (
                      <>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname === '/clients' ? 'active' : ''}`} 
                          onClick={() => navigate('/clients')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">group</span>
                          </div>
                          <span className="nav-label">Clients</span>
                        </button>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname.startsWith('/job-entry/assessments') ? 'active' : ''}`} 
                          onClick={() => navigate('/job-entry/assessments')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">fact_check</span>
                          </div>
                          <span className="nav-label">Assessments</span>
                        </button>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname.startsWith('/job-entry/quotes') ? 'active' : ''}`} 
                          onClick={() => navigate('/job-entry/quotes')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">request_quote</span>
                          </div>
                          <span className="nav-label">Quotes</span>
                        </button>
                        <button 
                          className={`nav-item nav-submenu-item ${location.pathname.startsWith('/job-entry/draft') ? 'active' : ''}`} 
                          onClick={() => navigate('/job-entry/draft')}
                        >
                          <div className="icon-box sub-icon">
                            <span className="material-symbols-outlined">list_alt</span>
                          </div>
                          <span className="nav-label">Dispatch</span>
                        </button>
                      </>
                    )}
                  </div>

                )}
              </div>
            );
          })}

        </nav>

        <div className="sidebar-footer">
          <div style={{ position: 'relative' }}>
            <div className="user-profile-card">
              <input type="file" id="profile-upload" accept="image/*" style={{ display: 'none' }} onChange={handleImageUpload} />
              <div className="avatar-wrapper" onClick={() => document.getElementById('profile-upload').click()} title="Click to change photo" style={{ cursor: 'pointer' }}>
                {profileImage ? <img src={profileImage} alt={user.name} className="profile-img" /> : <div className="profile-initial">{user.name.charAt(0)}</div>}
              </div>
              <div className="user-profile-details">
                <span className="profile-name">{user.name}</span>
                <span className="profile-role">{user.role}</span>
              </div>
              <button
                className="settings-gear-btn"
                onClick={(e) => { e.stopPropagation(); setShowSettings(p => !p); }}
                title="Settings"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>settings</span>
              </button>
            </div>

            {showSettings && (
              <div className="settings-popover" onClick={e => e.stopPropagation()}>
                <div className="settings-popover-header">
                  <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>tune</span>
                  <span>Settings</span>
                </div>
                <div className="settings-row">
                  <div className="settings-row-left">
                    <span className="material-symbols-outlined" style={{ fontSize: '16px', color: darkMode ? '#bef264' : '#64748b' }}>
                      {darkMode ? 'dark_mode' : 'light_mode'}
                    </span>
                    <div>
                      <div className="settings-row-title">Dark Mode</div>
                      <div className="settings-row-sub">{darkMode ? 'On' : 'Off'}</div>
                    </div>
                  </div>
                  <button
                    className={`dark-toggle ${darkMode ? 'active' : ''}`}
                    onClick={() => setDarkMode(p => !p)}
                    aria-label="Toggle dark mode"
                  >
                    <span className="dark-toggle-thumb" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <button className="btn-sidebar-action" onClick={onLogout}>
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>logout</span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
      
      {/* ── MAIN CONTENT AREA ── */}
      <main className={`main-content-layout ${location.pathname === '/schedule' ? 'schedule-layout' : ''} ${location.pathname === '/messages' ? 'messages-layout-container' : ''}`}>
        <div className="page-content">
          {children}
        </div>
      </main>

      {/* Decorative Gradients */}
      <div style={{ position: 'fixed', top: 0, right: 0, width: '500px', height: '500px', background: 'rgba(190, 242, 100, 0.05)', borderRadius: '50%', filter: 'blur(120px)', zIndex: -1, pointerEvents: 'none' }}></div>
      <div style={{ position: 'fixed', bottom: 0, left: 0, width: '300px', height: '300px', background: 'rgba(190, 242, 100, 0.1)', borderRadius: '50%', filter: 'blur(100px)', zIndex: -1, pointerEvents: 'none' }}></div>
    </div>
  );
}

export default Layout;
