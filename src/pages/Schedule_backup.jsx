import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { LariaAvatar } from '../components/LariaAvatar';
import { ChevronLeftIcon, TrashIcon, WarehouseIcon, CheckIcon, WrenchIcon, CheckCircleIcon, ClockIcon, AlertTriangleIcon, SearchIcon, FilterIcon, SortIcon } from '../components/Icons';
import './Schedule.css';

// Mock Status Options since we don't have a real backend for them yet
const JOB_STATUSES = ['Scheduled', 'Dispatched', 'In Progress', 'Completed', 'Cancelled'];

function Schedule({ user }) {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('schedule_view_mode') || 'calendar'); // 'calendar' or 'list'
  
  useEffect(() => {
    localStorage.setItem('schedule_view_mode', viewMode);
  }, [viewMode]);

  const [jobs, setJobs] = useState([]);
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // Modal State
  const [selectedJob, setSelectedJob] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortOption, setSortOption] = useState('date');
  const itemsPerPage = 6;
  
  // Filtered Jobs for List View
  const filteredListJobs = useMemo(() => {
    let result = jobs;
    if (searchQuery) {
      const lower = searchQuery.toLowerCase();
      result = result.filter(j => 
        j.customerName.toLowerCase().includes(lower) ||
        j.jobType.toLowerCase().includes(lower) ||
        j.address.toLowerCase().includes(lower)
      );
    }
    
    return result.sort((a, b) => {
       if (sortOption === 'date') return new Date(b.date) - new Date(a.date);
       if (sortOption === 'client') return a.customerName.localeCompare(b.customerName);
       if (sortOption === 'status') return a.status.localeCompare(b.status);
       if (sortOption === 'service') return a.jobType.localeCompare(b.jobType);
       return 0;
    });
  }, [jobs, searchQuery, sortOption]);

  const totalPages = Math.ceil(filteredListJobs.length / itemsPerPage);
  const currentListJobs = filteredListJobs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    const fetchJobs = () => {
      // Adding mock 'status' if missing for demo purposes
      const rawJobs = StitchService.getJobs();
      const enhancedJobs = rawJobs.map(j => ({
        ...j,
        status: j.status || 'Scheduled', // Default
        details: j.details || 'Standard installation procedure.'
      }));
      setJobs(enhancedJobs);
    };
    fetchJobs();
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, []);

  // Calendar Logic
  const monthData = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    const monthName = currentDate.toLocaleString('default', { month: 'long' });
    
    // Days from prev month to fill the first week
    const prevMonthDays = [];
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      prevMonthDays.push({ day: prevMonthLastDay - i, currentMonth: false });
    }
    
    // Days of current month
    const currentMonthDays = [];
    for (let i = 1; i <= daysInMonth; i++) {
      currentMonthDays.push({ day: i, currentMonth: true });
    }
    
    // Days for next month to fill the last week
    const totalDays = [...prevMonthDays, ...currentMonthDays];
    const nextMonthDays = [];
    const remaining = 42 - totalDays.length; // 6 rows of grid
    for (let i = 1; i <= remaining; i++) {
      nextMonthDays.push({ day: i, currentMonth: false });
    }
    
    return {
      monthName,
      year,
      allDays: [...totalDays, ...nextMonthDays]
    };
  }, [currentDate]);

  const changeMonth = (offset) => {
    const next = new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1);
    setCurrentDate(next);
  };

  const getJobsForDay = (day, isCurrentMonth) => {
    if (!isCurrentMonth) return [];
    const dateToMatch = new Date(currentDate.getFullYear(), currentDate.getMonth(), day).toDateString();
    return jobs.filter(j => {
      if (!j.date) return false;
      return new Date(j.date).toDateString() === dateToMatch;
    });
  };

  const handleRegisterJob = (day) => {
    const selectedDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
    // Navigate to JobEntry with pre-filled date
    navigate('/job-entry', { state: { initialDate: selectedDate.toISOString() } });
  };

  const openJobDetails = (job, e) => {
    e.stopPropagation();
    setSelectedJob(job);
    setShowModal(true);
  };

    setSelectedJob(null);
    setIsEditing(false);
    setEditForm(null);
  };

  const handleEditClick = () => {
    setEditForm({ ...selectedJob });
    setIsEditing(true);
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setEditForm(prev => ({ ...prev, [name]: value }));
  };

  const handleSaveEdit = () => {
    StitchService.submitJob(editForm);
    
    // Update local jobs state
    setJobs(prev => prev.map(j => j.id === editForm.id ? editForm : j));
    setSelectedJob(editForm);
    setIsEditing(false);
  };

  const updateJobStatus = (newStatus) => {
    // In a real app, this would call StitchService.updateJob(id, { status: newStatus })
    // For now, we update local state to simulate
    const updatedJobs = jobs.map(j => 
       j.id === selectedJob.id ? { ...j, status: newStatus } : j
    );
    StitchService.submitJob({ ...selectedJob, status: newStatus }); // Persist to simulated backend
    setJobs(updatedJobs);
    setSelectedJob({ ...selectedJob, status: newStatus });
  };

  const handleAddJob = () => {
    // Navigate to JobEntry with the currently viewed month/year, default to today if in current month
    const now = new Date();
    let targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), now.getDate());
    
    // If we're not in the current month, default to the 1st of that month
    if (currentDate.getMonth() !== now.getMonth() || currentDate.getFullYear() !== now.getFullYear()) {
      targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    }
    
    navigate('/job-entry', { state: { initialDate: targetDate.toISOString() } });
  };

  const handleDeleteJob = () => {
    if (!selectedJob) return;
    if (window.confirm(`Are you sure you want to delete the job for ${selectedJob.customerName}?`)) {
       StitchService.deleteJob(selectedJob.id);
       const updatedJobs = jobs.filter(j => j.id !== selectedJob.id);
       setJobs(updatedJobs);
       closeModal();
    }
  };

  return (
    <div className="schedule-container fade-in">
      <header className="schedule-header" style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', padding: '24px 0', borderBottom: '1px solid var(--border-color)', marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
           <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ChevronLeftIcon size={24} />
           </button>
           <span style={{ fontSize: '0.9rem', fontWeight: 800, letterSpacing: '0.1em', color: '#64748b', whiteSpace: 'nowrap' }}>OPERATIONS CENTER</span>
        </div>
        
        <h1 style={{ gridColumn: '2', fontSize: '2.5rem', fontWeight: 900, letterSpacing: '-0.02em', margin: 0, textAlign: 'center', whiteSpace: 'nowrap' }}>
          Fleet Schedule & Dispatch
        </h1>
        
        <div style={{ justifySelf: 'end' }}>
           <div className="view-toggle-controls" style={{ display: 'flex', gap: '8px', background: 'white', padding: '4px', borderRadius: '50px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
             <button 
               className={`toggle-btn ${viewMode === 'calendar' ? 'active' : ''}`}
               onClick={() => setViewMode('calendar')}
               style={{ 
                  padding: '8px 24px', 
                  borderRadius: '100px', 
                  border: 'none', 
                  background: viewMode === 'calendar' ? 'black' : 'transparent', 
                  color: viewMode === 'calendar' ? 'white' : '#64748b', 
                  fontWeight: 700, 
                  cursor: 'pointer',
                  transition: 'all 0.2s'
               }}
             >
                Calendar
             </button>
             <button 
               className={`toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
               onClick={() => setViewMode('list')}
               style={{ 
                  padding: '8px 24px', 
                  borderRadius: '100px', 
                  border: 'none', 
                  background: viewMode === 'list' ? 'black' : 'transparent', 
                  color: viewMode === 'list' ? 'white' : '#64748b', 
                  fontWeight: 700, 
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
             >
                Job List
             </button>
           </div>
        </div>

        {viewMode === 'calendar' && (
           <div className="calendar-nav-controls" style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '24px', marginTop: '24px' }}>
             <button className="nav-arrow" onClick={() => changeMonth(-1)} style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ChevronLeftIcon size={16} />
             </button>
             <div className="current-month-display" style={{ fontSize: '1.2rem', fontWeight: 800, letterSpacing: '0.05em' }}>
               <span className="month-name">{monthData.monthName.toUpperCase()}</span>
               <span className="year-name" style={{ marginLeft: '8px', color: '#64748b' }}>{monthData.year}</span>
             </div>
             <button className="nav-arrow" onClick={() => changeMonth(1)} style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'rotate(180deg)' }}>
                <ChevronLeftIcon size={16} />
             </button>
           </div>
        )}
      </header>

      <div className={`schedule-layout ${viewMode === 'calendar' ? 'calendar-mode' : 'list-mode'}`}>
        {viewMode === 'calendar' ? (
           <div className="calendar-main-wrapper">
             <div className="calendar-grid-header">
               {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map(d => (
                 <div key={d} className="calendar-header-cell">{d}</div>
               ))}
             </div>
             
             <div className="calendar-grid-body">
               {monthData.allDays.map((dateObj, idx) => {
                 const dayJobs = getJobsForDay(dateObj.day, dateObj.currentMonth);
                 const isToday = dateObj.currentMonth && 
                                 dateObj.day === new Date().getDate() && 
                                 currentDate.getMonth() === new Date().getMonth();

                 return (
                   <div 
                     key={idx} 
                     className={`calendar-day-cell ${!dateObj.currentMonth ? 'alt-month' : ''} ${isToday ? 'is-today' : ''}`}
                     onClick={() => dateObj.currentMonth && handleRegisterJob(dateObj.day)}
                   >
                     <div className="day-header">
                        <span className="day-number">{dateObj.day}</span>
                        {isToday && <span style={{ fontSize: '0.6rem', fontWeight: 800, color: '#10b981' }}>TODAY</span>}
                     </div>
                     
                     <div className="day-content">
                       {dayJobs.map(job => (
                         <div 
                           key={job.id} 
                           className={`event-chip status-${job.status.toLowerCase().replace(' ', '-')}`}
                           onClick={(e) => openJobDetails(job, e)}
                         >
                            <div className="chip-time">
                              {new Date(job.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <div className="chip-client">{job.customerName}</div>
                            <div className="chip-title">{job.jobType}</div>
                         </div>
                       ))}
                     </div>

                     <button
                        className="btn-day-add"
                        onClick={(e) => { e.stopPropagation(); handleRegisterJob(dateObj.day); }}
                        style={{
                           position: 'absolute',
                           bottom: '4px',
                           right: '4px',
                           width: '24px',
                           height: '24px',
                           borderRadius: '50%',
                           border: 'none',
                           background: '#e2e8f0',
                           color: '#64748b',
                           fontSize: '1.2rem',
                           lineHeight: '1',
                           display: 'flex',
                           alignItems: 'center',
                           justifyContent: 'center',
                           cursor: 'pointer',
                           zIndex: 2,
                           opacity: 0.6
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--primary-color)'; e.currentTarget.style.color = 'black'; e.currentTarget.style.opacity = '1'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = '#e2e8f0'; e.currentTarget.style.color = '#64748b'; e.currentTarget.style.opacity = '0.6'; }}
                     >
                        +
                     </button>
                   </div>
                 );
               })}
             </div>
           </div>
        ) : (
           <div className="job-list-container fade-in">
              {/* Metrics Row */}
              <div className="metrics-row">
                 <div className="metric-card-clean">
                    <div className="metric-header">
                       <span className="metric-title">Completed Today</span>
                       <div className="metric-icon" style={{ background: '#d1fae5', color: '#065f46', width: '40px', height: '40px' }}>
                          <CheckCircleIcon size={20} />
                       </div>
                    </div>
                    <div className="metric-value">{jobs.filter(j => j.status === 'Completed' && new Date(j.date).getDate() === new Date().getDate()).length}</div>
                    <div className="metric-trend positive">↑ +15% from yesterday</div>
                 </div>
                 <div className="metric-card-clean">
                    <div className="metric-header">
                       <span className="metric-title">Pending Jobs</span>
                       <div className="metric-icon" style={{ background: '#dbeafe', color: '#1e40af', width: '40px', height: '40px' }}>
                          <ClockIcon size={20} />
                       </div>
                    </div>
                    <div className="metric-value">{jobs.filter(j => j.status === 'Scheduled' || j.status === 'Dispatched').length}</div>
                    <div className="metric-trend neutral">Current active queue</div>
                 </div>
                 <div className="metric-card-clean">
                    <div className="metric-header">
                       <span className="metric-title">Overdue</span>
                       <div className="metric-icon" style={{ background: '#fee2e2', color: '#991b1b', width: '40px', height: '40px' }}>
                          <AlertTriangleIcon size={20} />
                       </div>
                    </div>
                    <div className="metric-value">{jobs.filter(j => new Date(j.date) < new Date() && j.status !== 'Completed').length}</div>
                    <div className="metric-trend negative">Requires attention</div>
                 </div>
              </div>

              {/* List Header */}
              <div className="list-controls-header" style={{ flexWrap: 'wrap', gap: '16px' }}>
                 <h2 className="list-title" style={{ marginRight: 'auto' }}>Today's Jobs</h2>
                 <div className="list-actions" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                    <div className="search-bar-stitch" style={{ width: 'auto', minWidth: '240px' }}>
                       <span className="search-icon-stitch"><SearchIcon size={16} /></span>
                       <input 
                         type="text" 
                         className="search-input-stitch" 
                         placeholder="Quick search..." 
                         value={searchQuery}
                         onChange={(e) => setSearchQuery(e.target.value)}
                       />
                    </div>
                    
                    {/* Sort Dropdown */}
                    <div style={{ position: 'relative' }}>
                        <select 
                           value={sortOption} 
                           onChange={(e) => setSortOption(e.target.value)}
                           className="btn-sort"
                           style={{ appearance: 'none', paddingRight: '36px', minWidth: '160px', height: '100%', cursor: 'pointer' }}
                        >
                           <option value="date">Sort: Date</option>
                           <option value="client">Sort: Client</option>
                           <option value="status">Sort: Status</option>
                           <option value="service">Sort: Service</option>
                        </select>
                        <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748b' }}>
                           <SortIcon size={16} />
                        </div>
                    </div>

                    <button className="btn btn-primary" onClick={handleAddJob} style={{ whiteSpace: 'nowrap' }}>
                       + Create New Job
                    </button>
                 </div>
              </div>

              {/* Table */}
              <div className="stitch-table-wrapper">
                 <div className="stitch-table-header">
                    <div>JOB ID</div>
                    <div>CLIENT NAME</div>
                    <div>SERVICE TYPE</div>
                    <div>SCHEDULED TIME</div>
                    <div>STATUS</div>
                    <div></div>
                 </div>
                 <div className="stitch-table-body">
                    {currentListJobs.length === 0 && (
                       <div style={{ padding: '48px', textAlign: 'center', opacity: 0.5 }}>No jobs match your search.</div>
                    )}
                    {currentListJobs.map(job => (
                       <div key={job.id} className="stitch-table-row" onClick={(e) => openJobDetails(job, e)}>
                          <div className="job-id-cell">#{String(job.id).slice(-4)}</div>
                          <div>
                             <div className="client-cell-primary">{job.customerName}</div>
                             <div className="client-cell-sub">{job.address}</div>
                          </div>
                          <div className="service-type-cell">{job.jobType}</div>
                          <div className="time-cell">
                             {new Date(job.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                             <span style={{ fontSize: '0.8em', marginLeft: '6px', opacity: 0.6 }}>{new Date(job.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                          </div>
                          <div>
                             <span className={`status-badge-lg ${job.status.toLowerCase().replace(' ', '-')}`} style={{ fontSize: '0.7rem', padding: '4px 12px' }}>
                                 {job.status === 'In Progress' ? '● In Progress' : job.status}
                             </span>
                          </div>
                          <div style={{ textAlign: 'center' }}>
                            <button 
                                className="btn-icon-danger"
                                onClick={(e) => { 
                                  e.stopPropagation(); 
                                  setSelectedJob(job);
                                  if (window.confirm(`Delete job for ${job.customerName}?`)) {
                                      StitchService.deleteJob(job.id);
                                      setJobs(prev => prev.filter(j => j.id !== job.id));
                                  }
                                }}
                                style={{ padding: '4px', background: 'transparent', border: 'none', cursor: 'pointer', opacity: 0.5 }}
                                title="Delete Job"
                            >
                                <TrashIcon size={16} color="#ef4444" />
                            </button>
                          </div>
                       </div>
                    ))}
                 </div>
                 <div className="table-footer">
                    <div className="pagination-info">
                       Showing <strong>{(currentPage - 1) * itemsPerPage + 1} - {Math.min(currentPage * itemsPerPage, filteredListJobs.length)}</strong> of <strong>{filteredListJobs.length}</strong> jobs
                    </div>
                    <div className="pagination-controls">
                       <button 
                         className="btn-page" 
                         disabled={currentPage === 1}
                         onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                       >
                         Previous
                       </button>
                       <button 
                         className="btn-page" 
                         disabled={currentPage === totalPages}
                         onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                       >
                         Next
                       </button>
                    </div>
                 </div>
              </div>
           </div>
        )}

        {/* Sidebar - Only show in Calendar Mode */}
        {viewMode === 'calendar' && (
          <aside className="calendar-sidebar">
             {/* LARIA INTELLIGENCE */}
             <div className="laria-context-box animate-enter">
                <div className="laria-header">
                   <LariaAvatar size={48} />
                   <div>
                      <h4 style={{ margin: 0, color: '#adff2f' }}>Laria Intelligence</h4>
                      <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>FLEET MONITORING ACTIVE</span>
                   </div>
                </div>
                <p className="laria-message">
                  "I'm tracking {jobs.length} active deployments. Efficiency metrics suggest moving the 'Smith' tankless install to Thursday would save 12 miles of fleet travel."
                </p>
                <div style={{ display: 'grid', gap: '12px' }}>
                   <button className="btn btn-secondary" style={{ border: 'none', background: 'rgba(255,255,255,0.1)', color: 'white' }}>
                      Auto-Optimize Route
                   </button>
                   <button className="btn btn-secondary" style={{ border: 'none', background: 'rgba(255,255,255,0.1)', color: 'white' }}>
                      View Heatmap
                   </button>
                </div>
             </div>
 
             {/* STATS */}
             <div className="glass-card animate-enter" style={{ animationDelay: '0.1s' }}>
                <h4 style={{ fontSize: '0.8rem', opacity: 0.6, letterSpacing: '0.1em', marginBottom: '16px' }}>WEEKLY OVERVIEW</h4>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                   <span>Pending Dispatch</span>
                   <strong>{jobs.filter(j => j.status === 'Scheduled').length}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                   <span>Dispatched</span>
                   <strong>{jobs.filter(j => j.status === 'Dispatched').length}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                   <span>In Progress</span>
                   <strong>{jobs.filter(j => j.status === 'In Progress').length}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                   <span style={{ color: '#10b981' }}>Completed</span>
                   <strong style={{ color: '#10b981' }}>{jobs.filter(j => j.status === 'Completed').length}</strong>
                </div>
             </div>
          </aside>
        )}
      </div>

      {/* JOB DETAIL MODAL */}
      {showModal && selectedJob && (
        <div className="modal-overlay" onClick={closeModal}>
           <div className="job-detail-modal" onClick={e => e.stopPropagation()}>
              <header className="modal-header">
                 <div>
                    {isEditing ? (
                        <input 
                            type="text" 
                            name="jobType"
                            value={editForm.jobType}
                            onChange={handleEditChange}
                            className="edit-input-title"
                            placeholder="Job Type"
                        />
                    ) : (
                        <h2 style={{ marginBottom: '4px' }}>{selectedJob.jobType}</h2>
                    )}
                    <span style={{ opacity: 0.5, fontSize: '0.9rem' }}>Job ID: {selectedJob.id}</span>
                 </div>
                 <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                     {!isEditing && (
                         <span className={`status-badge-lg ${selectedJob.status.toLowerCase().replace(' ', '-')}`}>
                            {selectedJob.status}
                         </span>
                     )}
                     <button 
                        className="btn-icon-danger" 
                        onClick={handleDeleteJob}
                        title="Delete Job"
                        style={{ padding: '8px', background: '#fee2e2', borderRadius: '8px', border: 'none', cursor: 'pointer', color: '#ef4444' }}
                     >
                        <TrashIcon size={18} color="#ef4444" />
                     </button>
                 </div>
              </header>
              
              <div className="modal-body">
                 <div className="detail-row">
                    <div className="detail-icon">👤</div>
                    <div className="detail-content">
                       <label>Client</label>
                       {isEditing ? (
                           <>
                               <input 
                                   type="text" 
                                   name="customerName"
                                   value={editForm.customerName}
                                   onChange={handleEditChange}
                                   className="edit-input"
                                   placeholder="Client Name"
                                   style={{ marginBottom: '8px', fontWeight: 'bold' }}
                               />
                               <input 
                                   type="text" 
                                   name="address"
                                   value={editForm.address}
                                   onChange={handleEditChange}
                                   className="edit-input"
                                   placeholder="Address"
                               />
                           </>
                       ) : (
                           <>
                               <p>{selectedJob.customerName}</p>
                               <span style={{ fontSize: '0.85rem', color: '#64748b' }}>{selectedJob.address}</span>
                           </>
                       )}
                    </div>
                 </div>
                 
                 <div className="detail-row">
                    <div className="detail-icon">⏰</div>
                    <div className="detail-content">
                       <label>Schedule</label>
                       {isEditing ? (
                           <input 
                               type="datetime-local" 
                               name="date"
                               value={editForm.date ? new Date(editForm.date).toISOString().slice(0, 16) : ''}
                               onChange={handleEditChange}
                               className="edit-input"
                           />
                       ) : (
                           <p>{new Date(selectedJob.date).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                       )}
                    </div>
                 </div>

                 <div className="detail-row">
                    <div className="detail-icon">📝</div>
                    <div className="detail-content">
                       <label>Notes</label>
                       {isEditing ? (
                           <textarea 
                               name="details"
                               value={editForm.details}
                               onChange={handleEditChange}
                               className="edit-textarea"
                               rows={3}
                           />
                       ) : (
                           <p>{selectedJob.details || "No special instructions provided."}</p>
                       )}
                    </div>
                 </div>
                 
                 {!isEditing && (
                     <div style={{ marginTop: '24px', padding: '16px', background: '#f8fafc', borderRadius: '12px' }}>
                        <label style={{ fontSize: '0.75rem', fontWeight: 700, opacity: 0.6, marginBottom: '8px', display: 'block' }}>UPDATE STATUS</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                           {JOB_STATUSES.map(status => (
                              <button 
                                 key={status}
                                 onClick={() => updateJobStatus(status)}
                                 style={{ 
                                    padding: '6px 12px', 
                                    borderRadius: '8px', 
                                    border: selectedJob.status === status ? '2px solid black' : '1px solid #e2e8f0',
                                    background: selectedJob.status === status ? 'white' : 'transparent',
                                    fontWeight: selectedJob.status === status ? 800 : 500,
                                    fontSize: '0.8rem',
                                    cursor: 'pointer'
                                 }}
                              >
                                 {status}
                              </button>
                           ))}
                        </div>
                     </div>
                 )}
              </div>

              <footer className="modal-actions" style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '20px', borderTop: '1px solid #f1f5f9' }}>
                 {isEditing ? (
                     <>
                        <button className="btn btn-secondary" onClick={() => setIsEditing(false)}>Cancel</button>
                        <button className="btn btn-primary" onClick={handleSaveEdit}>Save Changes</button>
                     </>
                 ) : (
                     <>
                        <button className="btn btn-secondary" onClick={closeModal}>Close</button>
                        <button 
                            className="btn btn-secondary" 
                            onClick={handleEditClick}
                            style={{ background: '#f1f5f9', color: '#0f172a', fontWeight: 600 }}
                        >
                            Edit Job
                        </button>
                        <button 
                            className="btn btn-primary" 
                            onClick={() => navigate('/job-entry', { state: { job: selectedJob } })}
                        >
                            Full Details
                        </button>
                     </>
                 )}
              </footer>
           </div>
        </div>
      )}
    </div>
  );
}

export default Schedule;
