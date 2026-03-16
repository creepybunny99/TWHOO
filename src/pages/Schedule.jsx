import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { StitchService } from "../services/stitch";
import { AprilAvatar } from "../components/AprilAvatar";
import {
  ChevronLeftIcon,
  TrashIcon,
  SearchIcon,
  MapPinIcon,
  ExclamationIcon,
  CameraIcon,
  CheckCircleIcon,
} from "../components/Icons";
import "./Schedule.css";

// ── EventChip — module-level to prevent remount on every Schedule render ────
 const EventChip = ({ job, onClick }) => (
  <div
    className={`event-chip status-${(job.status || "scheduled").toLowerCase().replace(/ /g, "-")}`}
    onClick={onClick}
    style={job.timeFrame === "EMERGENCY" && job.status !== "Completed" ? { borderColor: "#ef4444", background: "rgba(239,68,68,0.08)" } : {}}
  >
    <div className="chip-time">{job.timeFrame === "EMERGENCY" && job.status !== "Completed" ? "🚨 NOW" : (job.timeFrame || new Date(job.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true }))}</div>
    <div className="chip-client">{job.customerName}</div>
    <div className="chip-title">{job.jobType}</div>
  </div>
);

// ── CalendarSidebar — module-level to prevent remount on every Schedule render ──
const CalendarSidebar = ({ jobs = [] }) => (
  <aside className="calendar-sidebar">
    <div className="stitch-context-box">
      <div className="stitch-header">
        <AprilAvatar size={48} />
        <div>
          <h4 style={{ margin: 0, color: "#adff2f" }}>April Intelligence</h4>
          <span style={{ fontSize: "0.75rem", opacity: 0.7 }}>FLEET MONITORING ACTIVE</span>
        </div>
      </div>
      <p className="stitch-message">
        {`"I'm tracking ${jobs.length} active deployments. ${
          jobs.filter((j) => j.timeFrame === "EMERGENCY" && j.status !== "Completed").length > 0
            ? `⚠️ ${jobs.filter((j) => j.timeFrame === "EMERGENCY" && j.status !== "Completed").length} EMERGENCY job(s) require immediate attention!`
            : "All systems nominal — no critical alerts detected."
        }"`}
      </p>
    </div>
    <div className="pg-card" style={{ padding: '20px' }}>
      <h4 style={{ fontSize: "0.7rem", opacity: 0.6, letterSpacing: "0.15em", marginBottom: "20px", fontWeight: 900 }}>MISSION STATUS</h4>
      {[
        { label: "Scheduled", status: "Scheduled", color: "#2563eb" },
        { label: "Dispatched", status: "Dispatched", color: "#d97706" },
        { label: "Processing", status: "In Progress", color: "#7c3aed" },
        { label: "Completed", status: "Completed", color: "#10b981" },
      ].map(({ label, status, color }) => (
        <div key={status} style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", paddingBottom: "10px", borderBottom: "1px solid #f8fafc" }}>
          <span style={{ color, fontWeight: 700, fontSize: '0.85rem' }}>{label}</span>
          <strong style={{ color, fontSize: '0.9rem' }}>{jobs.filter((j) => j.status === status).length}</strong>
        </div>
      ))}
      {jobs.filter((j) => j.timeFrame === "EMERGENCY" && j.status !== "Completed").length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", background: "rgba(239,68,68,0.06)", borderRadius: "10px", border: "1px solid rgba(239,68,68,0.15)", marginTop: '12px' }}>
          <span className="emergency-alert-text" style={{ fontSize: '0.8rem', fontWeight: 800 }}>🚨 High Alert</span>
          <strong className="emergency-alert-text" style={{ fontSize: '0.9rem' }}>{jobs.filter((j) => j.timeFrame === "EMERGENCY" && j.status !== "Completed").length}</strong>
        </div>
      )}
    </div>
  </aside>
);

