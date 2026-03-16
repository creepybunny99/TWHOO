import { useState } from 'react'
import { GoogleLogin } from '@react-oauth/google'
import { jwtDecode } from 'jwt-decode'
import { StitchService } from '../services/stitch'
import './Login.css'
import { AnimatedGear, AnimatedShield, AnimatedFlow, AnimatedPulse } from '../components/AnimatedSVGs'

function Login({ onLogin }) {
  const [loading, setLoading] = useState(false)
  const [formEmail, setFormEmail] = useState('')
  const [formPassword, setFormPassword] = useState('')
  // Add role selection for Google Login - defaults to last used or 'field'
  const [googleRole, setGoogleRole] = useState(localStorage.getItem('preferredGoogleRole') || 'field')

  // Known user name lookup by email
  const KNOWN_USERS = {
    'nikolai.gilkeson@gmail.com': { name: 'Nikolai Gilkeson', id: 'nikolai-gilkeson' },
    'nikolaithegr8@gmail.com':    { name: 'Nikolai Gilkeson', id: 'nikolai-gilkeson' },
  };

  // Standard Form Submit (Enables Browser Autocomplete/Save)
  const handleFormSubmit = (e) => {
    e.preventDefault();
    setLoading(true);

    const emailLower = formEmail.trim().toLowerCase();
    const adminList = StitchService.getAdminEmails().map(e => e.toLowerCase());
    const isAdminEmail = adminList.includes(emailLower);

    // Auto-elevate to admin if email is on the admin whitelist
    const effectiveRole = isAdminEmail ? 'admin' : googleRole;

    const knownUser = KNOWN_USERS[emailLower];
    const displayName = knownUser?.name || (effectiveRole === 'admin' ? 'Admin' : 'Field Technician');
    const userId      = knownUser?.id  || (effectiveRole === 'admin' ? `admin-${Date.now()}` : `field-${Date.now()}`);

    setTimeout(() => {
      const userData = {
        id: userId,
        name: displayName,
        email: formEmail.trim(),
        role: effectiveRole,
        lastLogin: new Date().toISOString()
      };

      onLogin(userData);
      setLoading(false);
    }, 1200);
  };

  const onSuccess = async (credentialResponse) => {
    setLoading(true);
    console.log("[Login] Google Auth triggered. Credential received.");
    try {
      if (!credentialResponse.credential) {
        throw new Error("No credential received from Google");
      }
      
      const decoded = jwtDecode(credentialResponse.credential);
      console.log("[Login] Decoded Identity:", decoded.email);
      
      // Assign the role selected by the user
      let userRole = googleRole;
      const adminList = StitchService.getAdminEmails().map(e => e.toLowerCase());
      const isAuthorizedAdmin = adminList.includes((decoded.email || '').toLowerCase());

      console.log("[Login] Target Role:", userRole, "| Is Authorized Admin:", isAuthorizedAdmin);

      if (userRole === 'admin' && !isAuthorizedAdmin) {
          console.warn("[Login] Admin authorization failed for:", decoded.email);
          userRole = 'field';
          alert(`Access Restricted: "${decoded.email}" is not on the Admin White-list. Logged in as Field Tech.`);
      } else if (isAuthorizedAdmin) {
          // If they are an admin, always give them admin if they want it, 
          // but respect if they chose field for testing.
          console.log("[Login] Admin identity verified.");
      }
      
      const googleUser = {
        id: decoded.sub,
        name: decoded.name,
        email: decoded.email,
        profilePicture: decoded.picture,
        role: userRole,
        lastLogin: new Date().toISOString()
      };
      
      try {
        const recordResult = await StitchService.recordUser(googleUser);
        if (recordResult?.banned) {
          alert("SECURITY ALERT: This account has been deactivated by fleet command.");
          setLoading(false);
          return;
        }
      } catch (svcErr) {
        console.error("[Login] Service sync error (continuing with local session):", svcErr);
        // Don't block login if Supabase/Sync fails
      }

      console.log("[Login] Finalizing session for:", googleUser.name, "as", googleUser.role);
      onLogin(googleUser);
    } catch (error) {
      console.error("[Login] CRITICAL AUTH ERROR:", error);
      alert(`Authorization Failed: ${error.message || "Unknown error"}. Please try again or contact support.`);
    } finally {
      setLoading(false);
    }
  };

  const onError = () => {
    console.log('Login Failed');
    alert("Google Login Failed. Please try again or use the standard form.");
  };


  return (
    <div className="login-page">
      <div className="login-container">
        
        {/* LEFT SIDE - HERO */}
        <div className="login-hero-section">
          <img 
            alt="Modern Tankless Water Heater Installation" 
            className="hero-image" 
            src="https://images.unsplash.com/photo-1542013936693-884638332954?q=80&w=1200&auto=format&fit=crop"
          />
          <div className="hero-overlay"></div>
          <div className="hero-border"></div>
          
          <div className="hero-content">
            <div>
              <div className="hero-line"></div>
              <span className="hero-badge animate-enter">
                Internal Network v4.0
              </span>
              <h1 className="hero-title animate-enter" style={{ animationDelay: '0.1s' }}>
                TWHOO<br/>
                <span className="hero-subtitle">Operational Hub.</span>
              </h1>
              <p className="hero-description animate-enter" style={{ animationDelay: '0.2s' }}>
                Advanced fleet intelligence and supply chain neutralization for the 21st century plumber.
              </p>
            </div>
            
            <div className="hero-features animate-enter" style={{ animationDelay: '0.3s' }}>
              <div className="feature-item">
                <AnimatedShield size={40} color="var(--brand-lime)" />
                <span className="feature-text">Secure Access</span>
              </div>
              <div className="feature-item">
                <AnimatedPulse size={40} color="var(--brand-lime)" />
                <span className="feature-text">Real-time Sync</span>
              </div>
              <div className="feature-item">
                <AnimatedGear size={40} color="var(--brand-lime)" />
                <span className="feature-text">AI Automation</span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT SIDE - FORM */}
        <div className="login-form-section">
          <div className="form-wrapper animate-enter" style={{ animationDelay: '0.4s' }}>
            <div className="glass-card-login">
              <div className="card-content">
                <div className="brand-header">
                  <div style={{ marginBottom: '16px' }}>
                    <AnimatedFlow size={48} color="var(--brand-lime-hover)" />
                  </div>
                  <h1 className="brand-title">TWHOO</h1>
                  <p className="brand-subtitle">Tankless Water Heaters of Orlando</p>
                  <div className="brand-badge">
                    <span>Precision Framework</span>
                  </div>
                </div>

                {/* Global Role Selector */}
                <div className="system-role-entry" style={{ marginBottom: '24px' }}>
                  <p className="entry-label">TARGET ACCESS LEVEL</p>
                  <div className="google-role-selector">
                    <button 
                      type="button"
                      className={`role-select-item ${googleRole === 'field' ? 'active' : ''}`}
                      onClick={() => setGoogleRole('field')}
                      style={{ border: googleRole === 'field' ? '2px solid var(--brand-lime)' : '1px solid var(--border-color)', backgroundColor: googleRole === 'field' ? 'rgba(190, 242, 100, 0.1)' : 'transparent' }}
                    >
                      <span className="material-symbols-outlined" style={{ color: googleRole === 'field' ? 'var(--brand-lime-hover)' : 'inherit' }}>engineering</span>
                      <span style={{ fontWeight: googleRole === 'field' ? '900' : '500' }}>FIELD TECH</span>
                    </button>
                    <button 
                      type="button"
                      className={`role-select-item ${googleRole === 'admin' ? 'active' : ''}`}
                      onClick={() => setGoogleRole('admin')}
                      style={{ border: googleRole === 'admin' ? '2px solid var(--brand-lime)' : '1px solid var(--border-color)', backgroundColor: googleRole === 'admin' ? 'rgba(190, 242, 100, 0.1)' : 'transparent' }}
                    >
                      <span className="material-symbols-outlined" style={{ color: googleRole === 'admin' ? 'var(--brand-lime-hover)' : 'inherit' }}>admin_panel_settings</span>
                      <span style={{ fontWeight: googleRole === 'admin' ? '900' : '500' }}>ADMIN</span>
                    </button>
                  </div>
                </div>

                {/* Dev Bypass (Localhost Only) */}
                {window.location.hostname === 'localhost' && (
                  <div style={{ marginBottom: '24px' }}>
                    <button 
                      type="button" 
                      className="btn-login-submit" 
                      style={{ background: 'var(--brand-lime)', color: '#000', fontWeight: '900', border: 'none', transform: 'scale(1.02)' }}
                      onClick={() => {
                        const devUser = {
                          id: 'dev-admin',
                          name: 'DEV ADMIN',
                          email: 'nikolai.gilkeson@gmail.com',
                          role: googleRole,
                          lastLogin: new Date().toISOString()
                        };
                        onLogin(devUser);
                      }}
                    >
                      🚀 FORCE SYSTEM ENTRY (DEV)
                    </button>
                    <p style={{ fontSize: '0.65rem', color: 'var(--brand-lime)', textAlign: 'center', marginTop: '8px', fontWeight: 'bold' }}>
                      LOCALHOST BYPASS: LOGS IN AS {googleRole.toUpperCase()}
                    </p>
                  </div>
                )}

                <div className="login-methods">
                  {/* Real Credentials Form */}
                  <form className="login-form" onSubmit={handleFormSubmit}>
                    <div className="login-input-group">
                      <label>Terminal Email</label>
                      <input 
                        type="email" 
                        name="email"
                        className="login-input" 
                        placeholder="nikolai.gilkeson@gmail.com"
                        required 
                        autoComplete="username"
                        value={formEmail}
                        onChange={e => setFormEmail(e.target.value)}
                      />
                    </div>
                    <div className="login-input-group">
                      <label>Security Key</label>
                      <input 
                        type="password" 
                        name="password"
                        className="login-input" 
                        placeholder="••••••••"
                        required 
                        autoComplete="current-password"
                        value={formPassword}
                        onChange={e => setFormPassword(e.target.value)}
                      />
                      <p style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', margin: '6px 0 0', opacity: 0.7 }}>
                        Bypass mode: Any key accepted.
                      </p>
                    </div>
                    <button type="submit" className="btn-login-submit" disabled={loading}>
                      {loading ? 'Authorizing...' : `LOG IN AS ${googleRole.toUpperCase()}`}
                    </button>
                  </form>

                  <div className="divider">
                    <div className="divider-line"></div>
                    <span className="divider-text">Cloud Authentication</span>
                    <div className="divider-line"></div>
                  </div>

                  <div className="google-auth-wrapper">
                    <div className="google-auth-container" style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
                      <GoogleLogin
                        onSuccess={onSuccess}
                        onError={onError}
                        theme="filled_black"
                        shape="pill"
                        text="continue_with"
                        width="100%"
                      />
                    </div>
                  </div>

                </div>
              </div>
              
              <div className="security-footer">
                <div className="security-badge">
                  <AnimatedPulse size={12} color="#10b981" />
                  <p className="security-text">Neural Encryption Active</p>
                </div>
                <p className="security-subtext">
                  Unauthorized ingress attempts are logged and reported to fleet command.
                </p>
                <div style={{ marginTop: '1.5rem', opacity: 0.4 }}>
                  <button 
                    onClick={() => { if(confirm('Clear all local data and reset system?')) { localStorage.clear(); window.location.reload(); } }}
                    style={{ background: 'none', border: 'none', color: 'inherit', fontSize: '9px', cursor: 'pointer', textDecoration: 'underline', textTransform: 'uppercase', letterSpacing: '0.1em' }}
                  >
                    System Reset / Clear Cache
                  </button>
                </div>
              </div>
            </div>

            <div className="page-footer">
              <p>© 2024 TWHOO • Plumbing Excellence</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
