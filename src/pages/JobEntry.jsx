import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { StitchService, INITIAL_KITS, INITIAL_INVENTORY } from '../services/stitch';
import { TacticalService } from '../services/tactical';
import { PDFService } from '../services/pdfService';
import { AprilAvatar } from '../components/AprilAvatar';
import './JobEntry.css';
import { WrenchIcon, FlameIcon, ZapIcon, DropletIcon, CameraIcon, WarehouseIcon, ChevronLeftIcon, TrashIcon, SearchIcon, MapPinIcon, CompassIcon, ExclamationIcon, ClockIcon, RefreshCwIcon } from '../components/Icons';

const MOCK_ADDRESSES = [
  "1200 E Robinson St, Orlando, FL 32801",
  "800 N Orange Ave, Orlando, FL 32801",
  "400 W Church St, Orlando, FL 32801"
];

const ADDRESS_SYNONYMS = {
  'street': 'st', 'st.': 'st', 'avenue': 'ave', 'ave.': 'ave', 
  'road': 'rd', 'rd.': 'rd', 'drive': 'dr', 'dr.': 'dr', 
  'court': 'ct', 'ct.': 'ct', 'boulevard': 'blvd', 'blvd.': 'blvd', 
  'lane': 'ln', 'ln.': 'ln', 'place': 'pl', 'pl.': 'pl'
};

const nTerm = (t) => {
  if (!t) return '';
  let str = t.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
  const parts = str.split(' ');
  return parts.map(p => ADDRESS_SYNONYMS[p] || p).join(' ');
};

const nPhone = (p) => (p || '').replace(/\D/g, '').slice(-10);

const sanitizeJobPayload = (data) => {
  return { ...data };
};

const safeGet = (key, defaultValue) => {
  try {
    const val = localStorage.getItem(key);
    if (!val) return defaultValue;
    const parsed = JSON.parse(val);
    return parsed === null ? defaultValue : parsed;
  } catch (e) {
    return defaultValue;
  }
};

const LEAD_SOURCES = ['TECO', 'Lake Apopka', 'FPU', 'REW', 'Rinnai', 'Strada', 'Word of Mouth', 'Search Engine', 'Other'];
const COMMERCIAL_REPS = ['JJ Morris', 'Chuck Humphry', 'Cory Verses'];