function Schedule({ user }) {
  const isWorker = user?.role !== 'admin';
  const navigate = useNavigate();
  const location = useLocation();

  const [viewMode, setViewMode] = useState(
    () => location.state?.viewMode || localStorage.getItem("schedule_view_mode") || "list"
  );
  const [calendarView, setCalendarView] = useState("month"); // month | week | day | agenda
  const [deleteJobConfirm, setDeleteJobConfirm] = useState(false);
  const [deletePhotoConfirmIdx, setDeletePhotoConfirmIdx] = useState(null);
  const [showPaymentSelector, setShowPaymentSelector] = useState(false);
  const [isMouseDownOnOverlay, setIsMouseDownOnOverlay] = useState(false);
  
  // Payment Flow States
  const [paymentStep, setPaymentStep] = useState('selector'); // selector, amount, card-entry, photo
  const [tempMethod, setTempMethod] = useState(null);
  const [tempAmount, setTempAmount] = useState('');
  const [tempPhoto, setTempPhoto] = useState(null);
  const [zoomingVerificationPhoto, setZoomingVerificationPhoto] = useState(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  
  const [cardData, setCardData] = useState({
    name: '',
    number: '',
    expiry: '',
    cvv: ''
  });
  const [tempNotes, setTempNotes] = useState('');

  useEffect(() => {
    localStorage.setItem("schedule_view_mode", viewMode);
  }, [viewMode]);

  const [jobs, setJobs] = useState([]);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedJob, setSelectedJob] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState('info'); // info, notes, payment
  const [searchQuery, setSearchQuery] = useState("");
  const [isResearching, setIsResearching] = useState(false);
  const [researchLabel, setResearchLabel] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [sortOption, setSortOption] = useState("date");
  const [filterStatus, setFilterStatus] = useState(location.state?.filterStatus || "All");
  const itemsPerPage = 8;

  const parseNotes = (fullNotes) => {
    if (!fullNotes) return { userNotes: '', autoLogs: [] };
    const lines = fullNotes.split('\n');
    const userNotesLines = [];
    const autoLogs = [];
    
    lines.forEach(line => {
      if (line.includes('[Payment Collected:') || line.includes('(Cardholder:')) {
        autoLogs.push(line);
      } else {
        userNotesLines.push(line);
      }
    });
    
    return {
      userNotes: userNotesLines.join('\n').trim(),
      autoLogs: autoLogs
    };
  };

  useEffect(() => {
    const fetchJobs = async () => {
      const rawJobs = await StitchService.getJobs();
      setJobs(rawJobs.filter(j => 
        !j.deleted &&
        j.status !== 'Lead' && 
        j.status !== 'Draft' && 
        j.status !== 'Assessment' && 
        j.status !== 'Quote'
      ).map((j) => ({
        ...j,
        status: j.status || "Scheduled",
        description: j.description || j.details || "",
        materials: j.materials || {},
        jobPhotos: j.jobPhotos || [],
        timeFrame: j.timeFrame || "",
      })));
    };
    fetchJobs();
    // Real-time subscription (requires Supabase Realtime enabled)
    const channel = StitchService.subscribeToTable('jobs', fetchJobs);
    // Polling fallback: refresh every 5s regardless of WebSocket status
    const pollInterval = setInterval(fetchJobs, 5000);
    return () => {
      StitchService.unsubscribe(channel);
      clearInterval(pollInterval);
    };
  }, []);

  // ── Month helpers ─────────────────────────────────────────
  const monthData = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevLast = new Date(year, month, 0).getDate();
    const monthName = currentDate.toLocaleString("default", { month: "long" });

    const prev = Array.from({ length: firstDay }, (_, i) => ({ day: prevLast - firstDay + i + 1, currentMonth: false }));
    const curr = Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, currentMonth: true }));
    const all = [...prev, ...curr];
    const next = Array.from({ length: 42 - all.length }, (_, i) => ({ day: i + 1, currentMonth: false }));
    return { monthName, year, allDays: [...all, ...next] };
  }, [currentDate]);

  const changeMonth = (offset) =>
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1));

  const getJobsForDay = (day, isCurrentMonth) => {
    if (!isCurrentMonth) return [];
    const target = new Date(currentDate.getFullYear(), currentDate.getMonth(), day).toDateString();
    return jobs.filter((j) => j.date && new Date(j.date).toDateString() === target);
  };

  // ── Week helpers ──────────────────────────────────────────
  const weekDays = useMemo(() => {
    const start = new Date(currentDate);
    start.setDate(currentDate.getDate() - currentDate.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [currentDate]);

  const changeWeek = (offset) => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + offset * 7);
    setCurrentDate(d);
  };

  const getJobsForDate = (date) => {
    const target = date.toDateString();
    return jobs.filter((j) => j.date && new Date(j.date).toDateString() === target);
  };

  const HOURS = Array.from({ length: 13 }, (_, i) => i + 7); // 7 AM – 7 PM

  const getJobHour = (job) => {
    const h = new Date(job.date).getHours();
    return isNaN(h) ? 9 : h;
  };

  // ── Day helpers ───────────────────────────────────────────
  const changeDay = (offset) => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + offset);
    setCurrentDate(d);
  };

  // ── Agenda helpers ────────────────────────────────────────
  const agendaGroups = useMemo(() => {
    const sorted = [...jobs].sort((a, b) => new Date(a.date) - new Date(b.date));
    const groups = {};
    sorted.forEach((j) => {
      const key = new Date(j.date).toDateString();
      if (!groups[key]) groups[key] = [];
      groups[key].push(j);
    });
    return Object.entries(groups);
  }, [jobs]);

  // ── Navigation label ──────────────────────────────────────
  const calendarNavLabel = useMemo(() => {
    if (calendarView === "month") return `${monthData.monthName.toUpperCase()} ${monthData.year}`;
    if (calendarView === "week") {
      const s = weekDays[0];
      const e = weekDays[6];
      return `${s.toLocaleDateString([], { month: "short", day: "numeric" })} – ${e.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`;
    }
    if (calendarView === "day") return currentDate.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    return "Upcoming Agenda";
  }, [calendarView, currentDate, monthData, weekDays]);

  const handleNav = (offset) => {
    if (calendarView === "month") changeMonth(offset);
    if (calendarView === "week") changeWeek(offset);
    if (calendarView === "day") changeDay(offset);
  };

  const handleRegisterJob = (dateObj) => {
    navigate("/job-entry", { state: { initialDate: dateObj.toISOString() } });
  };

  // ── List filters ──────────────────────────────────────────
  const filteredJobs = useMemo(() => {
    let r = jobs;
    if (searchQuery) {
      const l = searchQuery.toLowerCase();
      r = r.filter(
        (j) =>
          j.customerName?.toLowerCase().includes(l) ||
          j.jobType?.toLowerCase().includes(l) ||
          j.address?.toLowerCase().includes(l)
      );
    }
    if (filterStatus !== "All") r = r.filter((j) => j.status === filterStatus);
    return r.sort((a, b) => {
      if (sortOption === "date") return new Date(b.date) - new Date(a.date);
      if (sortOption === "client") return a.customerName?.localeCompare(b.customerName);
      return 0;
    });
  }, [jobs, searchQuery, filterStatus, sortOption]);

  const currentListJobs = useMemo(
    () => filteredJobs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage),
    [filteredJobs, currentPage]
  );

  // ── Modal ─────────────────────────────────────────────────
  const openJobDetails = (job, e) => { 
    if (e) e.stopPropagation(); 
    const { userNotes } = parseNotes(job.notes);
    setTempNotes(userNotes);
    setSelectedJob(job); 
    setShowModal(true); 
  };
  const closeJobDetails = () => { setShowModal(false); setSelectedJob(null); };

  const handleAcceptPayment = () => {
    if (!selectedJob) return;
    setShowPaymentSelector(true);
  };

  const startPaymentFlow = (method) => {
    setTempMethod(method);
    let autoAmount = parseFloat(selectedJob.amount || 0);
    if (method === 'Card' || method === 'Online') {
      autoAmount = autoAmount * 1.03;
    }
    setTempAmount(autoAmount.toFixed(2));
    setPaymentStep('amount');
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

  const handlePaymentPhotoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const compressed = await compressImage(reader.result);
      setTempPhoto(compressed);
    };
    reader.readAsDataURL(file);
  };

  const handleReAddPaymentPhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const compressed = await compressImage(reader.result);
      const updated = { ...selectedJob, paymentPhoto: compressed };
      setJobs((prev) => prev.map((j) => (j.id === selectedJob.id ? updated : j)));
      setSelectedJob(updated);
      await StitchService.submitJob(updated);
    };
    reader.readAsDataURL(file);
  };

  const finalizePayment = async () => {
    if (!selectedJob) return;
    setIsProcessingPayment(true);
    
    try {
      const res = StitchService.deductMaterials(selectedJob.id);
      
      const updatedJob = { 
        ...selectedJob, 
        status: "Completed", 
        isPaid: true, 
        materialsDeducted: true,
        paymentMethod: tempMethod,
        finalAmount: tempAmount,
        paymentPhoto: tempMethod === 'Card' ? null : tempPhoto,
        notes: `${selectedJob.notes || ''}\n[Payment Collected: ${tempMethod} - $${tempAmount}]${tempMethod === 'Card' ? `\n(Cardholder: ${cardData.name}, Card: ****${cardData.number.slice(-4)})` : ''}`
      };
      
      // Notify Admins
      if (isWorker) {
        StitchService.addNotification({
          title: "Job Completed & Paid",
          message: `${user.name} finished job for ${selectedJob.customerName}. Collected $${tempAmount} via ${tempMethod}.`,
          type: "payment",
          target: "admin"
        });
      }

      setJobs(prev => prev.map(j => j.id === selectedJob.id ? updatedJob : j));
      setSelectedJob(updatedJob);
      await StitchService.submitJob(updatedJob);
      
      setShowPaymentSelector(false);
      setPaymentStep('selector');
      setTempMethod(null);
      setTempAmount('');
      setTempPhoto(null);
      setCardData({ name: '', number: '', expiry: '', cvv: '' });
    } catch (err) {
      alert("Critical: Warehouse sync or save failed. Please contact admin.");
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleDeleteJob = async () => {
    if (!window.confirm("Are you sure you want to PERMANENTLY DELETE this job record? Use 'Cancel Mission' if you just want to return parts to inventory.")) return;
    await StitchService.deleteJob(selectedJob.id);
    setJobs((prev) => prev.filter((j) => j.id !== selectedJob.id));
    setDeleteJobConfirm(false);
    closeJobDetails();
  };

  const handleCancelJob = async () => {
    if (!selectedJob) return;
    if (window.confirm("🚨 FAIL-SAFE: Cancel this mission? Materials will be RESTORED to inventory and Admin will be alerted.")) {
      try {
        await StitchService.returnMaterials(selectedJob.id);
        const rawJobs = await StitchService.getJobs();
        // Refresh local list
        setJobs(rawJobs.filter(j => 
          j.status !== 'Lead' && 
          j.status !== 'Draft' && 
          j.status !== 'Assessment' && 
          j.status !== 'Quote'
        ).map((j) => ({
          ...j,
          status: j.status || "Scheduled",
          description: j.description || j.details || "",
          materials: j.materials || {},
          jobPhotos: j.jobPhotos || [],
          timeFrame: j.timeFrame || "",
        })));
        closeJobDetails();
      } catch (err) {
        alert("Failed to initiate fail-safe inventory return.");
      }
    }
  };

  const handleModalPhotoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const compressed = await compressImage(reader.result);
      const photos = [...(selectedJob.jobPhotos || []), compressed];
      const updated = { ...selectedJob, jobPhotos: photos };
      setJobs((prev) => prev.map((j) => (j.id === selectedJob.id ? updated : j)));
      setSelectedJob(updated);
      StitchService.submitJob(updated);
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteModalPhoto = (index) => {
    const photos = selectedJob.jobPhotos.filter((_, i) => i !== index);
    const updated = { ...selectedJob, jobPhotos: photos };
    setJobs((prev) => prev.map((j) => (j.id === selectedJob.id ? updated : j)));
    setSelectedJob(updated);
    StitchService.submitJob(updated);
    setDeletePhotoConfirmIdx(null);
  };

  return (
    <div className="schedule-container">
      {/* ── HEADER ─────────────────────────────────────────── */}
      <header className="schedule-header">
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <div className="pg-header-left" style={{ marginBottom: 0 }}>
            <h1 className="header-title-premium">Schedule</h1>
            <p className="header-sub-premium">Jobs, calendar & dispatch</p>
          </div>
          <button className="btn-premium-ui primary" onClick={() => navigate("/job-entry")}>
            + New Job
          </button>
        </div>

        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <div className="search-bar-premium" style={{ width: "300px", background: "var(--brand-bg)", padding: "10px 20px", borderRadius: "14px", display: "flex", gap: "12px", alignItems: "center", border: "1px solid var(--border-color)", position: 'relative' }}>
            <SearchIcon size={18} color="#94a3b8" />
            <input
              type="text"
              placeholder="Search missions (AI Enabled)..."
              style={{ border: "none", background: "transparent", width: "100%", fontSize: "0.9rem", outline: "none", fontWeight: 600 }}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value.length > 2) {
                  setIsResearching(true);
                  setResearchLabel(`ANALYZING GLOBAL DISPATCH FOR: "${e.target.value.toUpperCase()}"...`);
                  setTimeout(() => setIsResearching(false), 900);
                }
              }}
            />
            {isResearching && (
              <div className="ai-search-overlay fade-in" style={{ position: 'absolute', top: '100%', left: 0, right: 0, padding: '4px 12px', background: '#0f172a', color: '#adff2f', fontSize: '0.62rem', fontWeight: 900, borderRadius: '0 0 8px 8px', zIndex: 50, border: '1px solid rgba(173, 255, 47, 0.2)', borderTop: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div className="inv-spinner" style={{ width: '8px', height: '8px', borderWidth: '1px' }} />
                <span>{researchLabel}</span>
              </div>
            )}
          </div>
          <div style={{ display: "flex", background: "var(--brand-white)", borderRadius: "14px", padding: "4px", border: "1px solid var(--border-color)" }}>
            <button className={`btn-premium-ui ${viewMode === "list" ? "active" : "secondary"}`} style={{ padding: "8px 16px", minWidth: "80px" }} onClick={() => setViewMode("list")}>List</button>
            <button className={`btn-premium-ui ${viewMode === "calendar" ? "active" : "secondary"}`} style={{ padding: "8px 16px", minWidth: "80px" }} onClick={() => setViewMode("calendar")}>Grid</button>
          </div>
        </div>
      </header>

      <div className="schedule-content">
        {/* Metrics */}
        <div className="metrics-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <div className="metric-card-premium" onClick={() => setFilterStatus("Completed")}>
            <div className="metric-label">Completed</div>
            <div className="metric-value-huge">{jobs.filter((j) => j.status === "Completed").length}</div>
          </div>
          <div className="metric-card-premium" onClick={() => setFilterStatus("Scheduled")}>
            <div className="metric-label">Projected Revenue</div>
            <div className="metric-value-huge">${jobs.filter(j => j.status !== 'Completed').reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0).toLocaleString()}</div>
          </div>
          <div className="metric-card-premium">
            <div className="metric-label">Revenue Collected</div>
            <div className="metric-value-huge" style={{ color: "#10b981" }}>${jobs.filter(j => j.status === 'Completed' && j.isPaid).reduce((sum, j) => sum + (parseFloat(j.finalAmount || j.amount) || 0), 0).toLocaleString()}</div>
          </div>
          <div className="metric-card-premium">
            <div className="metric-label" style={{ color: "#ef4444" }}>Urgent Alerts</div>
            <div className="metric-value-huge" style={{ color: "#ef4444" }}>{jobs.filter((j) => j.timeFrame === "EMERGENCY" && j.status !== "Completed").length}</div>
          </div>
        </div>

        {/* ══════════════ LIST VIEW ══════════════ */}
        {viewMode === "list" && (
          <div className="scheduly-table-card pg-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="pg-table-header" style={{ display: 'grid', gridTemplateColumns: '120px 1.5fr 1fr 1fr 120px 60px', padding: '16px 32px' }}>
              <div>Job ID</div><div>Client</div><div>Service</div><div>Timeframe</div><div>Status</div><div></div>
            </div>
            <div className="table-body-scroll">
              {currentListJobs.length === 0 && (
                <div style={{ padding: "48px", textAlign: "center", opacity: 0.4, fontWeight: 700 }}>No jobs found.</div>
              )}
              {currentListJobs.map((job) => (
                <div key={job.id} className="table-row-premium" onClick={(e) => openJobDetails(job, e)}>
                  <div><span className="job-id-pill">#ID-{String(job.id).slice(-6)}</span></div>
                  <div>
                    <div style={{ fontWeight: 800 }}>{job.customerName}</div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{job.address?.split(",")[0]}</div>
                  </div>
                  <div style={{ fontWeight: 700, color: "#475569" }}>{job.jobType}</div>
                  <div className={job.timeFrame === "EMERGENCY" ? "emergency-alert-text" : ""} style={{ fontWeight: 700 }}>
                    {job.timeFrame === "EMERGENCY" ? "🚨 EMERGENCY" : (job.timeFrame || new Date(job.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true }))}
                  </div>
                  <div><span className={`status-badge-premium status-${(job.status || "pending").toLowerCase()}`}>{job.status}</span></div>
                  <div style={{ textAlign: "right", opacity: 0.2 }}>›</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════ CALENDAR / GRID VIEW ══════════════ */}
        {viewMode === "calendar" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>

            {/* Sub-view toggle + navigation */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--brand-white)", borderRadius: "16px", padding: "12px 20px", border: "1px solid var(--border-color)", boxShadow: "var(--shadow-sm)" }}>
              {/* Nav arrows + label */}
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                {calendarView !== "agenda" && (
                  <>
                    <button onClick={() => handleNav(-1)} className="btn-premium-ui secondary icon-only">
                      <ChevronLeftIcon size={16} />
                    </button>
                    <span style={{ fontWeight: 800, fontSize: "1.05rem", letterSpacing: "-0.01em", margin: "0 8px" }}>{calendarNavLabel}</span>
                    <button onClick={() => handleNav(1)} className="btn-premium-ui secondary icon-only" style={{ transform: "rotate(180deg)" }}>
                      <ChevronLeftIcon size={16} />
                    </button>
                  </>
                )}
                {calendarView === "agenda" && <span style={{ fontWeight: 800, fontSize: "1.05rem" }}>Upcoming Agenda</span>}
                <button onClick={() => setCurrentDate(new Date())} className="btn-premium-ui secondary" style={{ marginLeft: "12px", padding: "6px 16px", fontSize: "0.75rem" }}>Today</button>
              </div>

              {/* Sub-view tabs */}
              <div style={{ display: "flex", background: "#f1f5f9", borderRadius: "12px", padding: "4px", gap: "2px" }}>
                {[
                  { key: "month", label: "📅 Month" },
                  { key: "week",  label: "📆 Week" },
                  { key: "day",   label: "🕐 Day" },
                  { key: "agenda",label: "📋 Agenda" },
                ].map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setCalendarView(key)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "9px",
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 800,
                      fontSize: "0.78rem",
                      background: calendarView === key ? "black" : "transparent",
                      color: calendarView === key ? "white" : "#64748b",
                      transition: "all 0.2s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Grid + sidebar */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 270px", gap: "20px", alignItems: "start" }}>

              {/* ── MONTH VIEW ── */}
              {calendarView === "month" && (
                <div className="calendar-main-wrapper">
                  <div className="calendar-grid-header">
                    {["SUN","MON","TUE","WED","THU","FRI","SAT"].map((d) => (
                      <div key={d} className="calendar-header-cell">{d}</div>
                    ))}
                  </div>
                  <div className="calendar-grid-body">
                    {monthData.allDays.map((dateObj, idx) => {
                      const dayJobs = getJobsForDay(dateObj.day, dateObj.currentMonth);
                      const isToday =
                        dateObj.currentMonth &&
                        dateObj.day === new Date().getDate() &&
                        currentDate.getMonth() === new Date().getMonth() &&
                        currentDate.getFullYear() === new Date().getFullYear();
                      return (
                        <div
                          key={idx}
                          className={`calendar-day-cell ${!dateObj.currentMonth ? "alt-month" : ""} ${isToday ? "is-today" : ""}`}
                          onClick={() => dateObj.currentMonth && handleRegisterJob(new Date(currentDate.getFullYear(), currentDate.getMonth(), dateObj.day))}
                        >
                          <div className="day-header">
                            <span className="day-number">{dateObj.day}</span>
                            {isToday && <span style={{ fontSize: "0.6rem", fontWeight: 800, color: "#10b981" }}>TODAY</span>}
                          </div>
                          <div className="day-content">
                            {dayJobs.map((job) => (
                              <EventChip key={job.id} job={job} onClick={(e) => openJobDetails(job, e)} />
                            ))}
                          </div>
                          {dateObj.currentMonth && (
                            <button
                              className="btn-day-add"
                              onClick={(e) => { e.stopPropagation(); handleRegisterJob(new Date(currentDate.getFullYear(), currentDate.getMonth(), dateObj.day)); }}
                              style={{ position: "absolute", bottom: "4px", right: "4px", width: "22px", height: "22px", borderRadius: "50%", border: "none", background: "#e2e8f0", fontSize: "1rem", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", opacity: 0.5 }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--primary-color)"; e.currentTarget.style.opacity = "1"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = "#e2e8f0"; e.currentTarget.style.opacity = "0.5"; }}
                            >+</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── WEEK VIEW ── */}
              {calendarView === "week" && (() => {
                const HOUR_H = 64;
                const now = new Date();
                const nowTop = (now.getHours() - 7) * HOUR_H + (now.getMinutes() / 60) * HOUR_H;
                const isThisWeek = weekDays.some(d => d.toDateString() === now.toDateString());
                const showNowLine = isThisWeek && nowTop >= 0 && nowTop <= HOURS.length * HOUR_H;
                // Find which column index is today so we can calculate the left offset for the dot
                const todayColIdx = weekDays.findIndex(d => d.toDateString() === now.toDateString());
                return (
                  <div className="calendar-main-wrapper" style={{ padding: "0", overflow: "hidden" }}>
                    {/* Column headers */}
                    <div style={{ display: "grid", gridTemplateColumns: "56px repeat(7, 1fr)", borderBottom: "2px solid #f1f5f9", background: "#fafafa", borderRadius: "24px 24px 0 0" }}>
                      <div />
                      {weekDays.map((d, i) => {
                        const isToday = d.toDateString() === now.toDateString();
                        return (
                          <div key={i} style={{ textAlign: "center", padding: "14px 4px" }}>
                            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: isToday ? "#0f172a" : "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                              {d.toLocaleDateString([], { weekday: "short" })}
                            </div>
                            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: isToday ? "black" : "#334155", background: isToday ? "#adff2f" : "transparent", borderRadius: "50%", width: "38px", height: "38px", display: "flex", alignItems: "center", justifyContent: "center", margin: "4px auto 0", transition: "all 0.2s" }}>
                              {d.getDate()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {/* Time body */}
                    <div style={{ maxHeight: "520px", overflowY: "auto", position: "relative" }}>
                      {/* Full-width current time line — rendered as overlay OVER the grid */}
                      {showNowLine && (
                        <div style={{ position: "absolute", top: `${nowTop}px`, left: 0, right: 0, height: "2px", background: "#ef4444", zIndex: 20, pointerEvents: "none" }}>
                          {/* NOW label on left */}
                          <div style={{ position: "absolute", left: "4px", top: "-9px", fontSize: "0.6rem", fontWeight: 900, color: "white", background: "#ef4444", padding: "1px 6px", borderRadius: "4px", letterSpacing: "0.04em" }}>
                            NOW
                          </div>
                          {/* Time badge on right */}
                          <div style={{ position: "absolute", right: "6px", top: "-9px", fontSize: "0.6rem", fontWeight: 800, color: "#ef4444", background: "white", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fecaca" }}>
                            {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}
                          </div>
                        </div>
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "56px repeat(7, 1fr)", position: "relative" }}>
                        {/* Time label column */}
                        <div>
                          {HOURS.map(h => (
                            <div key={h} style={{ height: `${HOUR_H}px`, display: "flex", alignItems: "flex-start", justifyContent: "flex-end", paddingRight: "10px", paddingTop: "6px", fontSize: "0.68rem", fontWeight: 700, color: "#94a3b8" }}>
                              {h === 12 ? "12 PM" : h < 12 ? `${h} AM` : `${h - 12} PM`}
                            </div>
                          ))}
                        </div>
                        {/* Day columns */}
                        {weekDays.map((d, di) => {
                          const colJobs = getJobsForDate(d);
                          const isToday = d.toDateString() === now.toDateString();
                          return (
                            <div key={di} style={{ borderLeft: "1px solid #f1f5f9", position: "relative", height: `${HOURS.length * HOUR_H}px`, background: isToday ? "rgba(173,255,47,0.025)" : "transparent" }}>
                              {/* Hour lines */}
                              {HOURS.map((h, hi) => (
                                <div key={h} style={{ position: "absolute", top: `${hi * HOUR_H}px`, left: 0, right: 0, borderTop: hi === 0 ? "none" : "1px solid #f1f5f9" }} />
                              ))}
                              {/* Half-hour lines */}
                              {HOURS.map((h, hi) => (
                                <div key={`h${h}`} style={{ position: "absolute", top: `${hi * HOUR_H + HOUR_H / 2}px`, left: 0, right: 0, borderTop: "1px dashed #f8fafc" }} />
                              ))}
                              {/* Click-to-add slots */}
                              {HOURS.map((h, hi) => (
                                <div
                                  key={`slot-${h}`}
                                  style={{ position: "absolute", top: `${hi * HOUR_H}px`, left: 0, right: 0, height: `${HOUR_H}px`, cursor: "pointer", zIndex: 0 }}
                                  onClick={() => { const dt = new Date(d); dt.setHours(h, 0, 0); handleRegisterJob(dt); }}
                                />
                              ))}
                              {/* Job blocks */}
                              {colJobs.map((job) => {
                                const jHour = getJobHour(job);
                                const top = (jHour - 7) * HOUR_H;
                                const statusColors = { Scheduled: "#2563eb", Dispatched: "#d97706", "In Progress": "#7c3aed", Completed: "#10b981", Cancelled: "#94a3b8" };
                                const bg = job.timeFrame === "EMERGENCY" ? "rgba(239,68,68,0.12)" : `${statusColors[job.status] || "#2563eb"}18`;
                                const border = job.timeFrame === "EMERGENCY" ? "#ef4444" : (statusColors[job.status] || "#2563eb");
                                return (
                                  <div
                                    key={job.id}
                                    onClick={(e) => openJobDetails(job, e)}
                                    style={{ position: "absolute", top: `${top + 2}px`, left: "3px", right: "3px", minHeight: `${HOUR_H - 6}px`, background: bg, borderLeft: `3px solid ${border}`, borderRadius: "8px", padding: "5px 8px", cursor: "pointer", zIndex: 5, overflow: "hidden", transition: "filter 0.15s", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}
                                    onMouseEnter={e => e.currentTarget.style.filter = "brightness(0.95)"}
                                    onMouseLeave={e => e.currentTarget.style.filter = "none"}
                                  >
                                    <div style={{ fontSize: "0.68rem", fontWeight: 900, color: border, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.customerName}</div>
                                    <div style={{ fontSize: "0.62rem", color: "#475569", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.jobType}</div>
                                    {job.timeFrame && <div style={{ fontSize: "0.58rem", fontWeight: 800, color: border, marginTop: "2px" }}>{job.timeFrame === "EMERGENCY" ? "🚨" : job.timeFrame}</div>}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── DAY VIEW ── */}
              {calendarView === "day" && (() => {
                const HOUR_H = 72;
                const now = new Date();
                const isToday = currentDate.toDateString() === now.toDateString();
                const nowTop = (now.getHours() - 7) * HOUR_H + (now.getMinutes() / 60) * HOUR_H;
                const dayJobs = getJobsForDate(currentDate);
                const statusColors = { Scheduled: "#2563eb", Dispatched: "#d97706", "In Progress": "#7c3aed", Completed: "#10b981", Cancelled: "#94a3b8" };
                return (
                  <div className="calendar-main-wrapper" style={{ padding: "0", overflow: "hidden" }}>
                    {/* Day header */}
                    <div style={{ padding: "20px 24px 16px", borderBottom: "2px solid #f1f5f9", background: "#fafafa", borderRadius: "24px 24px 0 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                          {currentDate.toLocaleDateString([], { weekday: "long" })}
                        </div>
                        <div style={{ fontSize: "2rem", fontWeight: 900, color: isToday ? "black" : "#0f172a", lineHeight: 1.1, display: "flex", alignItems: "center", gap: "12px" }}>
                          {currentDate.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}
                          {isToday && <span style={{ fontSize: "0.7rem", fontWeight: 900, background: "#adff2f", color: "black", padding: "3px 10px", borderRadius: "20px" }}>TODAY</span>}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: "2rem", fontWeight: 900, color: dayJobs.length > 0 ? "#2563eb" : "#cbd5e1" }}>{dayJobs.length}</div>
                        <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#94a3b8" }}>JOBS TODAY</div>
                      </div>
                    </div>
                    {/* Time body */}
                    <div style={{ maxHeight: "560px", overflowY: "auto" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "68px 1fr", position: "relative" }}>
                        {/* Time labels */}
                        <div>
                          {HOURS.map(h => {
                            const isPast = isToday && h < now.getHours();
                            return (
                              <div key={h} style={{ height: `${HOUR_H}px`, display: "flex", alignItems: "flex-start", justifyContent: "flex-end", paddingRight: "12px", paddingTop: "8px", fontSize: "0.72rem", fontWeight: 700, color: isPast ? "#cbd5e1" : "#94a3b8", transition: "color 0.3s" }}>
                                {h === 12 ? "12 PM" : h < 12 ? `${h} AM` : `${h - 12} PM`}
                              </div>
                            );
                          })}
                        </div>
                        {/* Main column */}
                        <div style={{ position: "relative", height: `${HOURS.length * HOUR_H}px`, borderLeft: "2px solid #f1f5f9" }}>
                          {/* Hour lines */}
                          {HOURS.map((h, hi) => {
                            const isPast = isToday && h < now.getHours();
                            return (
                              <div key={h}>
                                <div style={{ position: "absolute", top: `${hi * HOUR_H}px`, left: 0, right: 0, borderTop: hi === 0 ? "none" : `1px solid ${isPast ? "#f8fafc" : "#f1f5f9"}` }} />
                                <div style={{ position: "absolute", top: `${hi * HOUR_H + HOUR_H / 2}px`, left: 0, right: 0, borderTop: "1px dashed #f8fafc" }} />
                              </div>
                            );
                          })}
                          {/* Past overlay */}
                          {isToday && nowTop > 0 && (
                            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: `${Math.min(nowTop, HOURS.length * HOUR_H)}px`, background: "rgba(0,0,0,0.015)", pointerEvents: "none", zIndex: 1 }} />
                          )}
                          {/* Click-to-add slots */}
                          {HOURS.map((h, hi) => (
                            <div
                              key={`slot-${h}`}
                              style={{ position: "absolute", top: `${hi * HOUR_H}px`, left: 0, right: 0, height: `${HOUR_H}px`, zIndex: 2, cursor: "pointer", display: "flex", alignItems: "center", paddingLeft: "12px" }}
                              onClick={() => { const dt = new Date(currentDate); dt.setHours(h, 0, 0); handleRegisterJob(dt); }}
                              onMouseEnter={e => { if (!e.currentTarget.querySelector('.job-block')) e.currentTarget.style.background = "rgba(0,0,0,0.018)"; }}
                              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                            >
                              {getJobsForDate(currentDate).filter(j => getJobHour(j) === h).length === 0 && (
                                <span style={{ fontSize: "0.68rem", color: "#e2e8f0", fontWeight: 700, userSelect: "none", pointerEvents: "none" }}>+ add deployment</span>
                              )}
                            </div>
                          ))}
                          {/* Job blocks */}
                          {dayJobs.map((job) => {
                            const jHour = getJobHour(job);
                            const top = (jHour - 7) * HOUR_H + 4;
                            const height = HOUR_H - 10;
                            const border = job.timeFrame === "EMERGENCY" ? "#ef4444" : (statusColors[job.status] || "#2563eb");
                            const bg = job.timeFrame === "EMERGENCY" ? "rgba(239,68,68,0.09)" : `${border}14`;
                            return (
                              <div
                                key={job.id}
                                className="job-block"
                                onClick={(e) => openJobDetails(job, e)}
                                style={{ position: "absolute", top: `${top}px`, left: "8px", right: "8px", height: `${height}px`, background: bg, borderLeft: `4px solid ${border}`, borderRadius: "10px", padding: "8px 12px", cursor: "pointer", zIndex: 10, display: "flex", flexDirection: "column", justifyContent: "center", boxShadow: `0 2px 8px ${border}22`, transition: "transform 0.15s, box-shadow 0.15s" }}
                                onMouseEnter={e => { e.currentTarget.style.transform = "translateX(3px)"; e.currentTarget.style.boxShadow = `0 4px 16px ${border}44`; }}
                                onMouseLeave={e => { e.currentTarget.style.transform = "translateX(0)"; e.currentTarget.style.boxShadow = `0 2px 8px ${border}22`; }}
                              >
                                <div style={{ fontWeight: 900, fontSize: "0.9rem", color: border, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.customerName}</div>
                                <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: "2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.jobType}</div>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
                                  <span style={{ fontSize: "0.65rem", fontWeight: 800, color: border, background: `${border}18`, padding: "2px 8px", borderRadius: "20px" }}>
                                    {job.timeFrame === "EMERGENCY" ? "🚨 EMERGENCY" : (job.timeFrame || `${jHour < 12 ? jHour : jHour - 12} ${jHour < 12 ? "AM" : "PM"} – ${jHour + 1 < 12 ? jHour + 1 : (jHour + 1) - 12} ${jHour + 1 < 12 ? "AM" : "PM"}`)}
                                  </span>
                                  <span className={`status-badge-premium status-${(job.status || "scheduled").toLowerCase()}`} style={{ fontSize: "0.6rem", padding: "2px 8px" }}>{job.status}</span>
                                </div>
                              </div>
                            );
                          })}
                          {/* Current time line */}
                          {isToday && nowTop >= 0 && nowTop <= HOURS.length * HOUR_H && (
                            <div style={{ position: "absolute", top: `${nowTop}px`, left: 0, right: 0, height: "2px", background: "#ef4444", zIndex: 20 }}>
                              <div style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#ef4444", border: "2px solid white", boxShadow: "0 0 0 2px #ef4444", position: "absolute", left: "-5px", top: "-4px" }} />
                              <div style={{ position: "absolute", right: "0", top: "-10px", fontSize: "0.65rem", fontWeight: 900, color: "#ef4444", background: "white", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fee2e2" }}>
                                {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── AGENDA VIEW ── */}
              {calendarView === "agenda" && (
                <div className="calendar-main-wrapper" style={{ padding: "0", overflow: "hidden" }}>
                  {agendaGroups.length === 0 && (
                    <div style={{ padding: "64px", textAlign: "center", opacity: 0.4, fontWeight: 700 }}>No upcoming jobs found.</div>
                  )}
                  <div style={{ maxHeight: "580px", overflowY: "auto" }}>
                    {agendaGroups.map(([dateKey, dayJobs]) => {
                      const d = new Date(dateKey);
                      const isToday = d.toDateString() === new Date().toDateString();
                      const isPast = d < new Date() && !isToday;
                      return (
                        <div key={dateKey} style={{ borderBottom: "1px solid #f1f5f9", opacity: isPast ? 0.5 : 1 }}>
                          {/* Date header */}
                          <div style={{ display: "grid", gridTemplateColumns: "72px 1fr", alignItems: "start" }}>
                            <div style={{ padding: "20px 12px 20px 20px", textAlign: "center", borderRight: "1px solid #f1f5f9" }}>
                              <div style={{ fontSize: "0.65rem", fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                {d.toLocaleDateString([], { weekday: "short" })}
                              </div>
                              <div style={{ fontSize: "1.8rem", fontWeight: 900, lineHeight: 1.1, color: isToday ? "black" : "#0f172a", background: isToday ? "#adff2f" : "transparent", borderRadius: "10px", padding: "2px 8px", marginTop: "4px" }}>
                                {d.getDate()}
                              </div>
                              <div style={{ fontSize: "0.65rem", fontWeight: 700, color: "#94a3b8", marginTop: "2px" }}>
                                {d.toLocaleDateString([], { month: "short" })}
                              </div>
                              {isToday && <div style={{ fontSize: "0.6rem", fontWeight: 900, color: "#10b981", marginTop: "4px" }}>TODAY</div>}
                            </div>
                            {/* Jobs for this day */}
                            <div style={{ padding: "12px 20px", display: "flex", flexDirection: "column", gap: "8px" }}>
                              {dayJobs.map((job) => (
                                <div
                                  key={job.id}
                                  onClick={(e) => openJobDetails(job, e)}
                                  style={{ display: "flex", alignItems: "center", gap: "16px", padding: "12px 16px", borderRadius: "14px", border: "1px solid #f1f5f9", background: "#fafafa", cursor: "pointer", transition: "all 0.15s" }}
                                  onMouseEnter={(e) => { e.currentTarget.style.background = "#f1f5f9"; e.currentTarget.style.borderColor = "#e2e8f0"; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.background = "#fafafa"; e.currentTarget.style.borderColor = "#f1f5f9"; }}
                                >
                                  <div style={{ width: "4px", height: "40px", borderRadius: "2px", background: job.timeFrame === "EMERGENCY" ? "#ef4444" : job.status === "Completed" ? "#10b981" : job.status === "In Progress" ? "#7c3aed" : "#2563eb", flexShrink: 0 }} />
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 800, fontSize: "0.95rem", color: "#0f172a" }}>{job.customerName}</div>
                                    <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "2px" }}>{job.jobType} · {job.address?.split(",")[0]}</div>
                                  </div>
                                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                                    <div className={job.timeFrame === "EMERGENCY" ? "emergency-alert-text" : ""} style={{ fontWeight: 800, fontSize: "0.85rem" }}>
                                      {job.timeFrame === "EMERGENCY" ? "🚨 EMERGENCY" : (job.timeFrame || new Date(job.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true }))}
                                    </div>
                                    <span className={`status-badge-premium status-${(job.status || "pending").toLowerCase()}`} style={{ fontSize: "0.65rem", marginTop: "4px" }}>
                                      {job.status}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <CalendarSidebar jobs={jobs} />
            </div>
          </div>
        )}
      </div>

      {/* ══════════════ JOB DETAIL MODAL ══════════════ */}
      {showModal && selectedJob && (
        <div className="modal-overlay-blur" onClick={closeJobDetails}>
          <div className="premium-modal-box sleek-redesign" onClick={(e) => e.stopPropagation()}>
            <header className="modal-premium-header">
              <div className="modal-title-area">
                <div className="modal-subtitle">MISSION BRIEFING</div>
                <h2>{selectedJob.jobType}</h2>
                <div className="deployment-tag">Deployment ID: {selectedJob.id}</div>
              </div>
               <div style={{ display: "flex", gap: "10px", alignItems: 'center' }}>
                <span className={`status-badge-sleek status-${(selectedJob.status || "pending").toLowerCase()}`}>{selectedJob.status}</span>
                
                {selectedJob.status !== 'Cancelled' && selectedJob.status !== 'Completed' && (
                  <button 
                    className="btn-premium-ui secondary" 
                    style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.2)', fontSize: '0.65rem', padding: '6px 12px' }}
                    onClick={handleCancelJob}
                  >
                    🚫 CANCEL MISSION
                  </button>
                )}

                {!isWorker && (
                  <button 
                    className="btn-sleek-icon-only" 
                    onClick={() => {
                      if (deleteJobConfirm) {
                        handleDeleteJob();
                      } else {
                        setDeleteJobConfirm(true);
                      }
                    }} 
                    style={{ 
                      background: deleteJobConfirm ? '#ef4444' : 'transparent',
                      color: deleteJobConfirm ? 'white' : '#ef4444',
                      borderRadius: '8px',
                      padding: '4px'
                    }}
                  >
                    {deleteJobConfirm ? <ExclamationIcon size={20} /> : <TrashIcon size={20} />}
                  </button>
                )}
              </div>
            </header>

            {/* TAB NAVIGATION */}
            <div className="sleek-tabs-wrapper">
              <button 
                className={`tab-sleek-btn ${activeModalTab === 'info' ? 'active' : ''}`}
                onClick={() => setActiveModalTab('info')}
              >
                <span className="tab-icon">📋</span> Mission Info
                {activeModalTab === 'info' && <div className="tab-indicator" />}
              </button>
              <button 
                className={`tab-sleek-btn ${activeModalTab === 'notes' ? 'active' : ''}`}
                onClick={() => setActiveModalTab('notes')}
              >
                <span className="tab-icon">📝</span> Field Notes
                {activeModalTab === 'notes' && <div className="tab-indicator" />}
              </button>
              <button 
                className={`tab-sleek-btn ${activeModalTab === 'payment' ? 'active' : ''}`}
                onClick={() => setActiveModalTab('payment')}
              >
                <span className="tab-icon">💳</span> Financials
                {activeModalTab === 'payment' && <div className="tab-indicator" />}
              </button>
            </div>

            <div className="modal-scroll-area">
              {activeModalTab === 'info' && (
                <div className="tab-fade-content info-grid">
                  <div className="main-column">
                    <div className="sleek-section-card">
                      <div className="section-header">
                        <span className="section-badge">CLIENT INTELLIGENCE</span>
                      </div>
                      <div className="intelligence-stack">
                        <div className="intel-item">
                          <div className="intel-icon">👤</div>
                          <div className="intel-data">
                            <label>Assigned Customer</label>
                            <p className="primary-text">{selectedJob.customerName}</p>
                          </div>
                        </div>
                        <div className="intel-item">
                          <div className="intel-icon">📍</div>
                          <div className="intel-data">
                            <label>Mission Location</label>
                            <div className="address-container" onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedJob.address)}`, "_blank")}>
                              <p className="address-text">{selectedJob.address}</p>
                              <div className="nav-shortcut">MAP</div>
                            </div>
                          </div>
                        </div>
                        <div className="intel-item">
                          <div className="intel-icon">⏰</div>
                          <div className="intel-data">
                            <label>Deployment Window</label>
                            <p className="primary-text">{new Date(selectedJob.date).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</p>
                            <span className={`time-chip ${selectedJob.timeFrame === "EMERGENCY" ? "emergency" : ""}`}>
                              {selectedJob.timeFrame === "EMERGENCY" ? "🚨 EMERGENCY ALERT" : (selectedJob.timeFrame || "ASAP")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="sleek-section-card" style={{ marginTop: '24px' }}>
                      <div className="section-header">
                        <span className="section-badge">SERVICE PARAMETERS</span>
                      </div>
                      <div className="mission-description">
                        {selectedJob.description || "No tactical briefing data provided for this deployment."}
                      </div>
                    </div>
                  </div>

                  <div className="side-column">
                    <div className="sleek-section-card inventory-card">
                      <div className="section-header">
                        <span className="section-badge">MISSION INVENTORY</span>
                        {selectedJob.materialsDeducted && (
                          <div className="sync-status">SYNCED ✅</div>
                        )}
                      </div>
                      <div className="inventory-list">
                        {Object.entries(selectedJob.materials || {}).filter(([_, q]) => q > 0).length > 0 ? (
                          Object.entries(selectedJob.materials || {}).filter(([_, q]) => q > 0).map(([m, q]) => (
                            <div key={m} className="inventory-row">
                              <span className="item-name">{m.replace(/_/g, " ")}</span>
                              <span className="item-qty">x{q}</span>
                            </div>
                          ))
                        ) : (
                          <div className="empty-state">No materials logged</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

               {activeModalTab === 'notes' && (() => {
                 const { userNotes, autoLogs } = parseNotes(selectedJob.notes);
                 return (
                  <div className="tab-fade-content notes-layout">
                    <div className="notes-editor-box">
                        <div className="section-header">
                          <span className="section-badge">FIELD LOG ACTIVITY</span>
                        </div>
                        <textarea 
                          className="sleek-textarea"
                          value={tempNotes}
                          onChange={(e) => {
                            setTempNotes(e.target.value);
                          }}
                          onBlur={async () => {
                            const { autoLogs } = parseNotes(selectedJob.notes);
                            const newTotalNotes = (tempNotes + (autoLogs.length > 0 ? '\n' + autoLogs.join('\n') : ''));
                            const updated = { ...selectedJob, notes: newTotalNotes };
                            setSelectedJob(updated);
                            setJobs(prev => prev.map(j => j.id === selectedJob.id ? updated : j));
                            await StitchService.submitJob(updated);
                          }}
                          placeholder="Log detailed updates or site observations..."
                        />
                        {autoLogs.length > 0 && (
                          <div className="auto-ledger-box">
                            <div className="ledger-header">
                              <span>System Automated Ledger</span>
                            </div>
                            {autoLogs.map((log, li) => (
                              <div key={li} className="ledger-row">
                                <span className="ledger-icon">🛡️</span>
                                <span>{log.replace(/\[|\]/g, '')}</span>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                    <div className="photos-records-box">
                       <div className="section-header" style={{ justifyContent: 'space-between' }}>
                         <span className="section-badge">VISUAL RECORDS</span>
                         <label className="btn-add-record">
                           + ADD PHOTO
                           <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleModalPhotoUpload} />
                         </label>
                       </div>
                       <div className="sleek-photo-grid">
                         {(selectedJob.jobPhotos || []).map((photo, i) => (
                           <div key={i} className="sleek-photo-card">
                             <img src={photo} alt="" onError={(e) => { e.target.src = "https://placehold.co/600x400?text=Photo+Unavailable"; }} />
                             <div className="photo-actions">
                                 <button 
                                   onClick={() => {
                                     if (deletePhotoConfirmIdx === i) {
                                       handleDeleteModalPhoto(i);
                                     } else {
                                       setDeletePhotoConfirmIdx(i);
                                     }
                                   }} 
                                   className="delete-photo-btn"
                                   style={{ 
                                      background: deletePhotoConfirmIdx === i ? '#ef4444' : 'rgba(0,0,0,0.5)',
                                      color: 'white',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      borderRadius: '8px',
                                      width: '32px',
                                      height: '32px',
                                      padding: 0
                                   }}
                                 >
                                   {deletePhotoConfirmIdx === i ? <ExclamationIcon size={16} /> : <TrashIcon size={16} />}
                                 </button>
                             </div>
                           </div>
                         ))}
                       </div>
                    </div>
                  </div>
                 );
               })()}

              {activeModalTab === 'payment' && (
                <div className="tab-fade-content payment-vibe">
                  {selectedJob.isPaid ? (
                    <div className="paid-summary-layout">
                      <div className="payment-summary-card">
                        <div className="cleared-badge">PAYMENT CLEARED</div>
                        <div className="payment-hero">
                           <div className="method-icon">
                             {selectedJob.paymentMethod === 'Cash' ? '💵' : selectedJob.paymentMethod === 'Check' ? '📝' : selectedJob.paymentMethod === 'Card' ? '💳' : '🌐'}
                           </div>
                           <div className="total-stack">
                             <div className="final-total">${selectedJob.finalAmount || selectedJob.amount}</div>
                             <div className="cleared-via">via {selectedJob.paymentMethod}</div>
                           </div>
                        </div>
                        
                        <div className="payment-breakdown">
                           <div className="breakdown-row">
                              <span>Base Amount</span>
                              <strong>${selectedJob.amount}</strong>
                           </div>
                           {(selectedJob.paymentMethod === 'Card' || selectedJob.paymentMethod === 'Online') && (
                             <div className="breakdown-row">
                                <span className="fee-label">Processing Fee (3%)</span>
                                <strong>+${(parseFloat(selectedJob.finalAmount) - parseFloat(selectedJob.amount)).toFixed(2)}</strong>
                             </div>
                           )}
                           <div className="breakdown-divider" />
                           <div className="breakdown-row total">
                              <span>Total Collected</span>
                              <strong className="green-text">${selectedJob.finalAmount || selectedJob.amount}</strong>
                           </div>
                        </div>
                      </div>

                      <div className="verification-proof-box">
                        <div className="section-header">
                            <span className="section-badge">VERIFICATION RECORD</span>
                        </div>
                        {selectedJob.paymentPhoto ? (
                          <div className="proof-photo-wrapper" onClick={() => setZoomingVerificationPhoto(selectedJob.paymentPhoto)}>
                            <img src={selectedJob.paymentPhoto} alt="Payment Proof" onError={(e) => { e.target.src = "https://placehold.co/600x400?text=Backup+Photo"; }} />
                            <div className="proof-overlay">
                               <button 
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const updated = { ...selectedJob, paymentPhoto: null };
                                    setJobs(prev => prev.map(j => j.id === selectedJob.id ? updated : j));
                                    setSelectedJob(updated);
                                    await StitchService.submitJob(updated);
                                  }}
                                  className="btn-remove-record"
                                >
                                  REMOVE RECORD
                                </button>
                                <div className="zoom-hint">CLICK TO ZOOM</div>
                            </div>
                          </div>
                        ) : (
                          <div className="missing-proof-state">
                             <div className="missing-icon">📷</div>
                             <p>Verification photo missing</p>
                             <label className="btn-reupload">
                                + RE-ADD PHOTO
                                <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleReAddPaymentPhoto} />
                             </label>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="pending-payment-state">
                       <div className="pending-icon">💎</div>
                       <h2>Mission Outstanding</h2>
                       <p>Collection has not been initiated for this deployment yet.</p>
                       {!selectedJob.materialsDeducted && (
                          <button className="btn-collect-now" onClick={handleAcceptPayment}>
                            INITIATE COLLECTION 💳
                          </button>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <footer className="sleek-modal-footer">
              <button className="btn-close-modal" onClick={closeJobDetails}>CLOSE BRIEFING</button>
              
              {!isWorker && (
                <button className="btn-modify-dispatch" onClick={() => navigate("/job-entry/draft", { state: { job: selectedJob } })}>MODIFY DISPATCH</button>
              )}
              
              {!selectedJob.materialsDeducted && (
                <button 
                  className="btn-complete-cta" 
                  onClick={handleAcceptPayment}
                >
                  FINALIZE MISSION
                </button>
              )}
              
              {selectedJob.materialsDeducted && (
                <div className="completion-badge">
                   <CheckCircleIcon size={18} /> MISSION COMPLETED
                </div>
              )}
            </footer>
          </div>
        </div>
      )}
      {showPaymentSelector && (
        <div 
          className="modal-overlay-blur" 
          style={{ zIndex: 20000 }} 
          onMouseDown={(e) => { if (e.target === e.currentTarget) setIsMouseDownOnOverlay(true); }}
          onMouseUp={(e) => { 
            if (e.target === e.currentTarget && setIsMouseDownOnOverlay && !isProcessingPayment) {
              setShowPaymentSelector(false); 
              setPaymentStep('selector'); 
            }
            setIsMouseDownOnOverlay(false);
          }}
        >
          <div className="glass-card animate-enter" style={{ width: paymentStep === 'card-entry' ? '540px' : '480px', padding: '40px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            
            {paymentStep === 'selector' && (
              <>
                <div style={{ marginBottom: '32px' }}>
                  <h3 style={{ fontSize: '1.5rem', fontWeight: 900, marginBottom: '8px' }}>Collect Payment</h3>
                  <p style={{ fontSize: '0.9rem', opacity: 0.6 }}>Choose the clearing method</p>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <button className="payment-method-card" onClick={() => startPaymentFlow('Cash')}>
                    <div className="payment-icon">💵</div>
                    <div className="payment-label">Cash Payment</div>
                  </button>
                  <button className="payment-method-card" onClick={() => startPaymentFlow('Check')}>
                    <div className="payment-icon">📝</div>
                    <div className="payment-label">Check Payment</div>
                  </button>
                  <button className="payment-method-card premium" onClick={() => startPaymentFlow('Card')}>
                    <div className="payment-icon">💳</div>
                    <div className="payment-label">Card Payment</div>
                    <div className="fee-badge">+3% fee</div>
                  </button>
                  <button className="payment-method-card online" onClick={() => startPaymentFlow('Online')}>
                    <div className="payment-icon">🌐</div>
                    <div className="payment-label">Online Payment</div>
                    <div className="fee-badge">+3% fee</div>
                  </button>
                </div>
              </>
            )}

            {paymentStep === 'amount' && (
              <div className="fade-in">
                <div style={{ fontSize: '3rem', marginBottom: '16px' }}>{tempMethod === 'Cash' ? '💵' : tempMethod === 'Check' ? '📝' : tempMethod === 'Card' ? '💳' : '🌐'}</div>
                <h3 style={{ fontSize: '1.4rem', fontWeight: 900, marginBottom: '24px' }}>How much was collected?</h3>
                <div style={{ position: 'relative', marginBottom: '32px' }}>
                  <span style={{ position: 'absolute', left: '20px', top: '50%', transform: 'translateY(-50%)', fontSize: '1.5rem', fontWeight: 900, opacity: 0.4 }}>$</span>
                  <input 
                    type="number" 
                    value={tempAmount}
                    onChange={(e) => setTempAmount(e.target.value)}
                    style={{ width: '100%', padding: '20px 20px 20px 44px', fontSize: '1.8rem', fontWeight: 900, borderRadius: '16px', border: '2px solid #adff2f', background: 'rgba(173,255,47,0.05)', textAlign: 'left', outline: 'none' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '12px' }}>
                   <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setPaymentStep('selector')}>Back</button>
                   <button 
                     className="btn-premium-ui primary" 
                     style={{ flex: 2, justifyContent: 'center' }} 
                     onClick={() => setPaymentStep(tempMethod === 'Card' ? 'card-entry' : 'photo')}
                   >
                     Confirm Amount
                   </button>
                </div>
              </div>
            )}

            {paymentStep === 'card-entry' && (
              <div className="fade-in" style={{ textAlign: 'left' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
                  <div style={{ width: '40px', height: '40px', background: '#adff2f11', color: '#adff2f', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CameraIcon size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900 }}>Secure Card Entry</h3>
                    <p style={{ margin: 0, fontSize: '0.75rem', opacity: 0.6 }}>Swipe or Enter Merchant Tokens</p>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: '16px' }}>
                  <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>CARDHOLDER NAME</label>
                    <input 
                      className="form-input" 
                      placeholder="Jane Doe" 
                      value={cardData.name} 
                      onChange={(e) => setCardData({...cardData, name: e.target.value})}
                      style={{ margin: 0, fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>CARD NUMBER</label>
                    <input 
                      className="form-input" 
                      placeholder="0000 0000 0000 0000" 
                      maxLength={19}
                      value={cardData.number}
                      onChange={(e) => {
                         let val = e.target.value.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();
                         setCardData({...cardData, number: val});
                      }}
                      style={{ margin: 0, fontWeight: 700, letterSpacing: '2px' }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                     <div>
                       <label style={{ fontSize: '0.7rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>EXPIRE DATE</label>
                       <input 
                         className="form-input" 
                         placeholder="MM/YY" 
                         maxLength={5}
                         value={cardData.expiry}
                         onChange={(e) => {
                            let val = e.target.value.replace(/\D/g, '');
                            if (val.length >= 2) val = val.slice(0,2) + '/' + val.slice(2,4);
                            setCardData({...cardData, expiry: val});
                         }}
                         style={{ margin: 0, fontWeight: 700 }}
                       />
                     </div>
                     <div>
                       <label style={{ fontSize: '0.7rem', fontWeight: 900, opacity: 0.4, textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>CVV/CVC</label>
                       <input 
                         className="form-input" 
                         placeholder="123" 
                         maxLength={4}
                         style={{ margin: 0, fontWeight: 700 }}
                         value={cardData.cvv}
                         onChange={(e) => setCardData({...cardData, cvv: e.target.value.replace(/\D/g, '')})}
                       />
                     </div>
                  </div>
                </div>

                <div style={{ marginTop: '32px', display: 'flex', gap: '12px' }}>
                   <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setPaymentStep('amount')}>Back</button>
                   <button 
                     className="btn-premium-ui primary" 
                     style={{ flex: 2, justifyContent: 'center' }}
                     disabled={!cardData.name || cardData.number.length < 15 || isProcessingPayment}
                     onClick={finalizePayment}
                   >
                     {isProcessingPayment ? 'Syncing...' : 'Collect & Finish'}
                   </button>
                </div>
              </div>
            )}

            {paymentStep === 'photo' && (
              <div className="fade-in">
                <div style={{ fontSize: '3rem', marginBottom: '16px' }}>📸</div>
                <h3 style={{ fontSize: '1.4rem', fontWeight: 900, marginBottom: '8px' }}>Payment Verification</h3>
                <p style={{ opacity: 0.6, marginBottom: '24px' }}>Capture a photo of the payment/receipt</p>
                
                <div style={{ marginBottom: '32px', height: '350px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', borderRadius: '20px', border: '2px dashed #e2e8f0', position: 'relative', overflow: 'hidden' }}>
                   {tempPhoto ? (
                     <img src={tempPhoto} alt="Verification" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                   ) : (
                     <label style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                        <CameraIcon size={48} color="#94a3b8" />
                        <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#94a3b8' }}>TAP TO CAPTURE</span>
                        <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={handlePaymentPhotoUpload} />
                     </label>
                   )}
                </div>

                <div style={{ display: 'flex', gap: '12px' }}>
                   <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setPaymentStep(tempMethod === 'Card' ? 'card-entry' : 'amount')}>Back</button>
                   <button 
                     className={`btn-premium-ui ${!tempPhoto ? 'secondary' : 'primary'}`} 
                     style={{ flex: 2, justifyContent: 'center', opacity: !tempPhoto ? 0.6 : 1, transition: 'all 0.2s', cursor: !tempPhoto ? 'not-allowed' : 'pointer' }} 
                     disabled={!tempPhoto || isProcessingPayment}
                     onClick={finalizePayment}
                   >
                     {isProcessingPayment ? 'Syncing...' : (!tempPhoto ? '📸 Photo Proof Required' : 'Collect & Finish')}
                   </button>
                </div>
              </div>
            )}

            {paymentStep === 'selector' && (
              <button 
                className="btn" 
                style={{ marginTop: '32px', width: '100%', padding: '16px', border: '1px solid #e2e8f0', borderRadius: '12px', background: 'white', color: '#64748b', fontWeight: 800 }}
                onClick={() => { setShowPaymentSelector(false); setPaymentStep('selector'); }}
              >
                DISMISS
              </button>
            )}
          </div>
        </div>
      )}
      {zoomingVerificationPhoto && (
        <div 
          style={{ 
            position: 'fixed', 
            top: 0, 
            left: 0, 
            right: 0, 
            bottom: 0, 
            background: 'rgba(0,0,0,0.95)', 
            zIndex: 30000, 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            cursor: 'zoom-out'
          }} 
          onClick={() => setZoomingVerificationPhoto(null)}
        >
          <img 
            src={zoomingVerificationPhoto} 
            alt="Zoomed" 
            style={{ maxHeight: '90vh', maxWidth: '90vw', borderRadius: '12px', boxShadow: '0 0 50px rgba(0,0,0,0.5)' }} 
          />
          <button 
            style={{ 
              position: 'absolute', 
              top: '24px', 
              right: '24px', 
              background: 'white', 
              border: 'none', 
              borderRadius: '50%', 
              width: '44px', 
              height: '44px', 
              fontSize: '24px', 
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onClick={() => setZoomingVerificationPhoto(null)}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export default Schedule;