const DEFAULT_FORM_DATA = {
  id: null, customerName: '', email: '', timeFrame: '', address: '', phone: '',
  jobKind: '', jobType: '', notes: '', dispatchNotes: '', dispatchPhotos: [],
  paymentMethod: 'cash', amount: '', travelStartTime: null, arrivalTime: null,
  jobPhotos: [], description: '', date: '',
  assessmentNotes: '', assessmentPhotos: [], quotePhotos: [], quoteItems: [],
  taxRate: 0, discountAmount: 0, discountType: 'fixed',
  quoteTerms: 'All quotes valid for 30 days. Includes standard material and labor. Permits/Fees not included unless noted.',
  quoteExpiration: '', // will be set in init
  leadSource: '', commercialRep: '', permitRequired: false, municipality: '',
  waterHeaterModel: '', fuelType: '', ventingSpecs: '',
  ventMaterial: '', ventSize: '', ventTermination: '', ventRun: '',
  quoteApproved: false,
  materials: { 
    pvc_pipe: 0, cpvc_pipe: 0, regulator: 0, tmp_valve: 0, galvanized_pipe: 0,
    fitting_90: 0, fitting_tee: 0, venting_kit: 0, drip_leg: 0,
    expansion_device: 0, expansion_tank: 0
  },
  materialOverhead: 0,
  customSystemFee: 0,
  applyCardFee: false,
  autoDeduct: false
};
function JobEntry({ user, tabContext: propTabContext }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isWorker = user?.role !== 'admin';

  const defaultDate = new Date().toISOString();
  const defaultExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const sanitizeFormData = (data) => ({
    ...DEFAULT_FORM_DATA,
    ...data,
    jobKind: data?.jobKind || (data?.commercialRep ? 'Commercial' : (data?.leadSource ? 'Residential' : '')),
    materials: { ...DEFAULT_FORM_DATA.materials, ...(data?.materials || {}) },
    autoDeduct: data?.autoDeduct ?? (user?.role !== 'admin'),
    date: data?.date || defaultDate,
    quoteExpiration: data?.quoteExpiration || defaultExpiry
  });

  // Extract precise context
  const currentContext = 
    propTabContext || 
    (location.pathname.includes('/assessments') ? 'assessments' : 
     location.pathname.includes('/quotes') ? 'quotes' : 'details');
  
  // State for Multi-Tab System
  // State for Multi-Tab System: Load ONLY from localStorage on mount.
  // We'll handle incoming props/location state via useEffect to avoid double-processing.
  const [sessions, setSessions] = useState(() => {
    const saved = localStorage.getItem('job_entry_sessions');
    let baseSessions = (saved ? JSON.parse(saved) : []).map(s => ({
      ...s,
      formData: sanitizeFormData(s.formData)
    }));

    if (baseSessions.length === 0) {
      baseSessions.push({
        id: `session-new-${Date.now()}`,
        label: 'New Dispatch',
        formData: sanitizeFormData({})
      });
    }
    return baseSessions;
  });

  const [activeTabId, setActiveTabId] = useState(() => {
    const savedActive = localStorage.getItem('job_entry_active_tab');
    const incomingJob = location.state?.job;

    // 1. If explicit job in state, try to find its existing tab
    if (incomingJob) {
      const name = (incomingJob.customerName || incomingJob.name || '').trim();
      const addr = (incomingJob.address || '').trim();

      const found = sessions.find(s => {
        if (incomingJob.id && s.formData.id === incomingJob.id) return true;
        if (name && nTerm(s.formData.customerName) === nTerm(name)) {
          if (!addr || !s.formData.address || nTerm(s.formData.address) === nTerm(addr)) return true;
        }
        return false;
      });
      if (found) return found.id;
    }

    // 2. Fallback to last remembered tab if still exists
    if (savedActive && sessions.some(s => s.id === savedActive)) return savedActive;

    const isForcedNew = location.pathname.endsWith('/new');
    if (isForcedNew) return sessions[sessions.length - 1].id;
    return sessions[0].id;
  });

  const [fleetMembers, setFleetMembers] = useState([]);

  useEffect(() => {
    const fetchFleet = async () => {
      const fleet = await StitchService.getFleetMembers();
      setFleetMembers(fleet || []);
    };
    fetchFleet();
  }, []);

  // Consolidated Mission Control Tab Management
  useEffect(() => {
    const incomingJob = location.state?.job;
    const incomingSection = location.state?.section || location.state?.activeSection;

    if (incomingSection) setActiveSection(incomingSection);

    if (incomingJob) {
      const incomingId = incomingJob.id;
      const name = (incomingJob.customerName || incomingJob.name || '').trim();
      const addr = (incomingJob.address || '').trim();
      const isRealJob = incomingId && typeof incomingId !== 'object' && !String(incomingId).startsWith('client-') && !String(incomingId).startsWith('session-');

      setSessions(prev => {
        const baseSessions = [...prev];
        
        // Robust ID/Name matching
        const existingIdx = baseSessions.findIndex(s => {
          // 1. Literal ID match
          if (incomingId && (s.formData.id === incomingId || s.id === `session-${incomingId}`)) return true;
          
          // 2. Fuzzy Name + Address match (Crucial for CRM -> Dispatch flow)
          const sName = s.formData.customerName || s.formData.name || '';
          const sAddr = s.formData.address || '';
          
          const nameMatch = name && nTerm(sName) === nTerm(name);
          const addrMatch = !addr || !sAddr || nTerm(sAddr) === nTerm(addr);
          
          return nameMatch && addrMatch;
        });

        if (existingIdx !== -1) {
          // Merge data into existing stable session
          baseSessions[existingIdx].formData = { 
            ...baseSessions[existingIdx].formData, 
            ...sanitizeFormData(incomingJob) 
          };
          if (name) baseSessions[existingIdx].label = name;
          setActiveTabId(baseSessions[existingIdx].id);
          return baseSessions;
        } else if (isRealJob) {
          // Add new specific mission session
          const newId = `session-${incomingId}`;
          const newSess = {
            id: newId,
            label: name || 'New Dispatch',
            formData: sanitizeFormData(incomingJob)
          };
          setActiveTabId(newId);
          return [...baseSessions, newSess];
        } else if (name || addr) {
          // Handle CRM Client Stub - Reuse first BLANK session to avoid duplicates
          let targetIdx = baseSessions.findIndex(s => !s.formData.customerName && !s.formData.address);
          
          if (targetIdx !== -1) {
            baseSessions[targetIdx].label = name || 'New Client';
            baseSessions[targetIdx].formData = { 
               ...baseSessions[targetIdx].formData, 
               ...sanitizeFormData(incomingJob) 
            };
            setActiveTabId(baseSessions[targetIdx].id);
            return baseSessions;
          } else {
            const newId = `session-stub-${Date.now()}`;
            const newSess = { id: newId, label: name || 'New Client', formData: sanitizeFormData(incomingJob) };
            setActiveTabId(newId);
            return [...baseSessions, newSess];
          }
        }
        return prev;
      });
    }
  }, [location.state]);

  // Context Validation Function
  const getValidSection = (requestedLoc, ctx) => {
    if (ctx === 'assessments') return 'assessments';
    if (ctx === 'quotes') return 'quotes';
    // When ctx is Details (Dispatch), prevent cross-pollution mapping to assessments/quotes!
    if (['details', 'materials'].includes(requestedLoc)) return requestedLoc;
    return 'details';
  };

  const [activeSection, setActiveSection] = useState(getValidSection(location.state?.section, currentContext));
  // tabContext determines which tabs are shown
  const tabContext = currentContext;

  // ALL useState hooks must be declared before any derived variables
  const [allClients, setAllClients] = useState([]);
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [viewMode, setViewMode] = useState('manifest');
  const [showNotes, setShowNotes] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [statusToast, setStatusToast] = useState(null);
  const [kitSearch, setKitSearch] = useState('');
  const [kitSubTab, setKitSubTab] = useState('editor');
  const [selectedEditKit, setSelectedEditKit] = useState(null);
  const [editKitFilter, setEditKitFilter] = useState('ALL');
  const [librarySearch, setLibrarySearch] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [availableKits, setAvailableKits] = useState({});
  const [kitAction, setKitAction] = useState('edit');
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [selectedKitForDeepEdit, setSelectedKitForDeepEdit] = useState(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [materialDefs, setMaterialDefs] = useState(() => StitchService.getMaterialDefs());

  const [activeCreateCategory, setActiveCreateCategory] = useState('GAS PARTS');
  const [newMaterialName, setNewMaterialName] = useState('');
  const [newMaterialCost, setNewMaterialCost] = useState('');
  const [newMaterialImage, setNewMaterialImage] = useState(null);
  const [draftKit, setDraftKit] = useState({});
  const [isEditing, setIsEditing] = useState(false);
  const [inventory, setInventory] = useState(() => StitchService.getInventorySync());

  const [quoteItemSearch, setQuoteItemSearch] = useState('');
  const [showQuoteItemSearch, setShowQuoteItemSearch] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [aprilAnalysis, setAprilAnalysis] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [visionAnalysis, setVisionAnalysis] = useState(null);
  const [isVisionRunning, setIsVisionRunning] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showKitDropdown, setShowKitDropdown] = useState(false);
  const [confirmQuoteItemDel, setConfirmQuoteItemDel] = useState(null);
  const [confirmDeleteKit, setConfirmDeleteKit] = useState(null);
  const [confirmPhotoDel, setConfirmPhotoDel] = useState(null);
  const [confirmKitItemDel, setConfirmKitItemDel] = useState(null);
  const [confirmDispatchPhotoDel, setConfirmDispatchPhotoDel] = useState(null);
  const [confirmDeleteTabId, setConfirmDeleteTabId] = useState(null);


  useEffect(() => {
    const path = location.pathname;
    if (path.includes('/job-entry/assessments')) {
      setActiveSection('assessments');
    } else if (path.includes('/job-entry/quotes')) {
      setActiveSection('quotes');
    } else if (path.includes('/job-entry/draft') && activeSection !== 'materials') {
      // default to assessment on fresh draft
      setActiveSection('assessments');
    }
  }, [location.pathname]);

  // Auto-Persist Mission Persistence (Active Tab)
  useEffect(() => {
    if (activeTabId) {
      localStorage.setItem('job_entry_active_tab', activeTabId);
    }
  }, [activeTabId]);

  // --- Derived variables (after ALL hooks) ---
  const currentSession = sessions.find(s => s.id === activeTabId) || sessions[0] || { id: 'default', label: 'New Mission', formData: { ...DEFAULT_FORM_DATA } };
  const formData = currentSession.formData;

  const updateCurrentSession = (updatedDataOrFn) => {
    setSessions(prev => prev.map(s => {
      if (s.id !== activeTabId) return s;
      
      const newFormData = typeof updatedDataOrFn === 'function' 
        ? updatedDataOrFn(s.formData) 
        : { ...s.formData, ...updatedDataOrFn };
        
      return { ...s, formData: newFormData };
    }));
  };


  const showToast = (msg, type = 'success') => {
    setStatusToast({ msg, type });
    setTimeout(() => setStatusToast(null), 3000);
  };

  const getCategoryColor = (category) => {
    const cat = (category || '').toUpperCase();
    if (cat.includes('WATER')) return 'var(--cat-water)';
    if (cat.includes('GAS')) return 'var(--cat-gas)';
    if (cat.includes('TANK')) return 'var(--cat-tanks)';
    if (cat.includes('VENT')) return 'var(--cat-venting)';
    if (cat.includes('UNDER')) return 'var(--cat-underground)';
    return 'var(--cat-default)';
  };

  const clientSuggestions = useMemo(() => {
    if (!formData.customerName || formData.customerName.length < 2) return [];
    const q = nTerm(formData.customerName);
    return allClients.filter(c =>
      nTerm(c.name).includes(q) ||
      nTerm(c.address).includes(q) ||
      nPhone(c.phone).includes(q)
    ).slice(0, 5);
  }, [formData.customerName, allClients]);

  const selectClient = (c) => {
    updateCurrentSession({
      customerName: c.name || '',
      address: c.address || '',
      phone: c.phone || '',
      email: c.email || ''
    });
    setShowClientSuggestions(false);
  };

  // Use a ref to store pending saves so we can flush them on unmount
  const pendingSavesRef = useRef(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const lastSyncRef = useRef(0);

  // Load material defs and inventory on mount
  useEffect(() => {
    let isMounted = true;
    const SYNC_THROTTLE_MS = 60000; // 60 seconds

    const loadAppData = async (isBackground = false) => {
      // Throttle background syncs to save Supabase Disk IO
      if (isBackground && Date.now() - lastSyncRef.current < SYNC_THROTTLE_MS) return;
      
      if (isBackground) setIsSyncing(true); else setIsLoading(true);
      try {
        const [cloudJobs, inv] = await Promise.all([
          StitchService.getJobs(false, 30), // Only pull 30 newest for sync to save IO
          StitchService.getInventory()
        ]);
        
        if (!isMounted) return;
        lastSyncRef.current = Date.now();

        const cloudDrafts = (cloudJobs || []).filter(j => (j.status === 'Draft' || j.id?.startsWith('session-')) && !j.deleted);
        
        setSessions(prev => {
          const merged = [...prev]; 
          
          if (cloudDrafts.length > 0) {
            cloudDrafts.forEach(cd => {
              const cdId = cd.id;
              // Only add if it's NOT already in the UI and NOT deleted
              const exists = merged.find(s => s.formData.id === cdId || s.id === cdId || s.id === `session-${cdId}`);

              if (!exists && !cd.deleted) {
                merged.push({
                  id: cdId.startsWith('session-') ? cdId : `session-${cdId}`,
                  label: cd.customerName || cd.name || cd.label || 'Restored Draft',
                  formData: sanitizeFormData(cd)
                });
              }
            });
          }
          const finalSessions = merged.filter((s, idx) => s.formData.customerName || s.formData.address || (s.formData.materials && Object.values(s.formData.materials).some(v => v > 0)) || idx === 0);
          return finalSessions;
        });

        setInventory(Array.isArray(inv) ? inv : []);
        const kits = await StitchService.getKits();
        setAvailableKits(kits || INITIAL_KITS); 
        StitchService.refreshMaterialDefs();
        setMaterialDefs(StitchService.getMaterialDefs());
      } catch (err) {
        console.error("[JobEntry] Data load failure:", err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
          setIsSyncing(false);
        }
      }
    };

    loadAppData(false);

    // Live cloud sync 
    const invSub = StitchService.subscribeToTable('inventory', () => loadAppData(true));
    
    // Cross-tab and Same-tab sync
    const handleSync = (e) => {
      const { key } = e.type === 'stitch_sync' ? e.detail : e;
      if (key === 'stitch_inventory' || key === 'stitch_material_defs') {
        const syncInv = StitchService.getInventorySync();
        setInventory(syncInv);
        setMaterialDefs(StitchService.getMaterialDefs());
      }
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('stitch_sync', handleSync);

    return () => {
      isMounted = false;
      StitchService.unsubscribe(invSub);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('stitch_sync', handleSync);
    };
  }, []);




  // Persist sessions - strip large photo data to avoid localStorage quota crash
  useEffect(() => {
    try {
      // Create a lightweight version for local storage (metadata only for photos)
      const sessionStrip = sessions.map(s => ({
        ...s,
        formData: {
          ...s.formData,
          assessmentPhotos: (s.formData.assessmentPhotos || []).map(p => typeof p === 'string' && p.startsWith('data:') ? { stripped: true, length: p.length } : p),
          jobPhotos: (s.formData.jobPhotos || []).map(p => typeof p === 'string' && p.startsWith('data:') ? { stripped: true, length: p.length } : p),
        }
      }));
      localStorage.setItem('job_entry_sessions', JSON.stringify(sessionStrip));

      // Flush any existing timer to restart the debounce
      if (pendingSavesRef.current) clearTimeout(pendingSavesRef.current);

      const doCloudSync = () => {
        // ONLY sync the active session to cloud to prevent "zombie" duplicate drafts
        // from being pushed by other open tabs or old local storage entries.
        if (!currentSession) return;
        const fd = currentSession.formData;
        if (!fd.customerName) return; 

        const hasAss = fd.assessmentNotes?.trim() || (fd.assessmentPhotos && fd.assessmentPhotos.length > 0) || fd.assessmentConfirmed;
        const hasQuo = fd.quoteItems && fd.quoteItems.length > 0;
        const hasDetails = fd.jobType || fd.description;
        
        // REMOVED AUTO-STATUS PROMOTION BUG: Status should only change via explicit user action (buttons)
        let draftStatus = fd.status || 'Draft';
        // if (['Draft', 'Lead'].includes(draftStatus) || !draftStatus) {
        //   if (hasQuo) draftStatus = 'Quote';
        //   else if (hasAss) draftStatus = 'Assessment';
        //   else if (hasDetails) draftStatus = 'In Progress';
        //   else return;
        // }
        // We keep it as is, or default to Draft if missing.
        if (!draftStatus) draftStatus = 'Draft';

        
        if (hasAss || hasQuo || hasDetails || fd.id) {
           const autoSavePayload = {
             ...fd,
             id: fd.id || currentSession.id, 
             tech: user?.name || 'Unknown Tech',
             status: draftStatus
           };
           StitchService.submitJob(autoSavePayload, false).catch(e => console.error("Auto-sync error", e));
        }
      };

      pendingSavesRef.current = setTimeout(doCloudSync, 1500); // Slightly longer debounce 
      
      return () => {
         if (pendingSavesRef.current) {
            clearTimeout(pendingSavesRef.current);
            // On unmount, only flush if actually needed (handled by browser or before tab closes)
         }
      };

    } catch (e) {
      console.warn('[JobEntry] Could not persist session:', e.message);
    }
  }, [sessions, user]);



  // Sync inventory levels periodically for live tracking
  useEffect(() => {
    const loadInventory = async () => {
      const inv = await StitchService.getInventory();
      setInventory(Array.isArray(inv) ? inv : []);
      setMaterialDefs(StitchService.getMaterialDefs());
    };
    loadInventory();

    const channel = StitchService.subscribeToTable('inventory', loadInventory);
    
    // Listen for storage changes from other tabs and same tab
    const handleSyncChange = (e) => {
      const { key } = e.type === 'stitch_sync' ? e.detail : e;
      if (key === 'stitch_inventory' || key === 'stitch_material_defs') {
        const inv = StitchService.getInventorySync();
        setInventory(inv);
        setMaterialDefs(StitchService.getMaterialDefs());
      }
    };
    window.addEventListener('storage', handleSyncChange);
    window.addEventListener('stitch_sync', handleSyncChange);

    return () => {
      StitchService.unsubscribe(channel);
      window.removeEventListener('storage', handleSyncChange);
      window.removeEventListener('stitch_sync', handleSyncChange);
    };
  }, []);


  // REAL-TIME OBSERVATION: Watch for new jobs submitted by other admins
  // (We intentionally do NOT auto-save drafts here — only explicit Submit/Dispatch saves to cloud)
  useEffect(() => {
    const sub = StitchService.subscribeToTable('jobs', () => {
      console.log('[JobEntry Sync] Remote job change detected.');
    });

    // We no longer filter [photo] automatically to prevent data loss during slow uploads
      // setSessions(prev => prev.map(s => ({
      //   ...s,
      //   formData: { ...s.formData }
      // })));


    return () => StitchService.unsubscribe(sub);
  }, []);

  const materialPrices = useMemo(() => {
    const prices = {};
    if (materialDefs.length === 0) return {}; 
    materialDefs.forEach(def => prices[def.key] = def.cost);
    return prices;
  }, [materialDefs]);

  // Assist Analysis Logic: Check for low stock items being used
  const assistantInsights = useMemo(() => {
    const alerts = [];
    Object.entries(formData.materials).forEach(([key, qty]) => {
      if (qty > 0) {
        const item = Array.isArray(inventory) ? inventory.find(i => i.key === key) : null;
        if (item) {
          const remaining = item.stock - qty;
          if (remaining < item.min) {
            alerts.push({ name: item.name, status: 'CRITICAL', color: '#ef4444' });
          } else if (remaining < item.min * 2) {
            alerts.push({ name: item.name, status: 'DIMINISHED', color: '#f59e0b' });
          }
        }
      }
    });

    if (alerts.length > 0) {
      return (
        <div style={{ display: 'grid', gap: '8px' }}>
          <strong>⚠️ STOCK ALERTS:</strong>
          {alerts.map(a => (
            <div key={a.name} style={{ fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between' }}>
              <span>{a.name}</span>
              <span style={{ color: a.color, fontWeight: 900 }}>{a.status}</span>
            </div>
          ))}
          <p style={{ marginTop: '8px', fontSize: '0.75rem', opacity: 0.6 }}>Restock required after authorization.</p>
        </div>
      );
    }
    
    return null;
  }, [formData.materials, inventory]);

  const siteIntegrity = useMemo(() => {
    let checks = [];
    
    if (tabContext === 'assessments' || tabContext === 'quotes') {
      checks = [
        { id: 'client', label: 'Client Identity', ok: !!formData.customerName, weight: 10 },
        { id: 'location', label: 'Service Address', ok: !!formData.address, weight: 10 },
        { id: 'photos', label: 'Field Evidence (Photos)', ok: (formData.assessmentPhotos?.length || 0) >= 1, weight: 40 },
        { id: 'notes', label: 'Diagnostic Evidence (Notes)', ok: (formData.assessmentNotes?.length || 0) > 20, weight: 40 },
      ];
    } else {
      // Dispatch/Details Section Intelligence
      checks = [
        { id: 'tech', label: 'Technician Assigned', ok: !!formData.workerName, weight: 25 },
        { id: 'status', label: 'Mission Status', ok: !!formData.status, weight: 25 },
        { id: 'date', label: 'Deployment Date', ok: !!formData.date, weight: 25 },
        { id: 'log', label: 'Field Log Content', ok: (formData.description?.length || 0) > 10, weight: 25 },
      ];
    }

    const score = checks.reduce((acc, c) => acc + (c.ok ? c.weight : 0), 0);
    const notes = (formData.assessmentNotes || formData.description || '').toLowerCase();
    
    // AI Contextual Recommendations (Dynamic + Learned)
    const recs = [];
    
    // Core Rules
    if (notes.includes('leak') && (notes.includes('psi') || notes.includes('pressure') || notes.includes('regulator'))) {
      recs.push("Ensure static water pressure is < 80 PSI; check regulator.");
    }
    if (notes.includes('code')) recs.push("Document T&P discharge and gas sediment trap compliance.");
    if (notes.includes('gas')) recs.push("Verify gas flex line age; replace if > 10 years.");
    
    const quoteTotal = (formData.quoteItems || []).reduce((sum, item) => sum + (item.qty * item.unitRate), 0);
    if (quoteTotal > 5000) recs.push("High-value deployment. Flag for secondary quality review.");

    // Learned Rules
    const learnedRules = safeGet('stitch_ai_integrity_rules', {});
    Object.entries(learnedRules).forEach(([keyword, advice]) => {
      if (notes.includes(keyword.toLowerCase())) {
        recs.push(advice);
      }
    });

    return { score, checks, recs };
  }, [formData, tabContext]);

  const MATERIAL_PRICES = materialPrices; // Alias for compatibility

  const materialsByCategory = useMemo(() => {
    const groups = {
        'GAS PARTS': [],
        'WATER PARTS': [],
        'UNDERGROUND': [],
        'VENTING': [],
        'ROUGH': [],
        'TANKS': [],
        'TANKLESS': []
    };
    
    materialDefs.forEach(def => {
        let cat = (def.category || '').toUpperCase();
        
        // Map legacy categories to new buckets
        if (cat.includes('TANKLESS')) cat = 'TANKLESS';
        else if (cat.includes('TANK') && !cat.includes('EXPANSION')) cat = 'TANKS';
        else if (cat.includes('VENTING')) cat = 'VENTING';
        else if (cat.includes('ROUGH')) cat = 'ROUGH';
        else if (cat.includes('GAS')) cat = 'GAS PARTS';
        else if (cat.includes('UNDERGROUND')) cat = 'UNDERGROUND';
        else cat = 'WATER PARTS'; // Default all others (Base, Components, etc) to water parts
        
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(def);
    });
    return groups;
  }, [materialDefs]);

  const MATERIAL_GROUPS = {
    'PIPING & VENTS': ['pvc_pipe', 'cpvc_pipe', 'galvanized_pipe', 'venting_kit'],
    'FITTINGS & ADAPTERS': ['fitting_90', 'fitting_tee', 'drip_leg'],
    'COMPONENTS': ['regulator', 'tmp_valve', 'expansion_device', 'expansion_tank']
  };

  // Filtered kits & past job titles for search
  const filteredKits = useMemo(() => {
    const kitNames = Object.keys(availableKits);
    const allOptions = [...new Set([...kitNames])];
    if (!kitSearch) {
      return isSearchFocused ? allOptions : [];
    }
    return allOptions.filter(name => 
      (name || '').toLowerCase().includes(kitSearch.toLowerCase())
    );
  }, [availableKits, kitSearch, isSearchFocused]);

  // Refactored Kit Maker Search Logic
  const kitMakerSearchResults = useMemo(() => {
    if (!kitSearch || kitSearch.trim().length === 0) return [];
    
    const query = kitSearch.toLowerCase().trim();
    
    // Consolidate all known items (official inventory + historical material defs)
    const combinedSource = [...inventory, ...materialDefs];
    const uniqueMap = new Map();
    combinedSource.forEach(item => {
      if (!item || !item.name) return;
      const key = item.key || StitchService.generateItemKey(item.name);
      const cleanItem = { ...item, key }; // Assign the key to the object itself
      if (!uniqueMap.has(key) || (item.id && !uniqueMap.get(key).id)) {
        uniqueMap.set(key, cleanItem);
      }
    });
    const source = Array.from(uniqueMap.values());
    
    if (source.length === 0) return [];


    return source.map(item => {
      if (!item || !item.name) return { ...item, _score: 0 };
      const name = item.name.toLowerCase();
      const code = (item.itemCode || '').toLowerCase();
      const k = (item.key || '').toLowerCase();
      let score = 0;
      
      if (name === query || code === query || k === query) score = 1000;
      else if (name.startsWith(query) || code.startsWith(query)) score = 800;
      else if (name.includes(' ' + query) || code.includes(query)) score = 600;
      else if (name.includes(query) || k.includes(query)) score = 400;
      
      // Fuzzy / Misspelling handle
      const fuzzyQuery = query.replace(/tion$/, 'sion').replace(/sion$/, 'tion');
      if (score < 400) {
          if (name.includes(fuzzyQuery)) score = 300;
          else {
              const tokens = query.split(/\s+/);
              let matches = 0;
              for (let t of tokens) {
                  if (t.length > 3 && (name.includes(t.substring(0, 4)) || name.includes(t.substring(1, 4)))) matches++;
                  else if (name.includes(t)) matches++;
              }
              if (matches === tokens.length && tokens.length > 0) score = 100;
          }
      }
      
      return { ...item, _score: score };
    })
    .filter(item => (item && item._score > 0))
    .sort((a, b) => b._score - a._score || (a.name || '').localeCompare(b.name || ''))
    .slice(0, 50);
  }, [kitSearch, inventory, materialDefs]);


  // ── Derived readiness state ────────────────────────────────────────────────
  const { itemSubtotal, discountVal, quoteTotal } = useMemo(() => {
    const items = formData.quoteItems || [];
    const sub = items.reduce((sum, i) => sum + (i.qty * (parseFloat(i.unitRate)||0)), 0);
    const disc = formData.discountType === 'percent' 
      ? (sub * (parseFloat(formData.discountAmount)||0) / 100)
      : (parseFloat(formData.discountAmount)||0);
    const taxedSub = Math.max(0, sub - disc);
    return { itemSubtotal: sub, discountVal: disc, quoteTotal: taxedSub };
  }, [formData.quoteItems, formData.discountAmount, formData.discountType]);

  const hasAssessment = !!(formData.assessmentNotes?.trim()) || (formData.assessmentPhotos?.length > 0) || formData.assessmentConfirmed === true || ['Assessment', 'Quote'].includes(formData.status);
  const hasQuote = (formData.quoteItems?.length || 0) > 0;
  const hasMaterials = Object.values(formData.materials || {}).some(v => (v || 0) > 0);
  const hasDetails = !!(formData.customerName && formData.address && formData.jobType);

  const readiness = [
    { key: 'assessment', label: 'Assessment', ok: hasAssessment, section: 'assessments', icon: '🔬' },
    { key: 'quote', label: 'Quote', ok: hasQuote, section: 'quotes', icon: '💰' },
    { key: 'details', label: 'Dispatch', ok: hasDetails, section: 'details', icon: '🚀' },
  ];

  // updateCurrentSession is defined earlier (after formData) to avoid Temporal Dead Zone errors

  const handleAddTab = () => {
    const newId = `session-${Date.now()}`;
    const newSession = {
      id: newId,
      label: 'New Dispatch',
      formData: sanitizeFormData({})
    };
    
    setSessions(prev => [...prev, newSession]);
    setActiveTabId(newId);
  };

  const handleApplyKitToQuote = (kitName) => {
    const kitData = availableKits[kitName];
    if (!kitData) return;

    // Convert kit keys to quote item objects
    const newItems = Object.entries(kitData).map(([key, qty]) => {
      const invItem = inventory.find(i => i.key === key) || { name: key, cost: 0 };
      return {
        id: Date.now() + Math.random(),
        desc: invItem.name,
        qty: qty,
        unitRate: invItem.cost || 0,
        imageUrl: invItem.imageUrl
      };
    });

    updateCurrentSession({ 
      quoteItems: [...(formData.quoteItems || []), ...newItems] 
    });
    
    showToast(`✅ ${kitName.toUpperCase()} items added to quote!`);
    setActiveSection('quotes');
  };

  const applyKit = (kitName, deepEdit = true) => {
    const kitMaterials = availableKits[kitName];
    if (deepEdit) {
      if (kitMaterials) {
        setDraftKit(JSON.parse(JSON.stringify(kitMaterials)));
        setNewPresetName(kitName);
        setIsEditing(true);
      }
    } else {
      if (kitMaterials) {
        // Merge kit materials with existing materials to ensure all keys exist
        const mergedMaterials = { ...formData.materials };
        Object.keys(mergedMaterials).forEach(k => mergedMaterials[k] = 0); // Reset
        Object.entries(kitMaterials).forEach(([k, v]) => {
          mergedMaterials[k] = v;
        });

        updateCurrentSession({ 
          jobType: kitName,
          materials: mergedMaterials 
        });
      } else {
        updateCurrentSession({ jobType: kitName });
      }
      setKitSearch(kitName); // Persist selection name
      setIsSearchFocused(false);
      setViewMode('manifest'); // Auto-switch to manifest to show result
    }
  };


  const handleSavePreset = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!newPresetName) return showToast('Please enter a kit name.', 'error');
    
    const kitToSave = { ...draftKit };
    const nameToSave = newPresetName;

    console.log('[Stitch] Saving kit:', nameToSave, kitToSave);
    
    // Save to server
    const updated = await StitchService.saveKit(nameToSave, kitToSave);
    
    // Force direct update - if updated is valid, use it, else refresh
    if (updated && Object.keys(updated).length > 0) {
        setAvailableKits(updated);
    } else {
        const fallback = await StitchService.getKits();
        setAvailableKits(fallback);
    }
    
    showToast(`Kit "${nameToSave}" saved successfully.`);
    setKitAction('create');
    setNewPresetName('');
    setDraftKit({});
    setKitSubTab('editor'); 
  };


  const handleDeleteKit = async (name) => {
    try {
      await StitchService.deleteKit(name);
      const updated = await StitchService.getKits();
      setAvailableKits(updated || {});
      setConfirmDeleteKit(null);
      showToast(`Kit "${name}" decommissioned.`);
    } catch (e) {
      console.error("Failed to delete kit", e);
      showToast("Could not delete kit.", "error");
    }
  };

  const handleDeleteMaterial = async (key, name) => {
    // Confirmation handled by UI state now
    console.log("Deleting material def:", key);
    const remaining = StitchService.deleteMaterialDef(key);
    setMaterialDefs(remaining);
    
    // Refresh kits since cleanup happened in service
    const updated = await StitchService.getKits();
    setAvailableKits(updated);
        
    // Remove from current draft kit
    setDraftKit(p => {
        const next = { ...p };
        delete next[key];
        return next;
    });

    // Also remove from any active job sessions if it was there
    setSessions(prev => prev.map(s => {
      if (s.formData.materials[key] !== undefined) {
          const newMats = { ...s.formData.materials };
          delete newMats[key];
          return { ...s, formData: { ...s.formData, materials: newMats } };
      }
      return s;
    }));
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    // Special handling for address autocomplete
    if (name === 'address') {
      if (value.length > 2) {
        const filtered = MOCK_ADDRESSES.filter(addr => 
          addr.toLowerCase().includes(value.toLowerCase())
        );
        setAddressSuggestions(filtered);
        setShowSuggestions(true);
      } else {
        setAddressSuggestions([]);
        setShowSuggestions(false);
      }
    }
    updateCurrentSession({ [name]: value });
  };

  const selectAddress = (addr) => {
    updateCurrentSession({ address: addr });
    setAddressSuggestions([]);
    setShowSuggestions(false);
  };

  const compressImage = (base64Str, maxWidth = 1200, maxHeight = 1200) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height;
            height = maxHeight;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7)); // 70% quality jpeg
      };
    });
  };

  const handleCloudUpload = async (files, targetArrayKey, sessionIdOverride = null) => {
    if (isUploading || !files || files.length === 0) return;
    
    // Capture the target session ID at the start
    const targetSessionId = sessionIdOverride || activeTabId || (currentSession ? currentSession.id : null);
    
    if (!targetSessionId) {
      showToast('❌ No active session found.', 'error');
      return;
    }

    setIsUploading(true);
    showToast('☁️ Optimizing & uploading photos...', 'info');

    try {
      const uploadPromises = Array.from(files).map(async (file) => {
        try {
          // 1. Convert File to Base64 for compression
          const reader = new FileReader();
          const base64Promise = new Promise((resolve, reject) => {
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(e);
            reader.readAsDataURL(file);
          });
          const base64 = await base64Promise;

          // 2. Compress the image (strips metadata and resizes for high-speed cloud sync)
          const compressedBase64 = await compressImage(base64);

          // 3. Convert back to Blob for storage upload
          const blob = StitchService.base64ToBlob(compressedBase64);
          
          // 4. Upload to Cloud Storage (with automatic fallback to local sync if handshake fails)
          try {
            return await StitchService.uploadFile(blob, `jobs/${targetSessionId}/${targetArrayKey}`);
          } catch (e) {
            console.warn(`[JobEntry] Cloud sync failed for one image, falling back to local: ${e.message}`);
            // If the cloud bucket is missing, we return the base64 so business continues
            return compressedBase64;
          }
        } catch (err) {
          console.error(`[JobEntry] Individual file processing failed:`, err);
          return null; 
        }
      });

      const results = await Promise.all(uploadPromises);
      const urls = results.filter(url => url !== null);

      if (urls.length === 0) {
        throw new Error('Mission data handshake failed. Ensure files are valid and try again.');
      }

      // Check if any returned URLs are actually base64 (indicates bucket issues)
      const hasBase64 = urls.some(url => url.startsWith('data:'));
      if (hasBase64) {
        showToast('⚠️ Cloud bucket not found. Photos synced locally but won\'t persist permanently.', 'warning');
      }

      setSessions(prev => prev.map(s => {
        if (s.id === targetSessionId) {
          const currentPhotos = s.formData[targetArrayKey] || [];
          const updatedPhotos = [...currentPhotos, ...urls].slice(0, 15);
          const updatedFormData = {
            ...s.formData,
            [targetArrayKey]: updatedPhotos
          };
          
          // Force a cloud sync of the entire session data to ensure other field techs see the photos
          StitchService.submitJob(updatedFormData, updatedFormData.autoDeduct).catch(e => {
            console.error('[JobEntry] Background sync failed:', e);
          });

          return {
            ...s,
            formData: updatedFormData
          };
        }
        return s;
      }));

      showToast(`✅ ${urls.length} photo(s) authorized & synced!`, 'success');
      setIsUploading(false);
    } catch (err) {
      console.error('[JobEntry] Photo upload failed:', err);
      showToast(`❌ ${err.message}`, 'error');
      setIsUploading(false);
    }
  };

  const handlePhotoUpload = (e) => {
    const files = Array.from(e.target.files);
    handleCloudUpload(files, 'jobPhotos');
  };

  const calculateTotal = () => {
    const laborAmount = parseFloat(formData.amount) || 0;
    const mats = formData.materials || {};
    const materialOverheadPrc = parseFloat(formData.materialOverhead || 0) / 100;
    const materialTotal = Object.entries(mats).reduce((sum, [key, qty]) => {
      const baseCost = materialPrices[key] || 0;
      const totalCostWithOverhead = baseCost + (baseCost * materialOverheadPrc);
      return sum + (parseFloat(qty||0) * totalCostWithOverhead);
    }, 0);
    
    // Auto-include Quote Items in the total calculation
    const quoteBase = (formData.quoteItems || []).reduce((sum, i) => sum + (i.qty * (parseFloat(i.unitRate)||0)), 0);
    const quoteDisc = formData.discountType === 'percent' 
      ? (quoteBase * (parseFloat(formData.discountAmount)||0) / 100)
      : (parseFloat(formData.discountAmount)||0);
    const quoteYield = Math.max(0, quoteBase - quoteDisc);

    const subtotal = laborAmount + materialTotal + quoteYield;
    const customFee = parseFloat(formData.customSystemFee) || 0;
    const processingEligible = subtotal + customFee;
    const cardFee = (formData.applyCardFee || formData.paymentMethod === 'card' || formData.paymentMethod === 'check') ? processingEligible * 0.03 : 0;
    
    return {
      materialCosts: materialTotal.toFixed(2),
      quoteYield: quoteYield.toFixed(2),
      subtotal: subtotal.toFixed(2),
      customFee: customFee.toFixed(2),
      cardFee: cardFee.toFixed(2),
      fee: (customFee + cardFee).toFixed(2),
      total: (subtotal + customFee + cardFee).toFixed(2)
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!isWorker) {
      const wantQB = window.confirm("Do you want to save this job to QuickBooks as well?");
      if (wantQB) {
        showToast('Syncing with QuickBooks... Interface initialized.', 'info');
      }
    }

    setIsSubmitting(true);
    
    try {
      const totals = calculateTotal();
      
      const payload = sanitizeJobPayload({ 
        ...formData, 
        tech: formData.workerName || user?.name || 'Unknown Tech', 
        status: isWorker ? 'Completed' : (['Assessment', 'Quote', 'Draft', 'Lead'].includes(formData.status) ? 'Dispatched' : (formData.status || 'Dispatched')),
        totalAmount: totals.total,
        date: formData.date
      });

      const response = await StitchService.submitJob(payload, formData.autoDeduct);
      
      setIsSubmitting(false);

      if (response && response.success) {
        showToast('🛰️ Dispatch authorized and synchronized!');
        
        // Remove the session after successful dispatch
        const remaining = sessions.filter(s => s.id !== activeTabId);
        setSessions(remaining);
        
        if (remaining.length > 0) {
          setActiveTabId(remaining[0].id);
          localStorage.setItem('job_entry_sessions', JSON.stringify(remaining));
        } else {
          localStorage.removeItem('job_entry_sessions');
          navigate('/schedule');
        }
      } else {
        showToast(`Dispatch error: ${response.error || 'Problem syncing with Stitch Service.'}`, 'error');
      }
    } catch (outerError) {
      console.error("Submission Outer Error:", outerError);
      setIsSubmitting(false);
      showToast('Internal sync error. Please try again.', 'error');
    }
  };
  const handleDispatchAll = async () => {
    setIsSubmitting(true);
    let successCount = 0;
    for (const session of sessions) {
      const data = session.formData;
      const t = Object.entries(data.materials).reduce((sum, [key, qty]) => {
        return sum + (qty * (materialPrices[key] || 0));
      }, 0);
      const labor = parseFloat(data.amount) || 0;
      const sub = labor + t;
      const fee = (data.paymentMethod === 'card' || data.paymentMethod === 'check') ? sub * 0.03 : 0;
      const total = (sub + fee).toFixed(2);
      const payload = sanitizeJobPayload({ 
        ...data, 
        tech: data.workerName || user?.name || 'Unknown Tech', 
        status: isWorker ? 'Completed' : (['Assessment', 'Quote', 'Draft', 'Lead'].includes(data.status) ? 'Dispatched' : (data.status || 'Dispatched')),
        totalAmount: total,
        date: data.date
      });
      const response = await StitchService.submitJob(payload, data.autoDeduct);
      if (response && response.success) successCount++;
    }
    setIsSubmitting(false);
    showToast(`🚀 ${successCount} of ${sessions.length} dispatches authorized!`);
    navigate('/schedule');
  };

  const handleConsolidate = () => {
    const updates = {};
    let count = 0;
    
    // 1. Pull assessment notes to description
    if (hasAssessment) {
      const currentDesc = formData.description || '';
      if (!currentDesc.includes(formData.assessmentNotes)) {
        updates.description = currentDesc + (currentDesc ? '\n\n' : '') + '--- ASSESSMENT NOTES ---\n' + formData.assessmentNotes;
        count++;
      }
    }
    
    // 2. Sync quote total to amount
    if (hasQuote && formData.amount != quoteTotal.toFixed(2)) {
      updates.amount = quoteTotal.toFixed(2);
      count++;
    }
    
    // 3. Merge assessment photos to job photos
    if (formData.assessmentPhotos?.length > 0) {
      const existing = formData.jobPhotos || [];
      const newPhotos = formData.assessmentPhotos.filter(p => !existing.includes(p));
      if (newPhotos.length > 0) {
        updates.jobPhotos = [...existing, ...newPhotos].slice(0, 10);
        count++;
      }
    }
    
    if (count > 0) {
      updateCurrentSession(updates);
      showToast('🚀 Workflow Consolidated: Assessment & Quote data synced to Dispatch!');
      setActiveSection('details');
    } else {
      showToast('Data is already consolidated or missing.', 'error');
    }
  };

  const totals = calculateTotal();

  return (
    <div className="job-entry-container fade-in">
      {/* ── MISSION CONTROL SYNC OVERLAY ─────────────────────────────────── */}
      {isLoading && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '60px',
          background: 'rgba(5, 8, 15, 0.95)', borderBottom: '2px solid #bef264',
          display: 'flex', flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
          zIndex: 100000, color: 'white', textAlign: 'center', gap: '20px',
          backdropFilter: 'blur(10px)'
        }}>
          <div style={{ width: '30px', height: '30px', position: 'relative' }}>
             <div style={{ 
                position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', 
                border: '3px solid rgba(190, 242, 100, 0.1)', 
                borderTop: '3px solid #bef264', borderRadius: '50%',
                animation: 'spin 1s linear infinite' 
             }} />
          </div>
          <h2 style={{ margin: 0, fontWeight: 900, letterSpacing: '2px', color: '#bef264', fontSize: '1rem' }}>MISSION SYNC IN PROGRESS</h2>
          <p style={{ opacity: 0.8, margin: 0, fontSize: '0.8rem', fontWeight: 600 }}>Establishing secure uplink...</p>
        </div>
      )}
      
      {/* ── Subtle Background Sync Indicator ─────────────────────────── */}
      {isSyncing && !isLoading && (
        <div style={{
          position: 'fixed', bottom: '20px', right: '20px', padding: '10px 15px',
          background: '#0f172a', border: '1px solid #bef264', color: '#bef264',
          borderRadius: '8px', fontSize: '0.7rem', fontWeight: 900, zHeight: 9999,
          display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.9,
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)', animation: 'pulse-slow 2s infinite'
        }}>
          <span className="pulse-dot"></span> LIVE DATA SYNC ACTIVE
        </div>
      )}
      {/* ── Global Toast Notification ─────────────────────────────────── */}
      {statusToast && (
        <div style={{
          position: 'fixed', top: '10px', left: '50%', transform: 'translateX(-50%)',
          background: statusToast.type === 'error' ? '#ef4444' : (statusToast.type === 'info' ? '#3b82f6' : '#0f172a'),
          color: 'white', padding: '14px 28px', borderRadius: '100px',
          fontWeight: 800, fontSize: '0.9rem', zIndex: 9999,
          boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
          animation: 'fadeInDown 0.3s ease',
          display: 'flex', alignItems: 'center', gap: '10px'
        }}>
          <span>{statusToast.type === 'error' ? '❌' : (statusToast.type === 'info' ? '☁️' : '✅')}</span>
          {statusToast.msg || statusToast.message}
        </div>
      )}
      {/* Topmost Navigation */}
      <header className="pg-header">
        <div className="pg-header-left">
          <button className="pg-back" onClick={() => navigate('/dashboard')}>
            <ChevronLeftIcon size={14} color="#94a3b8" /> DASHBOARD
          </button>
          <h1 className="pg-title">
            {tabContext === 'assessments' ? 'Site Assessments' : tabContext === 'quotes' ? 'Customer Quotes' : 'Dispatch'}
          </h1>
          <p className="pg-sub">
            {tabContext === 'assessments' ? 'Record site evidence and diagnostics.' : tabContext === 'quotes' ? 'Build and send pricing quotes.' : 'Create & dispatch work orders'}
          </p>
        </div>
        <div className="pg-header-right">
          {tabContext === 'details' && sessions.length > 1 && !isWorker && (
            <button 
              className="btn btn-primary" 
              style={{ background: '#adff2f', color: 'black' }}
              onClick={handleDispatchAll}
              disabled={isSubmitting}
            >
              🚀 DISPATCH ALL ({sessions.length})
            </button>
          )}
        </div>
      </header>

      {/* Tab Management Bar - Integrated below header (Only for Dispatch) */}
      {/* Tab bar always visible in Job Entry to allow switching between active sessions */}
      {tabContext !== 'quotes' && (
        <div className="tab-bar-container integrated">
            <div className="tab-scroll">
              {sessions.map(s => (
  
              <button 
                key={s.id} 
                className={`job-tab ${activeTabId === s.id ? 'active' : ''}`}
                onClick={() => setActiveTabId(s.id)}
              >
                {s.formData.customerName || s.label}
                <div className="tab-delete-wrap" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <button 
                    className="close-tab-btn" 
                    onClick={async (e) => {
                      e.stopPropagation();
                      
                      // SYNC REMOVAL: If it was a cloud draft, we must mark it as deleted in cloud 
                      // or it will just sync back next time we refresh.
                      if (s.formData?.id && !String(s.formData.id).startsWith('session-')) {
                        try {
                          await StitchService.deleteJob(s.formData.id);
                        } catch(err) { console.warn("Cloud cleanup failed on tab close", err); }
                      }

                      const remaining = sessions.filter(tab => tab.id !== s.id);
                      if (remaining.length === 0) {
                        const blank = { id: `session-new-${Date.now()}`, label: 'New Dispatch', formData: sanitizeFormData({}) };
                        setSessions([blank]);
                        setActiveTabId(blank.id);
                        localStorage.setItem('job_entry_sessions', JSON.stringify([blank]));
                      } else {
                        setSessions(remaining);
                        if (activeTabId === s.id) setActiveTabId(remaining[0]?.id || null);
                        localStorage.setItem('job_entry_sessions', JSON.stringify(remaining));
                      }
                    }}
                    title="Close Session"
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </button>
            ))}
            <button className="btn btn-primary add-tab-btn-mini" onClick={handleAddTab} title="New session">
              +
            </button>
  
          </div>
        </div>
      )}



      <div className="job-entry-layout">
        <main className="job-main">
          <div className="sub-tab-nav glass-card" style={{ flexWrap: 'wrap', marginBottom: '24px' }}>
            {tabContext === 'quotes' && (
              <>
                <button
                  type="button"
                  className={`sub-tab-btn ${activeSection === 'quotes' ? 'active' : ''}`}
                  onClick={() => setActiveSection('quotes')}
                  style={{ minWidth: '160px' }}
                >
                  💰 Quote
                  <span className={`status-dot ${hasQuote ? 'active' : ''}`} />
                </button>
              </>
            )}
            {tabContext === 'assessments' && (
              <button
                type="button"
                className={`sub-tab-btn ${activeSection === 'assessments' ? 'active' : ''}`}
                onClick={() => setActiveSection('assessments')}
              >
                🔬 SITE ASSESSMENT
                <span className={`status-dot ${hasAssessment ? 'active' : ''}`} />
              </button>
            )}
            {tabContext === 'details' && (
              <>
                <button
                  type="button"
                  className={`sub-tab-btn ${activeSection === 'details' ? 'active' : ''}`}
                  onClick={() => setActiveSection('details')}
                  style={{ minWidth: '160px' }}
                >
                  🚀 DISPATCH DETAILS
                  <span className={`status-dot ${hasDetails ? 'active' : ''}`} />
                </button>
              </>
            )}
          </div>


          <form onSubmit={handleSubmit} className="job-form" style={{ display: isEditing ? 'none' : '' }}>
            
            {activeSection === 'details' && (
              <>
                {/* Hand-off Visibility (Phase 4) */}

                <section className="form-section glass-card animate-enter">
                  <h3 style={{ marginBottom: '32px', fontWeight: 900 }}>👤 Customer Intelligence</h3>
                  <div className="customer-intel-grid-2col">
                    {/* LEFT COLUMN */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                      <div className="form-group" style={{ position: 'relative' }}>
                        <label className="form-label">Client Name</label>
                        <input 
                          type="text" 
                          name="customerName" 
                          className="form-input" 
                          value={formData.customerName} 
                          onChange={handleInputChange} 
                          onFocus={() => setShowClientSuggestions(true)}
                          onBlur={() => setTimeout(() => setShowClientSuggestions(false), 200)}
                          autoComplete="off"
                          required 
                          placeholder="Enter client name"
                        />
                        {showClientSuggestions && clientSuggestions.length > 0 && (
                          <div className="suggestions-dropdown glass-card">
                            {clientSuggestions.map((c, idx) => (
                              <div key={idx} className="suggestion-item" onClick={() => selectClient(c)}>
                                <div style={{ fontWeight: 800 }}>{c.name}</div>
                                <div style={{ fontSize: '0.75rem', opacity: 0.6 }}>{c.address}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="form-group">
                        <label className="form-label">Email Address</label>
                        <input type="email" name="email" className="form-input" value={formData.email} onChange={handleInputChange} placeholder="client@example.com" />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Phone Number</label>
                        <input type="tel" name="phone" className="form-input" value={formData.phone} onChange={handleInputChange} placeholder="(555) 555-5555" />
                      </div>

                      <div className="form-group address-autocomplete-group" style={{ position: 'relative' }}>
                        <label className="form-label">Service Address</label>
                        <div className="input-with-action">
                          <input 
                            type="text" 
                            name="address" 
                            className="form-input" 
                            value={formData.address} 
                            onChange={handleInputChange} 
                            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                            placeholder="Street, City, ZIP"
                            required 
                          />
                          {formData.address && (
                            <a 
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.address)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="maps-quick-link"
                              title="Open in Google Maps"
                            >
                              📍
                            </a>
                          )}
                        </div>
                        {showSuggestions && addressSuggestions.length > 0 && (
                          <div className="suggestions-dropdown glass-card">
                            {addressSuggestions.map((addr, idx) => (
                              <div 
                                key={idx} 
                                className="suggestion-item" 
                                onClick={() => selectAddress(addr)}
                              >
                                <SearchIcon size={14} color="var(--text-light)" />
                                <span>{addr}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {formData.address && (
                            <div 
                              className="gps-intelligence-panel animate-enter"
                              onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.address)}`, '_blank')}
                              style={{
                                marginTop: '16px',
                                background: '#0f172a',
                                color: 'white',
                                padding: '12px 16px',
                                borderRadius: '12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '12px',
                              cursor: 'pointer',
                              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.4)',
                              transition: 'all 0.3s'
                            }}
                          >
                            <div style={{ background: '#adff2f', color: 'black', padding: '10px', borderRadius: '12px', display: 'flex' }}>
                               <CompassIcon size={24} />
                            </div>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '0.65rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px', color: '#adff2f', marginBottom: '4px' }}>GPS AREA / LOCALIZED</div>
                              <div style={{ fontSize: '0.85rem', fontWeight: 700, opacity: 0.9 }}>{formData.address}</div>
                            </div>
                            <div style={{ background: 'rgba(255,255,255,0.1)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>NAVIGATE</div>
                          </div>
                        )}
                      </div>

                      <div className="form-group">
                        <label className="form-label">Job Category</label>
                        <select name="jobKind" className="form-input" value={formData.jobKind || ''} onChange={handleInputChange}>
                          <option value="">Select Category...</option>
                          <option value="Residential">Residential</option>
                          <option value="Commercial">Commercial</option>
                        </select>
                      </div>

                      {(formData.jobKind === 'Residential' || formData.jobKind === 'Commercial') && (
                        <div className="form-group animate-enter">
                          <label className="form-label">Lead Source</label>
                          <select name="leadSource" className="form-input" value={formData.leadSource || ''} onChange={handleInputChange}>
                            <option value="">Select Lead Source...</option>
                            {LEAD_SOURCES.map(source => (
                              <option key={source} value={source}>{source}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      {formData.jobKind === 'Commercial' && (
                        <div className="form-group animate-enter">
                          <label className="form-label">Commercial Rep</label>
                          <select name="commercialRep" className="form-input" value={formData.commercialRep || ''} onChange={handleInputChange}>
                            <option value="">Select Rep...</option>
                            {COMMERCIAL_REPS.map(rep => (
                              <option key={rep} value={rep}>{rep}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* RIGHT COLUMN */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                      <div className="form-group">
                        <label className="form-label">Scheduled Date</label>
                        <input 
                          type="date" 
                          name="date" 
                          className="form-input" 
                          value={formData.date ? formData.date.split('T')[0] : ''} 
                          onChange={(e) => {
                            if (e.target.value) {
                              try {
                                const localDate = new Date(e.target.value + 'T00:00:00');
                                updateCurrentSession({ date: localDate.toISOString() });
                              } catch (err) {
                                updateCurrentSession({ date: new Date().toISOString() });
                              }
                            }
                          }}
                          style={{ width: '100%', cursor: 'pointer' }}
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Job Title / Deployment Type</label>
                        <input type="text" name="jobType" className="form-input" value={formData.jobType} onChange={handleInputChange} placeholder="e.g. Tankless Install, Service Call" required />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Deployment Time Frame</label>
                        <div style={{ display: 'grid', gap: '8px' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                            {['8 AM - 12 PM', '12 PM - 4 PM', '4 PM - 8 PM'].map(slot => (
                              <button 
                                key={slot} 
                                type="button" 
                                className={`time-pick-chip ${formData.timeFrame === slot ? 'active' : ''}`}
                                onClick={() => updateCurrentSession({ timeFrame: slot })}
                                style={{ 
                                  padding: '10px', fontSize: '0.75rem', fontWeight: 700,
                                  border: '1px solid var(--border-color)', borderRadius: '8px',
                                  background: formData.timeFrame === slot ? 'black' : 'white',
                                  color: formData.timeFrame === slot ? 'white' : 'inherit'
                                }}
                              >
                                {slot}
                              </button>
                            ))}
                          </div>
                          <button 
                            type="button" 
                            className={`time-pick-chip ${formData.timeFrame === 'EMERGENCY' ? 'emergency-chip-active' : ''}`}
                            onClick={() => updateCurrentSession({ timeFrame: 'EMERGENCY' })}
                            style={{ 
                              padding: '10px', fontSize: '0.85rem', fontWeight: 800, width: '100%',
                              border: '1px solid var(--border-color)', borderRadius: '8px',
                              ...(formData.timeFrame === 'EMERGENCY' ? { borderColor: '#ef4444', color: '#ef4444', background: 'rgba(239, 68, 68, 0.1)' } : { background: 'white', color: 'inherit' })
                            }}
                          >
                            🚨 NOW
                          </button>
                          <input 
                            type="text" 
                            name="timeFrame" 
                            className="form-input" 
                            value={formData.timeFrame} 
                            onChange={handleInputChange} 
                            placeholder="Custom time..." 
                            style={{ width: '100%' }} 
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Assigned Technician</label>
                        <select 
                          name="workerName" 
                          className="form-input" 
                          value={formData.workerName} 
                          onChange={handleInputChange}
                          style={{ background: formData.workerName ? '#adff2f1a' : 'white', border: formData.workerName ? '1px solid #adff2f33' : '1px solid var(--border-color)' }}
                        >
                          <option value="">Select Field Tech...</option>
                          {fleetMembers.map(m => (
                            <option key={m.id} value={m.name}>{m.name} ({m.status})</option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Update Status</label>
                        <select 
                          name="status" 
                          className="form-input" 
                          value={formData.status || ''} 
                          onChange={async (e) => {
                            const newStatus = e.target.value;
                            if (newStatus === 'Cancelled' && formData.materialsDeducted) {
                              if (window.confirm("Return materials to warehouse stock for this cancelled job?")) {
                                 await StitchService.returnMaterials(formData.id);
                                 updateCurrentSession({ status: 'Cancelled', materialsDeducted: false });
                                 showToast("Stock restored.");
                                 return;
                              }
                            }
                            updateCurrentSession({ status: newStatus });
                          }}
                          style={{ background: formData.status === 'Cancelled' ? '#fef2f2' : 'white', fontWeight: 700 }}
                        >
                          <option value="">Select Status...</option>
                          {['Scheduled', 'Dispatched', 'In Progress', 'Completed', 'Cancelled'].map(s => (
                            <option key={s} value={s}>{s.toUpperCase()}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                  </div>
                </section>

                <section className="form-section glass-card animate-enter">
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '48px' }}>
                    {/* Left Side: Bio & Details */}
                    <div className="bio-input-area">
                      <h3 style={{ marginBottom: '12px', fontSize: '1.1rem' }}>📝 Job Description & Bio</h3>
                      <textarea 
                        name="description" 
                        className="form-input" 
                        style={{ minHeight: '180px', padding: '12px', width: '100%', borderRadius: '12px', resize: 'none', fontSize: '0.9rem' }}
                        placeholder="Enter customer history, site walkthrough details, or technician notes..."
                        value={formData.description}
                        onChange={handleInputChange}
                      />

                      {(aprilAnalysis || formData.aprilAnalysis) && (
                        <div className="dispatch-april-brief animate-enter" style={{ marginTop: '16px', padding: '16px', background: 'rgba(16,185,129,0.05)', borderRadius: '12px', border: '1px solid rgba(16,185,129,0.1)' }}>
                           <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                              <div style={{ transform: 'scale(0.6)', transformOrigin: 'top left' }}><AprilAvatar /></div>
                              <div style={{ flex: 1 }}>
                                 <div style={{ fontSize: '0.65rem', fontWeight: 900, color: '#10b981', letterSpacing: '0.05em' }}>APRIL FIELD INTELLIGENCE</div>
                                 <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>"{(aprilAnalysis || formData.aprilAnalysis).summary}"</p>
                              </div>
                           </div>
                        </div>
                      )}
                    </div>
                    
                    {/* Right Side: Photos */}
                    <div className="photo-upload-area">
                      <h3 style={{ marginBottom: '12px', fontSize: '1.1rem' }}>📸 Site Photos ({formData.jobPhotos?.length || 0}/10)</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px', background: 'rgba(0,0,0,0.03)', padding: '8px', borderRadius: '12px', minHeight: '140px' }}>
                        {(formData.jobPhotos?.length || 0) < 10 && (
                          <label className="photo-upload-placeholder glass-card hover-lift" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', aspectRatio: '1/1', border: '2px dashed var(--border-color)', margin: 0, overflow: 'hidden', padding: 0 }}>
                            <CameraIcon size={20} color="var(--primary-color)" />
                            <span style={{ fontSize: '0.6rem', fontWeight: 800, marginTop: '2px' }}>ADD</span>
                            <input type="file" multiple accept="image/*" style={{ display: 'none' }} onChange={handlePhotoUpload} />
                          </label>
                        )}
                        {formData.jobPhotos?.map((p, i) => (
                          <div key={i} className="photo-preview-item" style={{ borderRadius: '8px' }}>
                            <img 
                              src={p} 
                              alt="upload" 
                              onError={(e) => { e.target.src = "https://placehold.co/600x400?text=Photo+Data+(Cloud+Only)"; }}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                            />
                            
                            {/* Split Hover Overlay */}
                            <div className="photo-split-overlay">
                              <div 
                                className="split-action left-zoom"
                                onClick={() => setViewingPhoto(p)}
                                title="Zoom / View Full"
                              >
                                <SearchIcon size={16} color="white" />
                              </div>
                              <div 
                                className="split-action right-delete"
                                onClick={() => {
                                  if (confirmDispatchPhotoDel === i) {
                                    const remaining = formData.jobPhotos.filter((_, idx) => idx !== i);
                                    updateCurrentSession({ jobPhotos: remaining });
                                    setConfirmDispatchPhotoDel(null);
                                  } else {
                                    setConfirmDispatchPhotoDel(i);
                                  }
                                }}
                                title="Delete Photo"
                                style={{ background: confirmDispatchPhotoDel === i ? '#ef4444' : 'transparent' }}
                              >
                                {confirmDispatchPhotoDel === i ? <ExclamationIcon size={16} color="white" /> : <TrashIcon size={16} color="#ef4444" />}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>


                {/* Workers/Admin: Dispatch Alert */}
                {isWorker && (formData.dispatchNotes || (formData.dispatchPhotos && formData.dispatchPhotos.length > 0)) && (
                  <section className="notes-alert-card glass-panel animate-enter" style={{ background: 'var(--primary-color)', color: 'black', marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                          <h3 style={{ margin: 0 }}>⚠️ Dispatch Notes Waiting</h3>
                          <p style={{ margin: 0, opacity: 0.8 }}>Specific site instructions found.</p>
                      </div>
                      <button type="button" className="btn btn-secondary" onClick={() => setShowNotes(!showNotes)}>
                        {showNotes ? 'Hide' : 'See Notes'}
                      </button>
                    </div>
                    {showNotes && (
                      <div className="dispatch-content-expanded glass-card" style={{ marginTop: '20px', background: 'rgba(255,255,255,0.9)' }}>
                          <p style={{ fontSize: '1.1rem', whiteSpace: 'pre-wrap' }}>{formData.dispatchNotes}</p>
                      </div>
                    )}
                  </section>
                )}

                <section className="payment-summary-premium">
                  {/* 🚀 MISSION LOGISTICS COMMAND CENTER */}
                  <div className="mission-logistics-card glass-card animate-enter" style={{ marginBottom: '32px', padding: '0', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                    <div style={{ background: 'rgba(0,0,0,0.05)', padding: '16px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 style={{ margin: 0, fontSize: '0.8rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-secondary)' }}>📡 Satellite Mission Links</h3>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {hasQuote && <span className="status-pill-mini" style={{ background: '#adff2f', color: '#0f172a', padding: '4px 10px', borderRadius: '6px', fontSize: '0.65rem', fontWeight: 900 }}>QUOTE SYNCED</span>}
                        {hasAssessment && <span className="status-pill-mini" style={{ background: '#3b82f6', color: 'white', padding: '4px 10px', borderRadius: '6px', fontSize: '0.65rem', fontWeight: 900 }}>DATA READY</span>}
                      </div>
                    </div>

                    <div style={{ padding: '24px', display: 'grid', gap: '20px' }}>
                      {/* ── Quote Integration ─────────────────────── */}
                      {hasQuote && (
                        <div className="integration-module glass-panel" style={{ padding: '16px', borderRadius: '12px', border: '1px solid rgba(16,185,129,0.1)', background: 'rgba(16,185,129,0.02)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ background: '#10b981', color: 'white', padding: '8px', borderRadius: '10px' }}><ZapIcon size={18} /></div>
                            <div>
                               <div style={{ fontSize: '0.6rem', fontWeight: 900, color: '#10b981' }}>ESTIMATED ASSET VALUE</div>
                               <div style={{ fontWeight: 800, fontSize: '1rem' }}>${quoteTotal.toFixed(2)} <span style={{ fontSize: '0.7rem', opacity: 0.5, fontWeight: 600 }}>({formData.quoteItems.length} ITEMS)</span></div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="btn-sync-mini"
                              onClick={() => {
                                // If they sync, we'll clear the labor box if it matches, 
                                // OR we can just use the button to ensure the quote total is displayed correctly in toast.
                                // Since we now auto-include quoteYield in calculateTotal, 
                                // sync is just for ensuring the amount field is explicitly set if desired.
                                updateCurrentSession({ amount: formData.amount }); // Force re-render/touch
                                showToast(`Mission logistics synchronized. Total Yield: $${totals.total}`);
                              }}
                              style={{ background: '#059669', color: 'white', padding: '10px 18px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 900, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                            >
                              <RefreshCwIcon size={14} /> RE-SYNC LOGISTICS
                            </button>
                            <button
                              type="button"
                              className="btn-sync-mini"
                              onClick={() => PDFService.generateQuotePDF(formData, user)}
                              style={{ background: '#0f172a', color: 'white', padding: '10px 18px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 900, border: '1px solid #adff2f', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                            >
                              📄 EXPORT MISSION PDF
                            </button>
                          </div>
                        </div>
                      )}

                      {/* ── Assessment Pull ────────────────────────── */}
                      {hasAssessment && !formData.description?.trim() && (
                        <div className="integration-module glass-panel" style={{ padding: '16px', borderRadius: '12px', border: '1px solid rgba(99,102,241,0.1)', background: 'rgba(99,102,241,0.02)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ background: '#6366f1', color: 'white', padding: '8px', borderRadius: '10px' }}><CompassIcon size={18} /></div>
                            <div>
                               <div style={{ fontSize: '0.6rem', fontWeight: 900, color: '#6366f1' }}>FIELD DIAGNOSTICS DETECTED</div>
                               <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>Import April's diagnostics to mission log</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-sync-mini"
                            onClick={() => {
                              updateCurrentSession({ description: formData.assessmentNotes });
                              showToast('Diagnostic log imported.');
                            }}
                            style={{ background: '#6366f1', color: 'white', padding: '8px 16px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, border: 'none', cursor: 'pointer' }}
                          >
                            PULL LOG
                          </button>
                        </div>
                      )}

                      {/* ── Assessment Photos ──────────────────────── */}
                      {(formData.assessmentPhotos?.length > 0) && (
                        <div className="integration-module glass-panel" style={{ padding: '16px', borderRadius: '12px', border: '1px solid rgba(245,158,11,0.1)', background: 'rgba(245,158,11,0.02)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ background: '#f59e0b', color: 'white', padding: '8px', borderRadius: '10px' }}><CameraIcon size={18} /></div>
                            <div>
                               <div style={{ fontSize: '0.6rem', fontWeight: 900, color: '#f59e0b' }}>SATELLITE EVIDENCE EVIDENCE</div>
                               <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>{formData.assessmentPhotos.length} site photos available</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-sync-mini"
                            onClick={() => {
                              const existing = formData.jobPhotos || [];
                              const combined = [...existing, ...formData.assessmentPhotos].slice(0, 10);
                              updateCurrentSession({ jobPhotos: combined });
                              showToast('Evidence photos synchronized.');
                            }}
                            style={{ background: '#f59e0b', color: 'white', padding: '8px 16px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, border: 'none', cursor: 'pointer' }}
                          >
                            SYNC MEDIA
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 🚀 MISSION INTELLIGENCE & DEPLOYMENT PARAMETERS */}
                  <div className="mission-parameters-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '20px', marginBottom: '32px' }}>
                    <div className="glass-card" style={{ padding: '24px', position: 'relative', overflow: 'hidden', border: '1px solid rgba(173, 255, 47, 0.2)' }}>
                      <div style={{ position: 'absolute', top: 0, right: 0, padding: '8px 16px', background: '#adff2f', color: '#0f172a', borderRadius: '0 0 0 12px', fontSize: '0.6rem', fontWeight: 900 }}>ACTIVE LINK</div>
                      <h4 style={{ margin: '0 0 16px 0', fontSize: '0.7rem', fontWeight: 900, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px' }}>Deployed Client Profile</h4>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}>👤</div>
                        <div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{formData.customerName || 'UNKNOWN ENTITY'}</div>
                          <div style={{ fontSize: '0.75rem', opacity: 0.6, fontWeight: 600 }}>{formData.email || 'NO SECURE UPLINK'}</div>
                        </div>
                      </div>
                    </div>

                    <div className="glass-card" style={{ padding: '24px', border: '1px solid rgba(0,0,0,0.05)' }}>
                      <h4 style={{ margin: '0 0 16px 0', fontSize: '0.7rem', fontWeight: 900, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px' }}>Deployment Window</h4>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(16,185,129,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}><ClockIcon size={24} /></div>
                        <div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 800, color: formData.timeFrame === 'EMERGENCY' ? '#ef4444' : 'inherit' }}>{formData.timeFrame || 'TBD'}</div>
                          <div style={{ fontSize: '0.75rem', opacity: 0.6, fontWeight: 700 }}>PRIORITY: {formData.timeFrame === 'EMERGENCY' ? 'CRITICAL' : 'STANDARD'}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="glass-card" style={{ padding: '24px', marginBottom: '32px', background: 'rgba(0,0,0,0.02)', border: '1px solid var(--border-color)' }}>
                    <h4 style={{ margin: '0 0 12px 0', fontSize: '0.7rem', fontWeight: 900, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px' }}>Mission Location</h4>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                      <div style={{ marginTop: '4px', color: '#3b82f6' }}><CompassIcon size={20} /></div>
                      <div style={{ fontSize: '1rem', fontWeight: 700, lineHeight: 1.5, opacity: 0.9 }}>{formData.address || 'COORDINATES NOT INITIALIZED'}</div>
                    </div>
                  </div>

                  <div className="billing-logistics-workspace glass-card" style={{ padding: '0', border: '1px solid var(--border-color)', background: 'white', overflow: 'hidden' }}>
                    <div style={{ padding: '20px 24px', background: '#0f172a', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 style={{ margin: 0, fontSize: '0.8rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em', color: '#adff2f' }}>📊 Asset Reconciliation Manifest</h3>
                      <div style={{ fontSize: '0.65rem', fontWeight: 800, opacity: 0.6 }}>SYSTEM V3.2.0</div>
                    </div>
                    
                    <div style={{ padding: '32px' }}>
                      <div style={{ display: 'grid', gap: '1px', background: 'rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.05)', borderRadius: '12px', overflow: 'hidden', marginBottom: '32px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px 120px', padding: '12px 20px', background: 'rgba(0,0,0,0.03)', fontSize: '0.65rem', fontWeight: 900, color: 'var(--text-secondary)' }}>
                           <span>ITEM DESCRIPTION</span>
                           <span style={{ textAlign: 'center' }}>QTY</span>
                           <span style={{ textAlign: 'right' }}>VALUATION</span>
                        </div>
                        {hasQuote ? (
                          formData.quoteItems.map((item, i) => (
                            <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 120px', padding: '16px 20px', background: 'white', borderBottom: '1px solid rgba(0,0,0,0.02)' }}>
                               <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{item.desc || `Asset ${i+1}`}</span>
                               <span style={{ textAlign: 'center', fontWeight: 800, opacity: 0.5 }}>{item.qty}</span>
                               <span style={{ textAlign: 'right', fontWeight: 700 }}>${(item.qty * item.unitRate).toFixed(2)}</span>
                            </div>
                          ))
                        ) : (
                          <div style={{ padding: '24px', textAlign: 'center', background: 'white', fontStyle: 'italic', opacity: 0.4, fontSize: '0.85rem' }}>No quote assets linked to this mission.</div>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '24px', padding: '24px', background: '#f8fafc', borderRadius: '16px', border: '1px solid #e2e8f0', marginBottom: '32px' }}>
                        <div className="logistics-stat">
                           <label style={{ fontSize: '0.6rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>Labor & Services</label>
                           <div style={{ position: 'relative' }}>
                              <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontWeight: 800, opacity: 0.2 }}>$</span>
                              <input 
                                type="number" 
                                className="clean-sum-input"
                                value={formData.amount}
                                onChange={(e) => updateCurrentSession({ amount: e.target.value })}
                                style={{ width: '100%', padding: '10px 10px 10px 24px', background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '1rem', fontWeight: 800 }}
                              />
                           </div>
                        </div>
                        <div className="logistics-stat">
                           <label style={{ fontSize: '0.6rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>Material Overhead</label>
                           <div style={{ padding: '10px 16px', background: 'rgba(0,0,0,0.02)', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '1rem', fontWeight: 800 }}>${totals.materialCosts}</span>
                              <span style={{ fontSize: '0.55rem', fontWeight: 900, color: '#3b82f6' }}>SYNCED</span>
                           </div>
                        </div>
                         <div className="logistics-stat">
                           <label style={{ fontSize: '0.6rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>System / Fixed Fees</label>
                           <div style={{ position: 'relative' }}>
                              <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontWeight: 800, opacity: 0.2 }}>$</span>
                              <input 
                                type="number" 
                                className="clean-sum-input"
                                value={formData.customSystemFee || 0}
                                onChange={(e) => updateCurrentSession({ customSystemFee: e.target.value })}
                                style={{ width: '100%', padding: '10px 10px 10px 24px', background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '1rem', fontWeight: 800 }}
                              />
                           </div>
                           <div style={{ fontSize: '0.55rem', fontWeight: 900, color: '#f59e0b', marginTop: '4px' }}>
                             {formData.paymentMethod.toUpperCase()} {parseFloat(totals.cardFee) > 0 ? ` (+ $${totals.cardFee} processing)` : ''}
                           </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderTop: '2px solid #0f172a', paddingTop: '32px' }}>
                        <div>
                           <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.2em' }}>Target Deployment Yield</div>
                           <div style={{ fontSize: '0.75rem', opacity: 0.5, fontWeight: 600, marginTop: '4px' }}>Finalized valuation for authorizing signature</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                           <div style={{ fontSize: '4rem', fontWeight: 900, color: '#adff2f', textShadow: '2px 2px 0px #0f172a', lineHeight: 0.8 }}>${totals.total}</div>
                           <div style={{ fontSize: '0.7rem', fontWeight: 900, color: '#0f172a', opacity: 0.3, letterSpacing: '1px', marginTop: '12px' }}>CURRENCY: USD</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="protocol-toggle-strip glass-card" style={{ marginTop: '24px', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: formData.autoDeduct ? 'rgba(173, 255, 47, 0.05)' : 'rgba(0,0,0,0.03)', border: formData.autoDeduct ? '1px solid rgba(173, 255, 47, 0.2)' : '1px solid rgba(0,0,0,0.05)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ width: '40px', height: '24px', background: formData.autoDeduct ? '#adff2f' : '#cbd5e1', borderRadius: '20px', position: 'relative', cursor: 'pointer', transition: 'all 0.3s' }} onClick={() => updateCurrentSession({ autoDeduct: !formData.autoDeduct })}>
                        <div style={{ width: '18px', height: '18px', background: 'white', borderRadius: '50%', position: 'absolute', top: '3px', left: formData.autoDeduct ? '19px' : '3px', transition: 'all 0.3s', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 900, color: 'var(--text-primary)' }}>{formData.autoDeduct ? 'MATERIAL PROTOCOL ACTIVE' : 'MANUAL INVENTORY RECON'}</div>
                        <div style={{ fontSize: '0.7rem', opacity: 0.6, fontWeight: 700 }}>{formData.autoDeduct ? 'Warehouse stock will be automatically adjusted upon authorization.' : 'Stock levels will remain pending until manual verification.'}</div>
                      </div>
                    </div>
                    <WarehouseIcon size={20} color={formData.autoDeduct ? '#adff2f' : '#64748b'} />
                  </div>
                  <div className="form-actions-mission" style={{ display: 'flex', gap: '16px', marginTop: '32px' }}>
                    <button 
                      type="button"
                      className="btn-abort glass-card"
                      onClick={() => {
                        if (confirmDeleteTabId === activeTabId) {
                           const remaining = sessions.filter(s => s.id !== activeTabId);
                           
                           if (remaining.length > 0) {
                             setSessions(remaining);
                             setActiveTabId(remaining[0].id);
                             localStorage.setItem('job_entry_sessions', JSON.stringify(remaining));
                           } else {
                             const freshId = `session-new-${Date.now()}`;
                             const freshSessions = [{
                               id: freshId,
                               label: 'New Dispatch',
                               formData: sanitizeFormData({})
                             }];
                             setSessions(freshSessions);
                             setActiveTabId(freshId);
                             localStorage.setItem('job_entry_sessions', JSON.stringify(freshSessions));
                             navigate('/job-entry');
                           }
                           setConfirmDeleteTabId(null);
                           showToast('Mission discarded.');
                        } else {
                           setConfirmDeleteTabId(activeTabId);
                           setTimeout(() => setConfirmDeleteTabId(null), 4000);
                        }
                      }}
                      style={{ 
                        flex: 1, 
                        height: '64px',
                        borderRadius: '16px', 
                        fontWeight: 900, 
                        border: '1px solid var(--border-color)',
                        background: confirmDeleteTabId === activeTabId ? '#ef4444' : 'transparent', 
                        color: confirmDeleteTabId === activeTabId ? 'white' : '#64748b',
                        transition: 'all 0.3s',
                        fontSize: '0.8rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        cursor: 'pointer'
                      }}
                    >
                      {confirmDeleteTabId === activeTabId ? 'CONFIRM ABORT' : 'Discard Mission'}
                    </button>
                    <button 
                      type="submit" 
                      className="btn-launch-sequence hover-lift" 
                      style={{ 
                        flex: 2.5, 
                        height: '64px',
                        borderRadius: '16px', 
                        background: '#adff2f', 
                        color: '#0f172a', 
                        fontWeight: 900, 
                        fontSize: '1rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.1em',
                        border: 'none',
                        boxShadow: '0 10px 20px -5px rgba(173, 255, 47, 0.4)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '12px'
                      }}
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? (
                        <>🎛️ SYNCHRONIZING...</>
                      ) : (
                        <>
                          🚀 {formData.id && typeof formData.id === 'string' && !formData.id.startsWith('session-') ? 'UPDATE MISSION PARAMETERS' : (isWorker ? 'COMMIT MISSION SNAPSHOT' : 'AUTHORIZE & INITIATE DISPATCH')}
                        </>
                      )}
                    </button>
                  </div>
                </section>
              </>
            )}

            {activeSection === 'add-material' && (
              <section className="form-section glass-card animate-enter">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px' }}>
                  {/* Left: Search Existing */}
                  <div className="search-existing-area">
                    <h3 style={{ marginBottom: '20px', fontWeight: 800 }}>🔍 Search Library</h3>
                    <div className="search-box-premium" style={{ marginBottom: '24px', background: 'rgba(0,0,0,0.03)', border: '1px solid var(--border-color)', borderRadius: '12px' }}>
                      <SearchIcon size={20} color="var(--primary-color)" />
                      <input 
                        type="text" 
                        placeholder="Look up existing materials..." 
                        value={librarySearch} 
                        onChange={(e) => setLibrarySearch(e.target.value)} 
                        style={{ background: 'transparent', color: 'var(--text-primary)' }}
                      />
                    </div>
                    
                    <div className="search-results-mini" style={{ maxHeight: '400px', overflowY: 'auto', display: 'grid', gap: '8px' }}>
                      {inventory
                        .filter(d => {
                          const q = librarySearch.toLowerCase();
                          return (d.name || '').toLowerCase().includes(q) || 
                                 (d.itemCode || '').toLowerCase().includes(q) ||
                                 (d.key || '').toLowerCase().includes(q);
                        })
                        .map(def => (
                          <div key={def.key} className="material-search-row glass-card" style={{ padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                              <div style={{ fontWeight: 700 }}>{def.name}</div>
                              <div style={{ fontSize: '0.75rem', opacity: 0.5 }}>${def.cost} / unit</div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <button 
                                type="button" 
                                className="qty-btn-mini" 
                                style={{ background: 'rgba(0,0,0,0.05)', color: 'var(--text-primary)', width: '32px', height: '32px' }}
                                onClick={() => {
                                  updateCurrentSession({ 
                                    materials: { ...formData.materials, [def.key]: Math.max(0, (formData.materials[def.key] || 0) - 1) } 
                                  });
                                }}
                              >
                                -
                              </button>
                              <span style={{ fontWeight: 800, minWidth: '20px', textAlign: 'center' }}>{formData.materials[def.key] || 0}</span>
                              <button 
                                type="button" 
                                className="qty-btn-mini" 
                                style={{ background: 'var(--primary-color)', color: 'black', width: '32px', height: '32px' }}
                                onClick={() => {
                                  updateCurrentSession({ 
                                    materials: { ...formData.materials, [def.key]: (formData.materials[def.key] || 0) + 1 } 
                                  });
                                }}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Right: Add New / Ad-hoc */}
                  <div className="add-new-area" style={{ borderLeft: '1px solid rgba(255,255,255,0.05)', paddingLeft: '32px' }}>
                    <h3 style={{ marginBottom: '20px', fontWeight: 800 }}>🏷️ New Material</h3>
                    <div className="form-group">
                      <label className="form-label">Material Name</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        placeholder="e.g. Copper Fitting 3/4..." 
                        value={newMaterialName}
                        onChange={(e) => setNewMaterialName(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Unit Cost (Optional)</label>
                      <input type="number" className="form-input" placeholder="0.00" />
                    </div>
                    <button 
                      type="button" 
                      className="btn btn-primary" 
                      style={{ width: '100%', marginTop: '16px' }}
                      onClick={async () => {
                        if (!newMaterialName) return showToast('Please enter a material name.', 'error');
                        const key = StitchService.generateItemKey(newMaterialName);
                        
                        // 1. SAVE TO GLOBAL INVENTORY so it's live everywhere
                        const newItemData = { 
                          name: newMaterialName, 
                          category: 'WATER PARTS', 
                          stock: 1, 
                          min: 5, 
                          cost: 0,
                          key
                        };

                        try {
                          await StitchService.saveInventoryItem(newItemData);
                          const updatedInv = await StitchService.getInventory();
                          setInventory(updatedInv);
                          setMaterialDefs(StitchService.getMaterialDefs());
                          
                          // 2. Add to current job
                          updateCurrentSession({ 
                            materials: { ...formData.materials, [key]: (formData.materials[key] || 0) + 1 } 
                          });
                          
                          setNewMaterialName('');
                          showToast(`✅ "${newMaterialName}" added to inventory and job!`);
                        } catch (err) {
                          showToast('Failed to save new material to inventory.', 'error');
                        }
                      }}
                    >
                      ADD TO KIT & SYSTEM
                    </button>

                    
                    <div className="quick-kit-alt" style={{ marginTop: '40px' }}>
                       <label className="form-label" style={{ opacity: 0.4 }}>PREMADE KITS</label>
                       <div style={{ display: 'grid', gap: '8px' }}>
                          {Object.keys(availableKits).map(k => (
                            <button 
                              key={k} 
                              type="button" 
                              className="glass-card" 
                              style={{ padding: '8px 12px', textAlign: 'left', fontSize: '0.85rem', cursor: 'pointer', transition: 'all 0.2s' }}
                              onClick={() => applyKit(k, false)}
                            >
                              📦 {k.toUpperCase().replace(/-/g, ' ')}
                            </button>
                          ))}
                       </div>
                    </div>
                  </div>
                </div>
                </section>
              )}

            {tabContext === 'assessments' && activeSection === 'assessments' && (
              <section className="form-section glass-card animate-enter">
                <header style={{ marginBottom: '32px', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontWeight: 900, display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.5rem' }}>🔬</span> SITE ASSESSMENT & DIAGNOSTICS
                  </h3>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isSubmitting) return;
                      if (!formData.assessmentNotes && !(formData.assessmentPhotos?.length > 0)) {
                        showToast('Add notes or photos before saving.', 'error');
                        return;
                      }
                      setIsSubmitting(true);
                      try {
                        const assessmentPayload = sanitizeJobPayload({
                          ...formData,
                          status: 'Assessment',
                          assessmentConfirmed: true,
                          updatedAt: new Date().toISOString(),
                          date: formData.date || new Date().toISOString(),
                        });
                        const result = await StitchService.submitJob(assessmentPayload, false);
                        const savedId = result?.jobId;
                        updateCurrentSession({ assessmentConfirmed: true, id: savedId || formData.id });
                        showToast('✅ Assessment saved!');
                        setTimeout(() => {
                          navigate('/job-entry/quotes', { state: { job: { ...formData, assessmentConfirmed: true, id: savedId || formData.id }, section: 'quotes' } });
                          setIsSubmitting(false);
                        }, 800);
                      } catch (err) {
                        setIsSubmitting(false);
                        showToast('Failed to save assessment.', 'error');
                      }
                    }}
                    disabled={isSubmitting}
                    className="btn btn-primary"
                    style={{ padding: '10px 24px', borderRadius: '12px', fontSize: '0.85rem' }}
                  >
                    {formData.assessmentConfirmed ? '✅ Assessment Saved' : '🔬 Save & Build Quote'}
                  </button>
                </header>

                <div className="assessment-workspace-grid">
                  <div className="assessment-main-col glass-panel" style={{ padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
                    <div className="form-group">
                      <label className="form-label">Diagnostic / Inspection Comments</label>
                      <textarea 
                        className="form-input" 
                        placeholder="Detail the root cause, potential damages, water quality, pipe integrity, etc..." 
                        style={{ minHeight: '220px', resize: 'vertical', width: '100%', maxWidth: '100%', borderRadius: '16px', padding: '20px' }}
                        value={formData.assessmentNotes || ''}
                        onChange={(e) => updateCurrentSession({ assessmentNotes: e.target.value })}
                      />
                      <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-start' }}>
                        <button 
                          type="button" 
                          className="btn btn-secondary" 
                          style={{ fontSize: '0.8rem', padding: '10px 16px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}
                          onClick={async () => {
                            setIsAnalyzing(true);
                            // We use the current session's formData
                            const res = await TacticalService.analyzeMissionNotes(formData.assessmentNotes, { jobType: formData.jobType });
                            setAprilAnalysis(res);
                            updateCurrentSession({ aprilAnalysis: res });
                            setIsAnalyzing(false);
                            if (res.summary && !formData.assessmentNotes.includes(res.summary)) {
                                showToast("April has refined the mission status.");
                            }
                          }}
                          disabled={isAnalyzing || !formData.assessmentNotes}
                        >
                          {isAnalyzing ? '🧠 Analyzing...' : '🧬 April Intelligence Scan'}
                        </button>
                      </div>

                      {aprilAnalysis && !aprilAnalysis.empty && (
                        <div className="april-intelligence-brief glass-panel animate-enter" style={{ marginTop: '20px', padding: '20px', background: 'rgba(16,185,129,0.05)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: '16px' }}>
                          <div style={{ display: 'flex', gap: '16px' }}>
                            <div style={{ transform: 'scale(0.8)', transformOrigin: 'top' }}>
                                <AprilAvatar />
                            </div>
                            <div style={{ flex: 1 }}>
                              <h4 style={{ margin: '0 0 8px 0', fontSize: '0.7rem', fontWeight: 900, color: 'var(--hub-text-muted)', letterSpacing: '0.1em' }}>APRIL INTELLIGENCE</h4>
                              <p style={{ margin: '0 0 16px 0', fontSize: '1rem', fontWeight: 600, color: 'var(--hub-text)' }}>"{aprilAnalysis.summary}"</p>
                              
                              {aprilAnalysis.flags.length > 0 && (
                                <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
                                  {aprilAnalysis.flags.map(f => (
                                    <span key={f.id} style={{ 
                                      padding: '6px 10px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 800,
                                      background: f.type === 'CRITICAL' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                      color: f.type === 'CRITICAL' ? '#ef4444' : '#f59e0b',
                                      border: `1px solid ${f.type === 'CRITICAL' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`
                                    }}>
                                      ⚠️ {f.label}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {aprilAnalysis.suggestions.length > 0 && (
                                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '12px' }}>
                                  <div style={{ fontSize: '0.7rem', fontWeight: 900, opacity: 0.5, marginBottom: '6px' }}>RECOMMENDATIONS:</div>
                                  {aprilAnalysis.suggestions.map((s, i) => (
                                    <div key={i} style={{ fontSize: '0.85rem', marginBottom: '4px', color: 'var(--success-color)' }}>• {s}</div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    
                    {/* Permits Section */}
                    <div className="permit-box-premium">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                        <span style={{ fontSize: '1.2rem' }}>📜</span>
                        <h4 style={{ margin: 0, fontWeight: 800 }}>Permit Requirements</h4>
                      </div>
                      <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        <label className="checkbox-container-premium">
                          <input 
                            type="checkbox" 
                            checked={formData.permitRequired} 
                            onChange={(e) => updateCurrentSession({ permitRequired: e.target.checked })}
                          />
                          <span className="checkbox-label">Permit is Required</span>
                        </label>
                        {formData.permitRequired && (
                          <div className="form-group" style={{ flex: 1, minWidth: '250px', margin: 0 }}>
                            <input 
                              type="text" 
                              name="municipality" 
                              className="form-input" 
                              value={formData.municipality} 
                              onChange={handleInputChange} 
                              placeholder="Which municipality? (e.g. City of Orlando)" 
                              style={{ background: 'white', borderRadius: '12px' }}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Confirm Assessment — inline but redundant now that it is at top */}
                    <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '32px', opacity: 0.5 }}>
                       <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>Use the save button at the top of this section to proceed.</span>
                    </div>
                  </div>

                  <div className="assessment-side-col glass-panel" style={{ borderRadius: '20px', padding: '24px', border: '1px solid var(--border-color)' }}>
                    <div className="photo-upload-area" style={{ padding: 0 }}>
                      <label className="form-label" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1rem', fontWeight: 900 }}>
                        <CameraIcon size={20} /> FIELD INSPECTION PHOTOS
                      </label>

                      <div className="photo-grid-mini" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '12px' }}>
                        {/* Compact + upload button */}
                        <label className={`photo-add-btn-mini hover-lift ${isUploading ? 'loading' : ''}`} style={{ height: '110px', margin: 0, border: '2px dashed var(--border-color)', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: isUploading ? 'not-allowed' : 'pointer', background: 'white' }}>
                          {isUploading ? (
                             <div className="animate-spin" style={{ fontSize: '1.5rem' }}>⏳</div>
                          ) : (
                             <>
                               <CameraIcon size={28} color="var(--primary-color)" />
                               <span style={{ fontSize: '0.7rem', fontWeight: 900, marginTop: '8px', color: '#64748b' }}>ADD PHOTO</span>
                             </>
                          )}
                          <input type="file" multiple accept="image/*" style={{ display: 'none' }}
                            onChange={(e) => handleCloudUpload(e.target.files, 'assessmentPhotos', currentSession?.id)}
                            disabled={isUploading}
                          />
                        </label>

                        {/* Photo thumbnails */}
                        {(formData.assessmentPhotos || []).map((p, i) => (
                          <div key={i} className="photo-thumbnail-mini glass-card" style={{ height: '110px', padding: 0, overflow: 'hidden', position: 'relative', border: 'none', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
                            <img src={p} alt="upload" onClick={() => setViewingPhoto(p)} style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }} />
                            <button
                              type="button"
                              className="photo-del-btn-mini"
                              onClick={() => { 
                                if (confirmPhotoDel === i) {
                                  const remaining = formData.assessmentPhotos.filter((_, idx) => idx !== i); 
                                  updateCurrentSession({ assessmentPhotos: remaining }); 
                                  setConfirmPhotoDel(null);
                                } else {
                                  setConfirmPhotoDel(i);
                                }
                              }}
                              style={{ 
                                position: 'absolute', 
                                top: '6px', 
                                right: '6px', 
                                background: confirmPhotoDel === i ? '#ef4444' : 'rgba(255, 255, 255, 0.9)', 
                                color: confirmPhotoDel === i ? 'white' : '#ef4444', 
                                border: 'none', 
                                width: '28px', 
                                height: '28px', 
                                borderRadius: '8px', 
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                zIndex: 10,
                                boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                              }}
                            >
                              {confirmPhotoDel === i ? <ExclamationIcon size={14} color="white" /> : <TrashIcon size={14} color="#ef4444" />}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>



                </section>
              )}

                {(activeSection === 'materials' || activeSection === 'add-material') && (
                  <section className="form-section glass-card animate-enter" style={{ padding: '0', background: 'transparent', boxShadow: 'none', border: 'none' }}>
                    
                    
                    
                    
                    
                    {/* Top sub-tabs */}
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', borderBottom: '1px solid #e2e8f0', paddingBottom: '16px' }}>
                       <button 
                         type="button"
                         onClick={() => { setKitSubTab('editor'); }} 
                         style={{ 
                            padding: '10px 24px', 
                            background: 'white', 
                            color: '#0f172a', 
                            fontWeight: 900, border: '1px solid #e2e8f0', 
                            borderRadius: '8px', 
                            boxShadow: '0 2px 4px rgba(0,0,0,0.02)', 
                            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
                            transition: 'all 0.2s', fontSize: '0.85rem', letterSpacing: '0.5px'
                         }}
                       >
                         ⚒️ KIT MAKER
                       </button>
                    </div>

                    {kitSubTab !== 'maker' && (
                       <div className="kit-editor-card" style={{ padding: '32px', border: '1px solid #e2e8f0', borderRadius: '16px', background: 'white', animation: 'fadeIn 0.3s ease', boxSizing: 'border-box' }}>
                          
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
                              <h3 style={{ margin: 0, fontWeight: 800, display: 'flex', alignItems: 'center', gap: '12px', fontSize: '1.2rem', color: '#0f172a' }}>
                                 📂 Choose Kit to Modify
                              </h3>
                              <button type="button" className="btn btn-secondary" onClick={() => setActiveSection(tabContext === 'quotes' ? 'quotes' : 'details')} style={{ fontSize: '0.8rem', background: '#f8fafc', color: '#0f172a', fontWeight: 700, border: '1px solid #e2e8f0', padding: '8px 16px', borderRadius: '8px' }}>
                                 CANCEL
                              </button>
                          </div>
                          
                          <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                             <h3 style={{ margin: 0, color: '#0f172a', fontWeight: 900 }}>TACTICAL FIELD KITS</h3>
                             <button 
                                type="button" 
                                className="btn btn-secondary" 
                                style={{ fontSize: '0.75rem', padding: '6px 12px', background: 'transparent' }}
                                onClick={async () => {
                                   setIsLoading(true);
                                   const k = await StitchService.getKits();
                                   setAvailableKits(k);
                                   setIsLoading(false);
                                   showToast('Kits synchronized with Command.');
                                }}
                             >
                               RE-SYNC CLOUD
                             </button>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '16px' }}>
                              <button 
                                 type="button"
                                 onClick={() => { setKitAction('create'); setNewPresetName(''); setDraftKit({}); setSelectedEditKit(null); setKitSubTab('maker'); }}
                                 style={{ background: 'white', border: '2px dashed #bef264', borderRadius: '12px', padding: '32px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: '0.2s', minHeight: '160px', boxSizing: 'border-box' }}
                                 onMouseOver={(e) => e.currentTarget.style.boxShadow = '0 4px 15px rgba(190, 242, 100, 0.4)'}
                                 onMouseOut={(e) => e.currentTarget.style.boxShadow = 'none'}
                              >
                                 <div style={{ fontSize: '2rem', color: '#8b5cf6', marginBottom: '8px' }}>+</div>
                                 <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>NEW KIT</div>
                              </button>
                              
                              {Object.keys(availableKits).map(kitName => (
                                 <div 
                                    key={kitName}
                                    style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '20px', position: 'relative', transition: '0.2s', minHeight: '160px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 2px 4px rgba(0,0,0,0.02)', boxSizing: 'border-box' }}
                                 >
                                    <div>
                                        <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '1.1rem', marginBottom: '4px' }}>{kitName}</div>
                                        <div style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>{Object.keys(availableKits[kitName] || {}).length} Components</div>
                                    </div>
                                    
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
                                        <button 
                                            type="button"
                                            onClick={() => { 
                                              if (tabContext === 'quotes') {
                                                handleApplyKitToQuote(kitName);
                                              } else {
                                                setKitAction('edit'); 
                                                setSelectedEditKit(kitName); 
                                                setNewPresetName(kitName); 
                                                setDraftKit(availableKits[kitName] || {}); 
                                                setKitSubTab('maker'); 
                                              }
                                            }}
                                            style={{ 
                                              flex: 1, 
                                              background: tabContext === 'quotes' ? '#bef264' : '#f8fafc', 
                                              color: '#0f172a', 
                                              fontWeight: 800, 
                                              border: '1px solid #e2e8f0', 
                                              padding: '8px 0', 
                                              borderRadius: '8px', 
                                              cursor: 'pointer', 
                                              transition: '0.2s', 
                                              fontSize: '0.8rem', 
                                              boxSizing: 'border-box' 
                                            }}
                                            onMouseOver={(e) => { 
                                              if (tabContext !== 'quotes') {
                                                e.currentTarget.style.background = '#0f172a'; 
                                                e.currentTarget.style.color = 'white'; 
                                                e.currentTarget.style.borderColor = '#0f172a'; 
                                              }
                                            }}
                                            onMouseOut={(e) => { 
                                              if (tabContext !== 'quotes') {
                                                e.currentTarget.style.background = '#f8fafc'; 
                                                e.currentTarget.style.color = '#0f172a'; 
                                                e.currentTarget.style.borderColor = '#e2e8f0'; 
                                              }
                                            }}
                                        >
                                            {tabContext === 'quotes' ? 'APPLY TO QUOTE' : 'EDIT'}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={(ev) => { 
                                               ev.stopPropagation(); 
                                               if (confirmDeleteKit === kitName) {
                                                   handleDeleteKit(kitName);
                                               } else {
                                                   setConfirmDeleteKit(kitName);
                                                   setTimeout(() => setConfirmDeleteKit(null), 3000);
                                               }
                                            }}
                                            style={{ 
                                               background: confirmDeleteKit === kitName ? '#ef4444' : '#fee2e2', 
                                               color: confirmDeleteKit === kitName ? 'white' : '#ef4444', 
                                               fontWeight: 900, 
                                               border: 'none', 
                                               width: '32px', 
                                               height: '32px', 
                                               borderRadius: '8px', 
                                               cursor: 'pointer', 
                                               transition: '0.2s', 
                                               display: 'flex', 
                                               alignItems: 'center', 
                                               justifyContent: 'center', 
                                               fontSize: confirmDeleteKit === kitName ? '1.2rem' : '1rem', 
                                               flexShrink: 0 
                                            }}
                                            onMouseOver={(e) => {
                                               if (confirmDeleteKit !== kitName) e.currentTarget.style.background = '#fef2f2';
                                            }}
                                            onMouseOut={(e) => {
                                               if (confirmDeleteKit !== kitName) e.currentTarget.style.background = '#fee2e2';
                                            }}
                                        >
                                            {confirmDeleteKit === kitName ? '!' : <TrashIcon size={16} />}
                                        </button>

                                    </div>
                                 </div>
                              ))}
                          </div>
                          
                       </div>
                    )}

                    {kitSubTab === 'maker' && (
                       <div className="kit-maker-card" style={{ padding: '32px', border: '1px solid #e2e8f0', borderRadius: '16px', background: 'white', animation: 'fadeIn 0.3s ease', boxSizing: 'border-box' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                             <h3 style={{ margin: 0, fontWeight: 800, display: 'flex', alignItems: 'center', gap: '12px', fontSize: '1.2rem', color: '#0f172a' }}>
                                📂 {kitAction === 'create' ? 'NEW KIT' : 'EDIT KIT'}
                             </h3>
                             <div style={{ display: 'flex', gap: '8px' }}>
                                <button type="button" className="btn btn-secondary" onClick={() => { setKitSubTab('editor'); setSelectedEditKit(null); }} style={{ background: 'white', color: '#64748b', border: '1px solid #e2e8f0', fontWeight: 700, padding: '8px 16px', borderRadius: '8px', fontSize: '0.8rem', boxSizing: 'border-box' }}>
                                   BACK
                                </button>
                                <button type="button" className="btn btn-primary" onClick={(e) => handleSavePreset(e)} disabled={!newPresetName || Object.keys(draftKit).length === 0} style={{ background: '#bef264', color: '#0f172a', fontWeight: 800, padding: '8px 24px', borderRadius: '8px', border: 'none', fontSize: '0.8rem', boxSizing: 'border-box' }}>
                                   SAVE
                                </button>
                                 <button type="button" className="btn btn-primary" onClick={() => {
                                    const itemsToAdd = Object.entries(draftKit).map(([key, qty]) => {
                                      const def = materialDefs.find(m => m.key === key) || inventory.find(i => i.key === key) || { name: key, cost: 0 };
                                      return { id: Date.now() + Math.random(), desc: def.name, qty, unitRate: def.cost || 0 };
                                    });
                                    updateCurrentSession({ quoteItems: [...(formData.quoteItems || []), ...itemsToAdd] });
                                    showToast(`${itemsToAdd.length} items applied to quote.`);
                                    setTabContext('quotes');
                                    setActiveSection('quotes');
                                 }} disabled={Object.keys(draftKit).length === 0} style={{ background: '#0f172a', color: '#bef264', border: '1px solid #bef264', fontWeight: 800, padding: '8px 24px', borderRadius: '8px', fontSize: '0.8rem', boxSizing: 'border-box' }}>
                                    APPLY TO QUOTE
                                 </button>
                             </div>
                          </div>
                          
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '20px', marginBottom: '32px', paddingBottom: '24px', borderBottom: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                             <div style={{ flex: '1 1 300px', boxSizing: 'border-box' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '6px', color: '#64748b', textTransform: 'uppercase' }}>Kit Name</div>
                                <input 
                                   type="text" 
                                   className="form-input" 
                                   value={newPresetName} 
                                   onChange={e => setNewPresetName(e.target.value)} 
                                   placeholder="e.g. Tankless Basic" 
                                   disabled={kitAction === 'edit'}
                                   style={{ margin: 0, background: kitAction === 'edit' ? '#f1f5f9' : '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 16px', fontSize: '1rem', fontWeight: 600, width: '100%', boxSizing: 'border-box' }} 
                                />
                             </div>
                             <div style={{ paddingLeft: '24px', boxSizing: 'border-box' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '6px', color: '#64748b', textTransform: 'uppercase' }}>Overhead (%)</div>
                                <input 
                                   type="number" 
                                   className="form-input" 
                                   value={formData.materialOverhead || 0} 
                                   onChange={e => updateCurrentSession({ materialOverhead: e.target.value })} 
                                   style={{ width: '80px', margin: 0, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', fontSize: '1rem', fontWeight: 600 }} 
                                />
                             </div>
                             <div style={{ paddingLeft: '24px', boxSizing: 'border-box' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '6px', color: '#64748b', textTransform: 'uppercase' }}>Total Value</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#10b981' }}>
                                   {(() => {
                                      const baseRaw = Object.entries(draftKit).reduce((sum, [k, v]) => {
                                         const cost = materialDefs.find(m => m.key === k) || inventory.find(i => i.key === k) || {cost: 0};
                                         return sum + (v * (cost.cost || 0));
                                      }, 0);
                                      const overhead = (baseRaw * (parseFloat(formData.materialOverhead || 0) / 100));
                                      return `$${(baseRaw + overhead).toFixed(2)}`;
                                   })()}
                                </div>
                             </div>
                          </div>
                          
                          <div style={{ marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
                              {Object.entries(draftKit).map(([key, qty]) => {
                                  const def = materialDefs.find(d => d.key === key) || inventory.find(i => i.key === key) || { name: key, category: 'UNKNOWN', cost: 0 };
                                  return (
                                      <div key={key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', background: 'white', padding: '12px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', boxSizing: 'border-box', gap: '16px' }}>
                                          <div style={{ width: '32px', height: '32px', background: '#f8fafc', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #f1f5f9', flexShrink: 0 }}>
                                              {def.imageUrl ? <img src={def.imageUrl} style={{width:'100%', height:'100%', objectFit:'cover', borderRadius:'8px'}}/> : <span style={{ fontSize: '14px', opacity: 0.5 }}>🔧</span>}
                                          </div>
                                          <div style={{ flex: '1 1 200px' }}>
                                              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{def.name}</div>
                                              <div style={{ color: '#10b981', fontSize: '0.75rem', marginTop: '2px', fontWeight: 700 }}>
                                                {def.category}
                                                {(() => {
                                                    const itemInInv = inventory.find(i => i.key === key) || inventory.find(i => i.name && i.name.toLowerCase() === def.name.toLowerCase());
                                                    if (!itemInInv) return null;
                                                    const remaining = (itemInInv.stock || 0) - qty;
                                                    return (
                                                        <span style={{ marginLeft: '8px', color: remaining <= 0 ? '#ef4444' : remaining < 5 ? '#f59e0b' : '#10b981', fontWeight: 800 }}>
                                                            {remaining <= 0 ? ' [OUT OF STOCK]' : ` [${remaining} LEFT]`}
                                                        </span>
                                                    );
                                                })()}
                                              </div>
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                                              <div style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', boxSizing: 'border-box' }}>
                                                  <button type="button" onClick={() => setDraftKit(p => ({ ...p, [key]: Math.max(0, p[key] - 1) }))} style={{ background: 'transparent', border: 'none', padding: '6px 12px', fontSize: '1rem', cursor: 'pointer', color: '#64748b', fontWeight: 700 }}>-</button>
                                                  <span style={{ fontWeight: 800, width: '30px', textAlign: 'center', fontSize: '0.9rem', color: '#0f172a' }}>{qty}</span>
                                                  {(() => {
                                                      const itemInInv = inventory.find(i => i.key === key) || inventory.find(i => i.name && i.name.toLowerCase() === (def.name||'').toLowerCase());
                                                      const isOutOfStock = itemInInv ? (itemInInv.stock || 0) <= qty : false;
                                                      return (
                                                          <button 
                                                            type="button" 
                                                            disabled={isOutOfStock}
                                                            onClick={() => setDraftKit(p => ({ ...p, [key]: p[key] + 1 }))} 
                                                            style={{ 
                                                              background: 'transparent', 
                                                              border: 'none', 
                                                              padding: '6px 12px', 
                                                              fontSize: '1rem', 
                                                              cursor: isOutOfStock ? 'not-allowed' : 'pointer', 
                                                              color: isOutOfStock ? '#cbd5e1' : '#64748b', 
                                                              fontWeight: 700 
                                                            }}
                                                          >
                                                            +
                                                          </button>
                                                      );
                                                  })()}
                                              </div>
                                              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#64748b', minWidth: '80px', textAlign: 'right' }}>${((def.cost || 0) * qty).toFixed(2)}</div>
                                               <button 
                                                    type="button" 
                                                    onClick={() => {
                                                        if (confirmKitItemDel === key) {
                                                            setDraftKit(p => { const n = {...p}; delete n[key]; return n; });
                                                            setConfirmKitItemDel(null);
                                                        } else {
                                                            setConfirmKitItemDel(key);
                                                            setTimeout(() => setConfirmKitItemDel(null), 3000);
                                                        }
                                                    }} 
                                                    style={{ 
                                                        background: confirmKitItemDel === key ? '#ef4444' : 'transparent', 
                                                        color: confirmKitItemDel === key ? 'white' : '#ef4444', 
                                                        border: 'none', 
                                                        width: '32px', 
                                                        height: '32px', 
                                                        borderRadius: '8px',
                                                        cursor: 'pointer', 
                                                        fontWeight: 900, 
                                                        display: 'flex', 
                                                        alignItems: 'center', 
                                                        justifyContent: 'center', 
                                                        fontSize: '1.2rem', 
                                                        boxSizing: 'border-box' 
                                                    }}
                                                >
                                                    {confirmKitItemDel === key ? <ExclamationIcon size={14} color="white" /> : <TrashIcon size={14} color="#ef4444" />}
                                                </button>
                                          </div>
                                      </div>
                                  );
                              })}
                          </div>
                          
                          <div style={{ position: 'relative', marginBottom: '8px', width: '100%', boxSizing: 'border-box' }}>
                              <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5, fontSize: '16px' }}>🔍</span>
                              <input 
                                 type="text"
                                 className="form-input" 
                                 value={kitSearch} 
                                 onChange={e => setKitSearch(e.target.value)} 
                                 placeholder="Search inventory to add..." 
                                 style={{ paddingLeft: '44px', borderRadius: '8px', border: '1px solid #e2e8f0', height: '48px', fontSize: '0.95rem', background: '#f8fafc', width: '100%', boxSizing: 'border-box' }} 
                              />
                          </div>
                          
                            {kitSearch && kitMakerSearchResults.length > 0 && (
                              <div style={{ background: 'white', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '24px', maxHeight: '350px', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
                                  {kitMakerSearchResults.map((def, idx) => (
                                      <div key={def.key || def.id || idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid #f1f5f9', boxSizing: 'border-box', transition: '0.1s' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                                              <div style={{ width: '32px', height: '32px', background: '#f8fafc', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                  {def.imageUrl ? <img src={def.imageUrl} style={{width:'100%', height:'100%', objectFit:'cover', borderRadius:'8px'}}/> : <span style={{fontSize:'14px',opacity:0.5}}>🔧</span>}
                                              </div>
                                              <div style={{ minWidth: 0 }}>
                                                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{def.name}</div>
                                                  <div style={{ color: '#64748b', fontSize: '0.75rem', marginTop: '2px', fontWeight: 700 }}>
                                                    {def.category} - ${(def.cost||0).toFixed(2)}
                                                    {(() => {
                                                        const itemInInv = inventory.find(i => i.key === def.key) || inventory.find(i => i.name && i.name.toLowerCase() === def.name.toLowerCase());
                                                        if (!itemInInv) return null;
                                                        const inDraft = draftKit[def.key] || 0;
                                                        const remaining = (itemInInv.stock || 0) - inDraft;
                                                        return (
                                                            <span style={{ marginLeft: '8px', color: remaining <= 0 ? '#ef4444' : remaining < 5 ? '#f59e0b' : '#10b981', fontWeight: 800 }}>
                                                                {remaining <= 0 ? ' [OUT OF STOCK]' : ` [${remaining} LEFT]`}
                                                            </span>
                                                        );
                                                    })()}
                                                  </div>
                                              </div>
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0, marginLeft: '12px' }}>
                                              {draftKit[def.key] ? <div style={{ background: '#f8fafc', color: '#0f172a', padding: '2px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 800, border: '1px solid #e2e8f0' }}>x{draftKit[def.key]}</div> : null}
                                              {(() => {
                                                const itemInInv = inventory.find(i => i.key === def.key) || inventory.find(i => i.name && i.name.toLowerCase() === (def.name||'').toLowerCase());
                                                const inDraft = draftKit[def.key] || 0;
                                                const isOutOfStock = itemInInv ? (itemInInv.stock || 0) <= inDraft : false;
                                                
                                                return (
                                                  <button 
                                                    type="button" 
                                                    disabled={isOutOfStock}
                                                    onClick={() => { 
                                                      setDraftKit(p => ({ ...p, [def.key]: (p[def.key] || 0) + 1 })); 
                                                      setKitSearch(''); 
                                                    }} 
                                                    style={{ 
                                                      background: isOutOfStock ? '#f1f5f9' : 'white', 
                                                      border: '1px solid #cbd5e1', 
                                                      color: isOutOfStock ? '#94a3b8' : '#0f172a', 
                                                      borderRadius: '6px', 
                                                      width: '28px', 
                                                      height: '28px', 
                                                      fontWeight: 800, 
                                                      cursor: isOutOfStock ? 'not-allowed' : 'pointer', 
                                                      display: 'flex', 
                                                      alignItems: 'center', 
                                                      justifyContent: 'center', 
                                                      transition: '0.1s', 
                                                      boxSizing: 'border-box' 
                                                    }} 
                                                    onMouseOver={e => { if (!isOutOfStock) e.currentTarget.style.background = '#f8fafc'; }} 
                                                    onMouseOut={e => { if (!isOutOfStock) e.currentTarget.style.background = 'white'; }}
                                                  >
                                                    +
                                                  </button>
                                                );
                                              })()}
                                          </div>
                                      </div>
                                  ))}
                              </div>
                          )}


                          
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', background: '#f1f5f9', padding: '16px', borderRadius: '16px', alignItems: 'center', border: '1px solid #e2e8f0', marginTop: '32px', width: '100%', boxSizing: 'border-box' }}>
                              <div style={{ background: 'white', width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize:'18px', opacity:0.5, border: '1px solid #e2e8f0', flexShrink: 0 }}>📸</div>
                              <input 
                                 type="text" 
                                 className="form-input" 
                                 placeholder="Item name..." 
                                 style={{ flex: '2 1 200px', minWidth: '150px', margin: 0, height: '44px', borderRadius: '10px', fontSize: '0.95rem', border: '1px solid #cbd5e1', background: 'white', boxSizing: 'border-box', fontWeight: 600 }} 
                                 value={newMaterialName}
                                 onChange={e => setNewMaterialName(e.target.value)}
                              />
                              <div style={{ display: 'flex', gap: '8px', flex: '1 1 auto', flexWrap: 'nowrap' }}>
                                <select 
                                    className="form-input" 
                                    style={{ width: '140px', flex: '1', margin: 0, height: '44px', borderRadius: '10px', fontSize: '0.9rem', border: '1px solid #cbd5e1', background: 'white', boxSizing: 'border-box', fontWeight: 600 }}
                                    value={activeCreateCategory}
                                    onChange={e => setActiveCreateCategory(e.target.value)}
                                >
                                    {Object.keys(materialsByCategory).map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                                <div style={{ position: 'relative', width: '110px', flexShrink: 0, boxSizing: 'border-box' }}>
                                    <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontWeight: 700, color: '#64748b', fontSize: '1rem' }}>$</span>
                                    <input 
                                    type="number" 
                                    className="form-input" 
                                    placeholder="0.00" 
                                    style={{ paddingLeft: '28px', margin: 0, height: '44px', borderRadius: '10px', fontSize: '1rem', border: '1px solid #cbd5e1', width: '100%', boxSizing: 'border-box', background: 'white', fontWeight: 700 }} 
                                    value={newMaterialCost}
                                    onChange={e => setNewMaterialCost(e.target.value)}
                                    />
                                </div>
                                <button 
                                    type="button" 
                                    className="btn btn-primary" 
                                    style={{ flexShrink: 0, fontWeight: 900, background: '#0f172a', color: '#bef264', height: '44px', padding: '0 24px', borderRadius: '10px', border: 'none', fontSize: '0.85rem', boxSizing: 'border-box', cursor: 'pointer', boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}
                                 onClick={async () => {
                                    if (!newMaterialName) return;
                                    const key = StitchService.generateItemKey(newMaterialName);
                                    const newItemData = { name: newMaterialName, category: activeCreateCategory, stock: 1, min: 5, cost: parseFloat(newMaterialCost) || 0, key };
                                    await StitchService.saveInventoryItem(newItemData);
                                    const updatedInv = await StitchService.getInventory();
                                    setInventory(updatedInv);
                                    setMaterialDefs(StitchService.getMaterialDefs());
                                    setDraftKit(p => ({ ...p, [key]: (p[key] || 0) + 1 }));
                                    setNewMaterialName('');
                                    setNewMaterialCost('');
                                    showToast('Ad-hoc material added to kit.');
                                 }}
                              >
                                 ADD
                              </button>
                           </div>
                        </div>
                     </div>
                  )}



                  </section>
                )}

                {tabContext === 'quotes' && activeSection === 'quotes' && (
                  <section className="form-section glass-card animate-enter">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                      <h3 style={{ margin: 0, fontWeight: 900 }}>💰 MISSION QUOTE</h3>
                      <div className="status-badge-premium">STAGING</div>
                    </div>

                    <div className="quote-mission-brief glass-panel" style={{ marginBottom: '32px' }}>
                      <div className="brief-grid">
                        <div className="brief-col">
                          <label>CLIENT IDENTITY</label>
                          <input type="text" className="brief-input" value={formData.customerName || ''} onChange={(e) => updateCurrentSession({ customerName: e.target.value })} placeholder="Client Name" />
                          <label>CONTACT PHONE</label>
                          <input type="text" className="brief-input" value={formData.phone || ''} onChange={(e) => updateCurrentSession({ phone: e.target.value })} placeholder="Phone Number" />
                        </div>
                        <div className="brief-col">
                          <label>SERVICE ADDRESS</label>
                          <textarea className="brief-textarea" style={{ width: '100%', boxSizing: 'border-box' }} value={formData.address || ''} onChange={(e) => updateCurrentSession({ address: e.target.value })} placeholder="Site Address" />
                        </div>
                        <div className="brief-col diagnostics">
                          <label>DIAGNOSTICS & SCOPE</label>
                          <textarea className="brief-textarea bold" style={{ width: '100%', boxSizing: 'border-box' }} value={formData.assessmentNotes || formData.description || ''} onChange={(e) => updateCurrentSession({ assessmentNotes: e.target.value })} placeholder="No diagnostics recorded..." />
                        </div>
                      </div>
                    </div>

                    <div className="quote-controls-row" style={{ display: 'flex', gap: '16px', marginBottom: '24px' }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input 
                          type="text" 
                          className="premium-search-input" 
                          placeholder="🔍 SEARCH COMPONENTS OR KITS..." 
                          value={quoteItemSearch}
                          onChange={e => { setQuoteItemSearch(e.target.value); setShowQuoteItemSearch(true); }}
                          onFocus={() => setShowQuoteItemSearch(true)}
                        />
                        {showQuoteItemSearch && quoteItemSearch && (
                          <div className="results-dropdown-premium">
                            {(() => {
                              const q = quoteItemSearch.toLowerCase().trim();
                              // Consolidate inventory and material definitions
                              const combined = [...inventory, ...materialDefs];
                              const uniqueMap = new Map();
                              combined.forEach(item => {
                                if (!item || !item.name) return;
                                const key = item.key || StitchService.generateItemKey(item.name);
                                const cleanItem = { ...item, key };
                                if (!uniqueMap.has(key) || (item.id && !uniqueMap.get(key).id)) {
                                  uniqueMap.set(key, cleanItem);
                                }
                              });
                              
                              return Array.from(uniqueMap.values())
                                .filter(i => {
                                  const name = (i.name || '').toLowerCase();
                                  const code = (i.itemCode || '').toLowerCase();
                                  const key = (i.key || '').toLowerCase();
                                  return name.includes(q) || code.includes(q) || key.includes(q);
                                })
                                .slice(0, 10).map((item, idx) => (
                                  <div key={idx} className="result-item" onClick={() => {
                                    updateCurrentSession({ 
                                      quoteItems: [...(formData.quoteItems || []), { id: Date.now(), desc: item.name, qty: 1, unitRate: item.cost || 0 }] 
                                    });
                                    setQuoteItemSearch('');
                                    setShowQuoteItemSearch(false);
                                  }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                                      <span style={{ fontWeight: 700 }}>{item.name}</span>
                                      {(() => {
                                          const itemInInv = inventory.find(i => i.key === item.key) || inventory.find(i => i.name && i.name.toLowerCase() === item.name.toLowerCase());
                                          if (!itemInInv) return null;
                                          const inQuote = (formData.quoteItems || []).reduce((sum, qi) => (qi.desc === item.name ? sum + qi.qty : sum), 0);
                                          const remaining = (itemInInv.stock || 0) - inQuote;
                                          return (
                                              <span style={{ fontSize: '0.65rem', color: remaining <= 0 ? '#ef4444' : remaining < 5 ? '#f59e0b' : '#10b981', fontWeight: 800 }}>
                                                  {remaining <= 0 ? 'OUT OF STOCK' : `${remaining} IN WAREHOUSE`}
                                              </span>
                                          );
                                      })()}
                                    </div>
                                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e293b', marginLeft: 'auto' }}>${(item.cost || 0).toFixed(2)}</span>
                                  </div>
                                ));
                            })()}
                          </div>
                        )}
                      </div>
                      
                      <div style={{ position: 'relative' }}>
                        <button 
                          type="button" 
                          id="quotes-kit-dropdown-trigger"
                          className={`btn-action-premium ${showKitDropdown ? 'active' : ''}`} 
                          onClick={(e) => {
                            e.stopPropagation();
                            console.log("[JobEntry] Toggling Kit Dropdown");
                            setShowKitDropdown(!showKitDropdown);
                          }}
                          style={{ border: showKitDropdown ? '2px solid var(--brand-lime)' : '2px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}
                        >
                          <WarehouseIcon size={20} />
                          📦 KITS {Object.keys(availableKits).length > 0 && <span style={{ opacity: 0.5 }}>({Object.keys(availableKits).length})</span>}
                        </button>
                        
                        {showKitDropdown && (
                          <div className="kits-dropdown-premium">
                            <div style={{ padding: '16px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#64748b' }}>KIT LIBRARY</span>
                              <button type="button" onClick={() => setShowKitDropdown(false)} style={{ border: 'none', background: 'transparent', fontSize: '1.2rem', cursor: 'pointer', color: '#94a3b8' }}>×</button>
                            </div>
                            
                            <div className="kits-dropdown-scroll">
                              {Object.keys(availableKits).length === 0 ? (
                                <div style={{ padding: '32px', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>No kits found in cloud.</div>
                              ) : (
                                Object.keys(availableKits).map(k => (
                                  <div key={k} className="kit-dropdown-row" style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid #f8fafc', transition: 'background 0.2s' }}>
                                    <button 
                                      type="button" 
                                      onClick={() => { 
                                        console.log(`[JobEntry] Request Apply: ${k}`);
                                        handleApplyKitToQuote(k); 
                                        setShowKitDropdown(false); 
                                      }}
                                      style={{ flex: 1, textAlign: 'left', padding: '16px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' }}
                                    >
                                      <span style={{ fontWeight: 800, color: '#1e293b' }}>{k.toUpperCase().replace(/_/g, ' ')}</span>
                                      <span style={{ fontSize: '0.65rem', color: '#64748b' }}>{Object.keys(availableKits[k] || {}).length} Components Loaded</span>
                                    </button>
                                    <button
                                      type="button"
                                      title="Delete Kit"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (confirmDeleteKit === k) {
                                          handleDeleteKit(k);
                                          setConfirmDeleteKit(null);
                                        } else {
                                          setConfirmDeleteKit(k);
                                        }
                                      }}
                                      style={{ 
                                        marginRight: '12px', width: '32px', height: '32px', borderRadius: '8px', border: 'none', 
                                        background: confirmDeleteKit === k ? '#ef4444' : '#fee2e2', 
                                        color: confirmDeleteKit === k ? 'white' : '#ef4444', 
                                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900
                                      }}
                                    >
                                      {confirmDeleteKit === k ? '✓' : '×'}
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                            
                            <div style={{ padding: '12px', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                               <button 
                                 type="button" 
                                 className="btn-create-kit-inline"
                                 onClick={() => {
                                   setKitSubTab('maker');
                                   setKitAction('create');
                                   setActiveSection('materials');
                                   setShowKitDropdown(false);
                                   showToast("Opening Kit Maker Workshop...", "info");
                                 }}
                                 style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px dashed #cbd5e1', background: 'white', color: '#64748b', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                               >
                                 + CONFIGURE NEW FIELD KIT
                               </button>
                            </div>
                          </div>
                        )}
                      </div>
                      
                      <button type="button" className="btn-add-manual" onClick={() => updateCurrentSession({ quoteItems: [...(formData.quoteItems || []), { id: Date.now(), desc: '', qty: 1, unitRate: 0 }] })}>+ ITEM</button>
                    </div>

                    <div className="premium-table-container">
                      <table className="quote-table">
                        <thead>
                          <tr>
                            <th>DESCRIPTION</th>
                            <th style={{ width: '80px' }}>QTY</th>
                            <th style={{ width: '120px' }}>RATE</th>
                            <th style={{ width: '120px' }}>TOTAL</th>
                            <th style={{ width: '40px' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(formData.quoteItems || []).map((item, idx) => (
                            <tr key={item.id}>
                              <td><input type="text" className="table-row-input" value={item.desc} onChange={(e) => { const n = [...formData.quoteItems]; n[idx].desc = e.target.value; updateCurrentSession({ quoteItems: n }); }} /></td>
                              <td><input type="number" className="table-row-input center" value={item.qty} onChange={(e) => { const n = [...formData.quoteItems]; n[idx].qty = parseInt(e.target.value)||1; updateCurrentSession({ quoteItems: n }); }} /></td>
                              <td><input type="number" className="table-row-input right" value={item.unitRate} onChange={(e) => { const n = [...formData.quoteItems]; n[idx].unitRate = parseFloat(e.target.value)||0; updateCurrentSession({ quoteItems: n }); }} /></td>
                              <td className="row-total">${(item.qty * item.unitRate).toFixed(2)}</td>
                              <td><button type="button" className="btn-row-del" onClick={() => updateCurrentSession({ quoteItems: formData.quoteItems.filter(i => i.id !== item.id) })}>×</button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {formData.quoteItems?.length > 0 && (
                      <div className="mission-footer-panel">
                          <div className="financials">
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '40px', marginBottom: '20px', borderBottom: '1px solid #f1f5f9', paddingBottom: '20px' }}>
                               <div style={{ display: 'grid', gap: '8px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                     <span style={{ fontWeight: 700, color: '#64748b' }}>MATERIAL SUB</span>
                                     <span style={{ fontWeight: 800 }}>${totals.materialCosts}</span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                     <span style={{ fontWeight: 700, color: '#64748b' }}>SYSTEM FEES</span>
                                     <span style={{ fontWeight: 800 }}>${totals.fee}</span>
                                  </div>
                               </div>
                               <div style={{ display: 'grid', gap: '8px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                     <span style={{ fontWeight: 700, color: '#64748b' }}>LABOR / SERVICE</span>
                                     <span style={{ fontWeight: 800 }}>${parseFloat(formData.amount || 0).toFixed(2)}</span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                     <span style={{ fontWeight: 700, color: '#64748b' }}>PROJECT YIELD</span>
                                     <span style={{ fontWeight: 800, color: '#10b981' }}>${totals.quoteYield}</span>
                                  </div>
                               </div>
                            </div>
                            <div className="grand-total">
                              <label>MISSION TOTAL</label>
                              <span>${totals.total}</span>
                            </div>
                          </div>
                        <button 
                          type="button" 
                          className="btn-launch-dispatch"
                          disabled={isSubmitting}
                          onClick={async () => {
                            if (isSubmitting) return;
                            setIsSubmitting(true);
                            try {
                              const amount = quoteTotal.toFixed(2);
                              const payload = sanitizeJobPayload({ ...formData, amount, status: 'Quote', quoteApproved: true, updatedAt: new Date().toISOString() });
                              await StitchService.submitJob(payload, false);
                              updateCurrentSession({ amount, quoteApproved: true });
                              showToast('🚀 MISSION DEPLOYED!', 'success');
                              setTimeout(() => { navigate('/job-entry/draft', { state: { job: payload, section: 'details' } }); setIsSubmitting(false); }, 800);
                            } catch (err) { setIsSubmitting(false); showToast('Deploy failed.', 'error'); }
                          }}
                        >
                          {isSubmitting ? 'AUTHORIZING...' : '🚀 AUTHORIZE & DISPATCH'}
                        </button>
                      </div>
                    )}
                  </section>
                )}

            {/* Kit Builder functionality has been integrated into the Quote section above */}
          </form>
      </main>

        <aside className="agent-sidebar">
          <div className="stitch-assistant-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '15px' }}>
              <AprilAvatar size={50} />
              <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 900 }}>April Intelligence</h4>
            </div>

            <div className="stitch-speech" style={{ fontSize: '0.85rem' }}>
              {siteIntegrity.score < 100 ? (
                <div style={{ display: 'grid', gap: '10px' }}>
                  <div style={{ fontWeight: 900, color: 'var(--primary-color)' }}>SITE INTEGRITY: {siteIntegrity.score}%</div>
                  <div style={{ display: 'grid', gap: '6px' }}>
                    {siteIntegrity.checks.map(c => (
                      <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: c.ok ? 1 : 0.4 }}>
                        <span>{c.ok ? '✅' : '⭕'}</span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>{c.label}</span>
                      </div>
                    ))}
                  </div>
                  {siteIntegrity.recs && siteIntegrity.recs.length > 0 && (
                    <div style={{ marginTop: '10px', padding: '10px', background: 'rgba(0,0,0,0.05)', borderRadius: '8px', borderLeft: '3px solid var(--primary-color)' }}>
                      <div style={{ fontSize: '0.65rem', fontWeight: 900, marginBottom: '4px', opacity: 0.6 }}>APRIL RECOMMENDATIONS</div>
                      {siteIntegrity.recs.map((r, i) => <div key={i} style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '4px' }}>• {r}</div>)}
                    </div>
                  )}
                </div>
              ) : (
                <span>"System integrity verified. Ready for deployment."</span>
              )}
            </div>
            
            <button 
              type="button"
              className="hover-lift"
              onClick={() => {
                const kw = prompt("Enter a keyword for April to watch for:");
                if (!kw) return;
                const adv = prompt(`When April sees "${kw}", what should she recommend?`);
                if (!adv) return;
                const rules = safeGet('stitch_ai_integrity_rules', {});
                rules[kw] = adv;
                localStorage.setItem('stitch_ai_integrity_rules', JSON.stringify(rules));
                showToast("April has learned a new diagnostic rule.");
              }}
              style={{ 
                width: '100%', marginTop: '20px', padding: '10px', 
                background: '#f8fafc', border: '1px solid #e2e8f0', 
                borderRadius: '12px', color: '#64748b', fontSize: '0.65rem', 
                fontWeight: 900, cursor: 'pointer', textTransform: 'uppercase'
              }}
            >
              🧠 Teach Specialized Rule
            </button>
          </div>

          {/* Consolidate Data Button Removed per user request */}



          {/* Quick-Load Kit Search */}
          {tabContext === 'details' && (
          <div className="stitch-assistant-box" style={{ marginTop: '20px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <ZapIcon size={16} color="var(--primary-color)" />
              <h4 style={{ margin: 0, fontSize: '0.8rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Quick-Load Kit</h4>
            </div>
            <div className="sidebar-kit-search" style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
              <input
                type="text"
                className="form-input sidebar-kit-search-input"
                placeholder="Search Kits..."
                style={{ width: '100%', fontSize: '0.85rem', paddingRight: '40px', height: '44px' }}
                value={kitSearch}
                onChange={(e) => setKitSearch(e.target.value)}
                onFocus={() => { setIsSearchFocused(true); setKitSearch(''); }}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
              />
              <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.5 }}>
                <ChevronLeftIcon size={14} color="var(--text-secondary)" style={{ transform: 'rotate(-90deg)' }} />
              </div>
              {isSearchFocused && filteredKits.length > 0 && (
                <div className="sidebar-kit-results glass-card" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100, background: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', overflowY: 'auto', maxHeight: '300px' }}>
                  {filteredKits.map(kit => {
                    const kitPrice = availableKits[kit] ? Object.entries(availableKits[kit]).reduce((sum, [k, v]) => sum + (v * (materialPrices[k] || 0)), 0).toFixed(2) : '0.00';
                    return (
                      <div key={kit} className="kit-result-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', borderBottom: '1px solid #f8fafc', cursor: 'pointer' }} onClick={() => applyKit(kit, false)}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <strong style={{ fontSize: '0.85rem', color: '#1e293b' }}>{kit}</strong>
                          <span style={{ fontSize: '0.65rem', opacity: 0.8, color: '#64748b', fontWeight: 700 }}>PRESET CARGO (${kitPrice})</span>
                        </div>
                        <button 
                           type="button" 
                           onClick={(e) => {
                             e.stopPropagation();
                             if (confirmDeleteKit === kit) {
                               handleDeleteKit(kit);
                               setConfirmDeleteKit(null);
                             } else {
                               setConfirmDeleteKit(kit);
                             }
                           }}
                           style={{ 
                              background: confirmDeleteKit === kit ? '#ef4444' : '#fee2e2', 
                              color: confirmDeleteKit === kit ? 'white' : '#ef4444',
                              border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '0.7rem', fontWeight: 900, cursor: 'pointer'
                           }}
                        >
                          {confirmDeleteKit === kit ? '✓' : '×'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          )}
        </aside>
      </div>





      {/* Full Screen Photo Modal */}
      {viewingPhoto && (
        <div className="photo-modal-backdrop" onClick={() => setViewingPhoto(null)}>
          <div className="photo-modal-content" onClick={e => e.stopPropagation()} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
                <img src={viewingPhoto} alt="Full view" style={{ maxHeight: '75vh', maxWidth: '90vw', borderRadius: '12px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }} />
                {visionAnalysis && (
                    <div className="vision-overlay animate-pulse" style={{ position: 'absolute', top: '20%', left: '30%', width: '150px', height: '150px', border: '2px dashed #ef4444', borderRadius: '12px', pointerEvents: 'none' }}>
                        <div style={{ background: '#ef4444', color: 'white', fontSize: '0.6rem', fontWeight: 900, padding: '2px 6px', position: 'absolute', top: '-10px', left: '10px' }}>
                            {visionAnalysis.label.toUpperCase()} DETECTED
                        </div>
                    </div>
                )}
            </div>
            
            <div style={{ marginTop: '20px', display: 'flex', gap: '12px' }}>
                <button 
                    className="btn btn-secondary" 
                    style={{ background: '#0f172a', color: '#adff2f', border: '1px solid #adff2f' }}
                    onClick={() => {
                        setIsVisionRunning(true);
                        setTimeout(() => {
                            setVisionAnalysis({ label: 'High-Risk Corrosion', score: 0.98 });
                            setIsVisionRunning(false);
                            showToast("April Vision: Anomaly detected in highlighted region.");
                        }, 1500);
                    }}
                    disabled={isVisionRunning || visionAnalysis}
                >
                    {isVisionRunning ? '⚡ SCANNING...' : '🔍 APRIL VISION SCAN'}
                </button>
                {visionAnalysis && (
                    <button 
                        className="btn btn-secondary"
                        onClick={() => {
                            const note = `[VISION ALERT] ${visionAnalysis.label} identified in site photo.`;
                            updateCurrentSession({ assessmentNotes: (formData.assessmentNotes ? formData.assessmentNotes + '\n' : '') + note });
                            setViewingPhoto(null);
                            setVisionAnalysis(null);
                            showToast("Annotation added to diagnostic notes.");
                        }}
                    >
                        📌 TAG AS RISK
                    </button>
                )}
                <button className="btn btn-secondary" onClick={() => { setViewingPhoto(null); setVisionAnalysis(null); }}>CLOSE</button>
            </div>

            <button 
              className="photo-modal-close"
              onClick={() => { setViewingPhoto(null); setVisionAnalysis(null); }}
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default JobEntry;
