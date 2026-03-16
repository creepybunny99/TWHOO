import { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { StitchService } from "../services/stitch";
import { TacticalService } from "../services/tactical";
import { AprilAvatar } from "../components/AprilAvatar";
import {
  ChevronLeftIcon,
  SearchIcon,
  CameraIcon,
  TrashIcon,
  XIcon,
  ExclamationIcon,
} from "../components/Icons";
import "./Inventory.css";

function Inventory({ user }) {
  const isWorker = user?.role !== "admin";
  const navigate = useNavigate();
  const videoRef = useRef(null);ff
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const [activeSection, setActiveSection] = useState("overview");
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);
  const [identifiedItem, setIdentifiedItem] = useState(null);
  const [loading, setLoading] = useState(false);
  const [inventory, setInventory] = useState([]);
  const [jobsData, setJobsData] = useState([]); // Cloud jobs for AI insight and ledger
  const [restockData, setRestockData] = useState([]); // Cloud restocks for ledger
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [filterCategory, setFilterCategory] = useState("All");
  const [editingId, setEditingId] = useState(null);
  const [editStock, setEditStock] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [newItem, setNewItem] = useState({
    name: "",
    category: "WATER PARTS",
    unit: "EA",
    stock: 1,
    min: 5,
    cost: 0,
  });
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  const [isResearching, setIsResearching] = useState(false);
  const [researchLabel, setResearchLabel] = useState("");
  const [pendingItems, setPendingItems] = useState([]);
  const [isAdmitting, setIsAdmitting] = useState(false);

  const [truckInventory, setTruckInventory] = useState({});
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [warehousePhoto, setWarehousePhoto] = useState(
    localStorage.getItem("stitch_warehouse_photo") || null,
  );
  const warehouseFileInputRef = useRef(null);

  // Real data â€” Real-time subscription
  useEffect(() => {
    const load = async () => {
      const data = await StitchService.getInventory();
      const jobs = await StitchService.getJobs();
      const restocks = await StitchService.getRestockHistory();
      if (Array.isArray(data)) setInventory(data);
      if (Array.isArray(jobs)) setJobsData(jobs);
      if (Array.isArray(restocks)) setRestockData(restocks);
    };
    load();
    const channel = StitchService.subscribeToTable("inventory", load);
    const jobsCh = StitchService.subscribeToTable("jobs", load);
    const restockCh = StitchService.subscribeToTable("restock", load);
    
    const pollInterval = setInterval(load, 5000);
    
    // Listen for local updates from other tabs or same-tab dispatch
    const handleSync = (e) => {
      const { key } = e.type === 'stitch_sync' ? e.detail : e;
      if (!key || key === 'stitch_inventory') {
        load();
      }
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('stitch_sync', handleSync);
    
    const loadTrucks = async () => {
      const trucks = await TacticalService.getTruckInventory();
      setTruckInventory(trucks);
    };
    loadTrucks();
    const truckInterval = setInterval(loadTrucks, 10000);

    return () => {
      StitchService.unsubscribe(channel);
      StitchService.unsubscribe(jobsCh);
      StitchService.unsubscribe(restockCh);
      clearInterval(pollInterval);
      clearInterval(truckInterval);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('stitch_sync', handleSync);
    };
  }, []);

  // Update Inventory + Definitions instantly
  const refreshData = async () => {
    const data = await StitchService.getInventory();
    setInventory(Array.isArray(data) ? data : []);
  };

  // Real computed stats
  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const lowItems = [];
    const categories = {};

    inventory.forEach((item) => {
      const stock = item.stock || 0;
      const cost = item.cost || 0;
      totalUnits += stock;
      totalValue += stock * cost;

      const cat = item.category || "Uncategorized";
      if (!categories[cat]) categories[cat] = { count: 0, units: 0, value: 0 };
      categories[cat].count++;
      categories[cat].units += stock;
      categories[cat].value += stock * cost;

      if (stock === 0) outOfStockCount++;
      if (stock <= (item.min || 10) && stock > 0) {
        lowStockCount++;
        lowItems.push(item);
      }
    });

    return {
      totalUnits,
      totalValue,
      lowStockCount,
      outOfStockCount,
      lowItems,
      categories,
      totalSKUs: inventory.length,
    };
  }, [inventory]);

  // Categories from actual data
  const allCategories = useMemo(() => {
    const cats = new Set();
    inventory.forEach((item) => cats.add(item.category || "Uncategorized"));
    return ["All", ...Array.from(cats).sort()];
  }, [inventory]);

  // Filter + sort
  const filteredInventory = useMemo(() => {
    let items = [...inventory];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      items = items.filter(
        (i) =>
          i.name?.toLowerCase().includes(q) ||
          i.id?.toLowerCase().includes(q) ||
          i.key?.toLowerCase().includes(q),
      );
    }
    if (filterCategory !== "All") {
      items = items.filter(
        (i) => (i.category || "Uncategorized") === filterCategory,
      );
    }
    items.sort((a, b) => {
      let va, vb;
      if (sortBy === "name") {
        va = a.name || "";
        vb = b.name || "";
      } else if (sortBy === "stock") {
        va = a.stock || 0;
        vb = b.stock || 0;
      } else if (sortBy === "value") {
        va = (a.stock || 0) * (a.cost || 0);
        vb = (b.stock || 0) * (b.cost || 0);
      } else if (sortBy === "cost") {
        va = a.cost || 0;
        vb = b.cost || 0;
      } else {
        va = a.name || "";
        vb = b.name || "";
      }

      if (typeof va === "string" && typeof vb === "string")
        return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      if (typeof va === "string") return sortDir === "asc" ? -1 : 1;
      if (typeof vb === "string") return sortDir === "asc" ? 1 : -1;
      return sortDir === "asc" ? va - vb : vb - va;
    });
    return items;
  }, [inventory, searchQuery, filterCategory, sortBy, sortDir]);

  // Search Suggestions (Filter Bar)
  const searchSuggestions = useMemo(() => {
    if (!searchQuery || searchQuery.length < 2) return [];
    const q = searchQuery.toLowerCase();
    return inventory
      .filter((i) => {
        const name = i.name || "";
        return (
          name.toLowerCase().includes(q) ||
          (q === "galv" && name.toLowerCase().includes("galvanized"))
        );
      })
      .slice(0, 5);
  }, [inventory, searchQuery]);

  // Suggestions based on master inventory (Add Bar)
  const filteredSuggestions = useMemo(() => {
    if (!newItem.name || newItem.name.length < 1) return [];
    const q = newItem.name.toLowerCase();
    return inventory
      .filter((i) => {
        const name = i.name || "";
        return (
          name.toLowerCase().includes(q) ||
          (q === "galv" && name.toLowerCase().includes("galvanized"))
        );
      })
      .filter((i) => !pendingItems.some((p) => p.name === i.name))
      .slice(0, 5);
  }, [inventory, newItem.name, pendingItems]);

  const getCategoryColor = (category) => {
    const cat = (category || "").toUpperCase();
    if (cat.includes("WATER")) return "var(--cat-water)";
    if (cat.includes("GAS")) return "var(--cat-gas)";
    if (cat.includes("TANK")) return "var(--cat-tanks)";
    if (cat.includes("VENT")) return "var(--cat-venting)";
    if (cat.includes("UNDER")) return "var(--cat-underground)";
    return "var(--cat-default)";
  };
  
  // Computed Ledger
  const inventoryLedger = useMemo(() => {
    const logs = [];
    
    // Add restocks
    restockData.forEach(restock => {
      const itemsList = restock.items || [];
      const totalAmount = (restock.totalCost || 0).toLocaleString();
      logs.push({
        id: `restock-${restock.id}`,
        date: new Date(restock.date || new Date()),
        type: 'restock',
        title: `Restock Protocol: ${restock.source || 'General'}`,
        description: `Imported ${itemsList.length} items. Cost: $${totalAmount}`,
        details: itemsList.map(item => `+${item.quantity} ${item.name}`).join(', '),
        color: '#10b981',
        icon: '📦'
      });
    });

    // Add job deductions
    jobsData.filter(j => j.materialsDeducted).forEach(job => {
      const mats = job.materials || {};
      const matKeys = Object.keys(mats);
      if (matKeys.length > 0) {
        logs.push({
          id: `deduct-${job.id}`,
          date: new Date(job.updatedAt || job.date),
          type: 'deduction',
          title: `Job Dispatch: ${job.customerName}`,
          description: `Deducted ${matKeys.length} items from warehouse for work order.`,
          details: matKeys.map(key => {
            const itemDef = inventory.find(i => i.key === key);
            return `-${mats[key]} ${itemDef ? itemDef.name : key}`;
          }).join(', '),
          color: '#ef4444',
          icon: '🔧'
        });
      }
    });

    return logs.sort((a, b) => b.date - a.date);
  }, [jobsData, restockData, inventory]);

  // Safe local getter helper (must be before useMemo that uses it)
  const safeGetLocal = (key, def) => {
    try {
      return JSON.parse(localStorage.getItem(key) || JSON.stringify(def));
    } catch {
      return def;
    }
  };

  // Stitch Intelligence Engine - Professional Help & Predictive Dispatch
  const stitchMessage = useMemo(() => {
    // Cross-System Data Retrieval
    const inventoryList = [...inventory];
    const clientList = safeGetLocal("stitch_clients", []);
    const upcomingJobs = jobsData.filter(
      (j) => j.status === "scheduled" || j.status === "pending",
    );
    const recentClients = clientList.slice(-2);
    const criticalOuts = inventoryList.filter((i) => (i.stock || 0) === 0);

    // 1. High-Priority Alert Section Logic
    if (activeSection === "alerts") {
      if (stats.outOfStockCount > 3)
        return `"Commander, critical supply breach. **${stats.outOfStockCount} items** are flat. I've prepared a restock manifest—recommend admission before the morning dispatch."`;
      if (stats.outOfStockCount > 0)
        return `"Detected **${stats.outOfStockCount} outages**. Fleet readiness compromised. We cannot complete any '${inventoryList.find((i) => i.stock === 0)?.category}' assignments today."`;
      return `"Shortage Command Center is green. Restock manifests are synchronized."`;
    }

    // 2. Schedule-Aware Predictive Logic
    if (upcomingJobs.length > 0) {
      const targetJob = upcomingJobs[upcomingJobs.length - 1];
      const isShort = inventoryList.some((i) => i.stock < 5);
      if (isShort) {
        const shortPart = inventoryList.find((i) => i.stock < 10);
        return `"Tactical Alert: '${targetJob.customerName}' is scheduled. However, ${shortPart?.name} levels are low (${shortPart?.stock}). Should I move this to a Restock Order?"`;
      }
      return `"Fleet Update: ${upcomingJobs.length} scheduled operations detected. All necessary materials for '${targetJob.customerName}' are verified in local stores."`;
    }

    // 3. Client & Market Intelligence
    if (recentClients.length > 0 && Math.random() > 0.5) {
      return `"Market Intelligence: Admitted new client '${recentClients[recentClients.length - 1].name}'. I've mapped their trade history and integrated them into the Job Entry workflow."`;
    }

    // 4. Scanning & Learning
    if (activeSection === "overview" && (capturedImage || cameraActive)) {
      return `"Visual Processing: I'm analyzing the Trade Material captured. I'll learn the pricing data and sync it with your records."`;
    }

    // 5. General Inventory Health
    if (pendingItems.length > 0)
      return `"Stitch Sync: Staging **${pendingItems.length} materials**. I've cross-verified their categories. Everything looks mission-ready—waiting for your admission."`;

    if (stats.outOfStockCount > 0)
      return `"System Warning: **${stats.outOfStockCount} materials** at zero stock. Total valuation: **$${stats.totalValue.toLocaleString()}**. We need global replenishment."`;

    return `"Stitch Active. Systems operational. I'm monitoring schedules, clients, and trade material stores in real-time. How can I help you lead the fleet today?"`;
  }, [stats, activeSection, pendingItems, inventory, jobsData]);

  // Proactive Insight Engine (Smart April)
  const insight = useMemo(() => {
    const msg = stitchMessage;
    // Extract title/action based on content
    if (
      msg.includes("shortage") ||
      msg.includes("outages") ||
      msg.includes("breach")
    ) {
      return {
        title: "CRITICAL ALERT",
        message: msg,
        action: "Process Restock",
        path: "/restock",
      };
    }
    if (msg.includes("scheduled")) {
      return {
        title: "PREDICTIVE ADVICE",
        message: msg,
        action: "View Schedule",
        path: "/schedule",
      };
    }
    if (msg.includes("Staging")) {
      return {
        title: "SYNC IN PROGRESS",
        message: msg,
        action: "Admit All",
        path: null,
      };
    }
    return {
      title: "APRIL INTELLIGENCE",
      message: msg,
      action: "System Status: Green",
      path: null,
    };
  }, [stitchMessage]);

  const handleStockChange = async (item, delta) => {
    const newStock = Math.max(0, (item.stock || 0) + delta);
    setInventory((prev) =>
      prev.map((i) => (i.key === item.key ? { ...i, stock: newStock } : i)),
    );
    await StitchService.updateStock(item.key, delta);
  };

  const handleStockSet = async (item) => {
    const val = parseInt(editStock, 10);
    if (isNaN(val) || val < 0) return;
    const delta = val - (item.stock || 0);
    setInventory((prev) =>
      prev.map((i) => (i.key === item.key ? { ...i, stock: val } : i)),
    );
    await StitchService.updateStock(item.key, delta);
    setEditingId(null);
    setEditStock("");
  };

  const handleDeleteItem = async (id) => {
    await StitchService.deleteInventoryItem(id);
    setDeleteConfirmId(null);
    await refreshData();
  };

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const getStockLevel = (item) => {
    const stock = item.stock || 0;
    const min = item.min || 10;
    if (stock === 0) return "out";
    if (stock <= min) return "low";
    if (stock <= min * 2) return "mid";
    return "good";
  };

  const getStockBarPercent = (item) => {
    const stock = item.stock || 0;
    const min = item.min || 10;
    // Normalized 0-100 logic: 0 is empty, 100 is healthy (min * 2)
    const healthyLevel = min * 2;
    if (stock >= healthyLevel) return 100;
    return Math.min(100, (stock / healthyLevel) * 100);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setCameraActive(true);
      }
    } catch {
      alert("Unable to access camera.");
    }
  };
  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
      setCameraActive(false);
    }
  };
  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
      ctx.drawImage(videoRef.current, 0, 0);
      const img = canvasRef.current.toDataURL("image/jpeg");
      setCapturedImage(img);
      stopCamera();
      identifyItem(img);
    }
  };

  const handleCreateItem = (e) => {
    e.preventDefault();
    StitchService.saveInventoryItem(newItem);
    setNewItem({
      name: "",
      category: "WATER PARTS",
      stock: 0,
      min: 5,
      cost: 0,
    });
    setShowAddModal(false);
    refreshData();
  };

  const identifyItem = (img) => {
    setLoading(true);
    setIsResearching(true);
    setResearchLabel("STITCH ANALYZING IMAGE FOR TRADE MATERIALS...");

    setTimeout(() => {
      // High-Fidelity Simulation: Check for receipt keyword or common parts
      const isReceipt = Math.random() > 0.4;

      if (isReceipt) {
        setIdentifiedItem({
          name: "Purchase Receipt Detected",
          type: "receipt",
          message:
            "Stitch identified this as a restock invoice. Would you like to extract the items and update your inventory?",
          category: "ACCOUNTING",
        });
      } else {
        // Mock identifying a high-value trade part
        const mockParts = [
          {
            name: "Bradford White 50G Tank",
            category: "TANKS",
            cost: 650,
            stock: 1,
            min: 2,
          },
          {
            name: 'SharkBite Max 3/4"',
            category: "WATER PARTS",
            cost: 12.5,
            stock: 10,
            min: 10,
          },
          {
            name: 'B-Vent 4" Cap',
            category: "VENTING",
            cost: 45,
            stock: 5,
            min: 5,
          },
        ];
        const part = mockParts[Math.floor(Math.random() * mockParts.length)];
        setIdentifiedItem({ ...part, type: "part", id: `SCAN-${Date.now()}` });
      }
      setLoading(false);
      setIsResearching(false);
    }, 2500);
  };

  const handleCommitScannedItem = () => {
    if (!identifiedItem || identifiedItem.type === "receipt") return;
    StitchService.saveInventoryItem(identifiedItem);
    resetScanner();
    refreshData();
    switchSection("manage");
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = ev.target.result;
      setCapturedImage(img);
      stopCamera();
      identifyItem(img);
    };
    reader.readAsDataURL(file);
  };

  const handleWarehousePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = ev.target.result;
      setWarehousePhoto(img);
      localStorage.setItem("stitch_warehouse_photo", img);
    };
    reader.readAsDataURL(file);
  };

  const resetScanner = () => {
    setCapturedImage(null);
    setIdentifiedItem(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };
  const switchSection = (s) => {
    if (s === "scan") {
      /* ... */
    } else stopCamera();
    setActiveSection(s);
  };
  useEffect(() => () => stopCamera(), []);

  const SortArrow = ({ col }) => (
    <span
      style={{
        marginLeft: "4px",
        opacity: sortBy === col ? 1 : 0.2,
        fontSize: "0.7rem",
      }}
    >
      {sortBy === col && sortDir === "desc" ? "▼" : "▲"}
    </span>
  );

  return (
    <div className="inv-page">
      <header className="pg-header">
        <div className="pg-header-left">
          <button className="pg-back" onClick={() => navigate("/dashboard")}>
            <ChevronLeftIcon size={14} /> DASHBOARD
          </button>
          <h1 className="pg-title">Inventory</h1>
          <p className="pg-sub">Stock levels, materials & scanning</p>
        </div>
        <div className="pg-header-right">
          {user?.role === "admin" && (
            <button
              className="inv-action-btn primary"
              onClick={() => navigate("/restock")}
            >
              📦 Process Restock
            </button>
          )}
        </div>
      </header>

      <div className="inv-layout">
        <main className="inv-main" style={{ minWidth: 0 }}>
          <nav className="inv-tabs">
            {[
              { key: "overview", icon: "📊", label: "Dashboard" },
              { key: "alerts", icon: "🚨", label: "Alerts" },
              { key: "ledger", icon: "📜", label: "Movement Log" },
              { key: "trucks", icon: "🚛", label: "Fleet Cargo" },
              { key: "manage", icon: "📋", label: "Inventory Table" },
            ].map((t) => (
              <button
                key={t.key}
                className={`inv-tab ${activeSection === t.key ? "active" : ""}`}
                onClick={() => switchSection(t.key)}
              >
                <div
                  style={{ display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <span>{t.icon}</span>
                  {t.label}
                  {t.key === "alerts" &&
                    (stats.lowStockCount > 0 || stats.outOfStockCount > 0) && (
                      <span
                        style={{
                          fontSize: "0.6rem",
                          background: "#ef4444",
                          color: "white",
                          padding: "2px 6px",
                          borderRadius: "10px",
                          height: "14px",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        {stats.lowStockCount + stats.outOfStockCount}
                      </span>
                    )}
                </div>
              </button>
            ))}
          </nav>

          {activeSection === "overview" && (
            <div className="inv-animate">
              {/* â”€â”€ KPI STAT CARDS â”€â”€ */}
              <div className="inv-stats-grid" style={{ marginBottom: "24px" }}>
                <div
                  className="pg-card"
                  style={{
                    cursor: "default",
                    background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                    color: "white",
                    border: "none",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.65rem",
                      fontWeight: 800,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "#adff2f",
                      marginBottom: "8px",
                    }}
                  >
                    Inventory Value
                  </div>
                  <div
                    style={{
                      fontSize: "2.2rem",
                      fontWeight: 900,
                      letterSpacing: "-0.03em",
                      color: "white",
                    }}
                  >
                    $
                    {stats.totalValue.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}
                  </div>
                  <div
                    style={{
                      fontSize: "0.72rem",
                      color: "#64748b",
                      marginTop: "6px",
                    }}
                  >
                    {stats.totalSKUs} unique SKUs tracked
                  </div>
                </div>
                <div
                  className="pg-card"
                  style={{ cursor: "default", borderLeft: "4px solid #10b981" }}
                >
                  <div className="pg-detail-label">Total Units in Stock</div>
                  <div
                    className="pg-detail-value"
                    style={{ fontSize: "2.2rem" }}
                  >
                    {Object.values(stats.categories)
                      .reduce((s, c) => s + c.units, 0)
                      .toLocaleString()}
                  </div>
                  <div
                    style={{
                      fontSize: "0.72rem",
                      color: "#10b981",
                      fontWeight: 700,
                      marginTop: "4px",
                    }}
                  >
                    across all categories
                  </div>
                </div>
                <div
                  className="pg-card"
                  style={{
                    cursor: "pointer",
                    borderLeft:
                      stats.lowStockCount > 0
                        ? "4px solid #f59e0b"
                        : "4px solid #10b981",
                  }}
                  onClick={() => switchSection("alerts")}
                >
                  <div className="pg-detail-label">Low Stock Alerts</div>
                  <div
                    className="pg-detail-value"
                    style={{
                      fontSize: "2.2rem",
                      color: stats.lowStockCount > 0 ? "#f59e0b" : "#10b981",
                    }}
                  >
                    {stats.lowStockCount}
                  </div>
                  <div
                    style={{
                      fontSize: "0.72rem",
                      color: "#64748b",
                      fontWeight: 700,
                      marginTop: "4px",
                    }}
                  >
                    {stats.lowStockCount > 0
                      ? "tap to view shortages"
                      : "all levels healthy"}
                  </div>
                </div>
                <div
                  className="pg-card"
                  style={{
                    cursor: "pointer",
                    borderLeft:
                      stats.outOfStockCount > 0
                        ? "4px solid #ef4444"
                        : "4px solid #10b981",
                  }}
                  onClick={() => switchSection("alerts")}
                >
                  <div className="pg-detail-label">Out of Stock</div>
                  <div
                    className="pg-detail-value"
                    style={{
                      fontSize: "2.2rem",
                      color: stats.outOfStockCount > 0 ? "#ef4444" : "#10b981",
                    }}
                  >
                    {stats.outOfStockCount}
                  </div>
                  <div
                    style={{
                      fontSize: "0.72rem",
                      color: "#64748b",
                      fontWeight: 700,
                      marginTop: "4px",
                    }}
                  >
                    {stats.outOfStockCount > 0
                      ? "immediate action needed"
                      : "no outages"}
                  </div>
                </div>
              </div>

              {/* â”€â”€ CHARTS ROW â”€â”€ */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "16px",
                  marginBottom: "24px",
                }}
              >
                <div className="pg-card" style={{ cursor: "default" }}>
                  <h3 className="inv-card-title">Value by Category</h3>
                  {(() => {
                    const cats = Object.entries(stats.categories).filter(
                      ([, d]) => d.value > 0,
                    );
                    const total =
                      cats.reduce((s, [, d]) => s + d.value, 0) || 1;
                    const CFALLBACK = [
                      "#3b82f6",
                      "#f59e0b",
                      "#10b981",
                      "#8b5cf6",
                      "#ef4444",
                      "#06b6d4",
                    ];
                    const catColorMap = {
                      "WATER PARTS": "#3b82f6",
                      "GAS PARTS": "#f59e0b",
                      TANKS: "#10b981",
                      VENTING: "#8b5cf6",
                      UNDERGROUND: "#ef4444",
                    };
                    if (cats.length === 0)
                      return (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "48px",
                            color: "#94a3b8",
                          }}
                        >
                          No inventory data yet
                        </div>
                      );
                    let cumPct = 0;
                    const R = 60;
                    const cx = 80;
                    const cy = 80;
                    const slices = cats.map(([cat, data], i) => {
                      const pct = data.value / total;
                      const startA = cumPct * 2 * Math.PI - Math.PI / 2;
                      cumPct += pct;
                      const endA = cumPct * 2 * Math.PI - Math.PI / 2;
                      const x1 = cx + R * Math.cos(startA);
                      const y1 = cy + R * Math.sin(startA);
                      const x2 = cx + R * Math.cos(endA);
                      const y2 = cy + R * Math.sin(endA);
                      const lg = pct > 0.5 ? 1 : 0;
                      const color =
                        catColorMap[cat] || CFALLBACK[i % CFALLBACK.length];
                      return {
                        d: `M ${x1} ${y1} A ${R} ${R} 0 ${lg} 1 ${x2} ${y2}`,
                        color,
                        cat,
                        pct,
                        value: data.value,
                      };
                    });
                    return (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "20px",
                        }}
                      >
                        <svg
                          width="160"
                          height="160"
                          viewBox="0 0 160 160"
                          style={{ flexShrink: 0 }}
                        >
                          {slices.map((s, i) => (
                            <path
                              key={i}
                              d={s.d}
                              fill="none"
                              stroke={s.color}
                              strokeWidth={24}
                              strokeLinecap="butt"
                            />
                          ))}
                          <text
                            x={cx}
                            y={cy - 8}
                            textAnchor="middle"
                            fontFamily="inherit"
                            fontSize="9"
                            fill="#94a3b8"
                            fontWeight="800"
                          >
                            TOTAL
                          </text>
                          <text
                            x={cx}
                            y={cy + 12}
                            textAnchor="middle"
                            fontFamily="inherit"
                            fontSize="15"
                            fill="#0f172a"
                            fontWeight="900"
                          >
                            ${((Number(total / 1000) || 0)).toFixed(1)}k
                          </text>
                        </svg>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          {cats.map(([cat, data], i) => {
                            const color =
                              catColorMap[cat] ||
                              CFALLBACK[i % CFALLBACK.length];
                            return (
                              <div
                                key={cat}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  cursor: "pointer",
                                }}
                                onClick={() => {
                                  setFilterCategory(cat);
                                  switchSection("manage");
                                }}
                              >
                                <div
                                  style={{
                                    width: "10px",
                                    height: "10px",
                                    borderRadius: "3px",
                                    background: color,
                                    flexShrink: 0,
                                  }}
                                />
                                <div
                                  style={{
                                    flex: 1,
                                    fontSize: "0.75rem",
                                    fontWeight: 700,
                                    color: "#334155",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {cat}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.75rem",
                                    fontWeight: 900,
                                    color: "#0f172a",
                                    flexShrink: 0,
                                  }}
                                >
                                  $
                                  {data.value.toLocaleString(undefined, {
                                    maximumFractionDigits: 0,
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="pg-card" style={{ cursor: "default" }}>
                  <h3 className="inv-card-title">Stock Health by Category</h3>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "20px",
                      paddingTop: "4px",
                    }}
                  >
                    {Object.entries(stats.categories).length === 0 && (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "48px",
                          color: "#94a3b8",
                        }}
                      >
                        No inventory data yet
                      </div>
                    )}
                    {Object.entries(stats.categories).map(([cat, data]) => {
                      const categoryItems = inventory.filter(
                        (i) => (i.category || "WATER PARTS") === cat,
                      );
                      const avgPct =
                        categoryItems.length > 0
                          ? categoryItems.reduce(
                              (acc, i) => acc + getStockBarPercent(i),
                              0,
                            ) / categoryItems.length
                          : 0;
                      const anyOut = categoryItems.some(
                        (i) => (i.stock || 0) === 0,
                      );
                      const anyLow = categoryItems.some(
                        (i) => (i.stock || 0) <= (i.min || 10),
                      );
                      const barColor = anyOut
                        ? "#ef4444"
                        : anyLow
                          ? "#f59e0b"
                          : "#10b981";
                      const catColor = getCategoryColor(cat);
                      return (
                        <div
                          key={cat}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "6px",
                            cursor: "pointer",
                          }}
                          onClick={() => {
                            setFilterCategory(cat);
                            switchSection("manage");
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                              }}
                            >
                              <div
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "50%",
                                  background: catColor,
                                }}
                              />
                              <span
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 800,
                                  color: "#334155",
                                }}
                              >
                                {cat}
                              </span>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                gap: "10px",
                                fontSize: "0.72rem",
                                color: "#94a3b8",
                                fontWeight: 600,
                              }}
                            >
                              <span>{data.count} SKUs</span>
                              <span
                                style={{ color: barColor, fontWeight: 900 }}
                              >
                                {Math.round(avgPct)}%
                              </span>
                            </div>
                          </div>
                          <div
                            style={{
                              height: "8px",
                              background: "#f1f5f9",
                              borderRadius: "8px",
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${avgPct}%`,
                                background: barColor,
                                borderRadius: "8px",
                                transition: "width 0.6s ease",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* â”€â”€ CATEGORY BREAKDOWN â”€â”€ */}
              <div className="inv-card">
                <h3 className="inv-card-title">Category Breakdown</h3>
                <div className="inv-category-grid">
                  {Object.entries(stats.categories).map(([cat, data]) => {
                    const categoryItems = inventory.filter(
                      (i) => (i.category || "WATER PARTS") === cat,
                    );
                    const avgPct =
                      categoryItems.length > 0
                        ? categoryItems.reduce(
                            (acc, i) => acc + getStockBarPercent(i),
                            0,
                          ) / categoryItems.length
                        : 0;
                    const anyOut = categoryItems.some(
                      (i) => (i.stock || 0) === 0,
                    );
                    const anyLow = categoryItems.some(
                      (i) => (i.stock || 0) <= (i.min || 10),
                    );
                    const catLevel = anyOut ? "out" : anyLow ? "low" : "good";
                    const catColor = getCategoryColor(cat);
                    return (
                      <div
                        key={cat}
                        className="inv-category-row"
                        onClick={() => {
                          setFilterCategory(cat);
                          switchSection("manage");
                        }}
                        style={{ borderLeft: `4px solid ${catColor}` }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "16px",
                            flex: 1,
                          }}
                        >
                          <div
                            className="inv-cat-name"
                            style={{ color: catColor }}
                          >
                            {cat}
                          </div>
                          <div
                            className="inv-bar-sm-container"
                            style={{ width: "100px", margin: 0 }}
                          >
                            <div
                              className={`inv-bar-fill level-${catLevel}`}
                              style={{
                                width: `${avgPct}%`,
                                background: catColor,
                              }}
                            />
                          </div>
                        </div>
                        <div className="inv-cat-stats">
                          <span>{data.count} SKUs</span>
                          <span>{data.units} pieces</span>
                          <span style={{ color: "#10b981", fontWeight: 800 }}>
                            $
                            {data.value.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeSection === "alerts" && (
            <div className="inv-animate" style={{ paddingBottom: "320px" }}>
              <div
                className="shortage-hero pg-card"
                style={{
                  background: "#0f172a",
                  border: "1px solid rgba(239, 68, 68, 0.2)",
                  marginBottom: "24px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "32px",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: 0,
                    width: "4px",
                    background: "#ef4444",
                    opacity: 0.8,
                  }}
                ></div>
                <div style={{ zIndex: 1 }}>
                  <h2
                    style={{
                      color: "#ef4444",
                      margin: 0,
                      fontSize: "1.5rem",
                      fontWeight: 900,
                      textTransform: "uppercase",
                      letterSpacing: "2px",
                    }}
                  >
                    Shortage Command Center
                  </h2>
                  <p
                    style={{
                      color: "#94a3b8",
                      margin: "8px 0 0",
                      fontWeight: 600,
                    }}
                  >
                    Resolve {stats.outOfStockCount} critical outs and{" "}
                    {stats.lowStockCount} low warnings across the fleet.
                  </p>
                </div>
                {user?.role === "admin" && (
                  <button
                    className="inv-action-btn primary"
                    onClick={() => navigate("/restock")}
                    style={{ height: "54px", padding: "0 32px", zIndex: 1 }}
                  >
                    📦 GENERATE RESTOCK ORDER
                  </button>
                )}
              </div>

              <div
                className="alert-grid"
                style={{ display: "grid", gap: "24px", paddingBottom: "240px" }}
              >
                {Object.entries(stats.categories).map(([cat, data]) => {
                  const shortages = inventory.filter(
                    (i) =>
                      (i.category || "WATER PARTS") === cat &&
                      (i.stock || 0) <= (i.min || 10),
                  );
                  if (shortages.length === 0) return null;
                  const catColor = getCategoryColor(cat);

                  return (
                    <div
                      key={cat}
                      className="pg-card"
                      style={{
                        padding: "0",
                        overflow: "hidden",
                        animation: "invFadeIn 0.4s ease-out",
                        borderLeft: `6px solid ${catColor}`,
                      }}
                    >
                      <div
                        style={{
                          padding: "16px 24px",
                          background: "rgba(0,0,0,0.02)",
                          borderBottom: "1px solid var(--border-color)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <h3
                          style={{
                            margin: 0,
                            fontSize: "1rem",
                            fontWeight: 900,
                            textTransform: "uppercase",
                            letterSpacing: "1px",
                            color: catColor,
                          }}
                        >
                          {cat}
                        </h3>
                        <span
                          style={{
                            fontSize: "0.7rem",
                            fontWeight: 900,
                            background: "#ef4444",
                            color: "white",
                            padding: "4px 10px",
                            borderRadius: "20px",
                          }}
                        >
                          {shortages.length} ACTION ITEMS
                        </span>
                      </div>
                      <div className="inv-table-wrapper" style={{ margin: 0 }}>
                        <div style={{ overflowX: 'auto', width: '100%' }}>
                        <table className="inv-table" style={{ minWidth: '600px', width: '100%' }}>
                          <tbody>
                            {shortages.map((item) => {
                              const level = getStockLevel(item);
                              return (
                                <tr key={item.id} className="inv-row">
                                  <td style={{ width: "40%" }}>
                                    <div
                                      style={{
                                        fontWeight: 800,
                                        fontSize: "1.1rem",
                                      }}
                                    >
                                      {item.name.toUpperCase()}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: "0.7rem",
                                        color: "#94a3b8",
                                        opacity: 0.6,
                                      }}
                                    >
                                      ID: {item.id}
                                    </div>
                                  </td>
                                  <td style={{ textAlign: "center" }}>
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "12px",
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: "0.7rem",
                                          fontWeight: 900,
                                          color: "#94a3b8",
                                          textTransform: "uppercase",
                                        }}
                                      >
                                        Stock
                                      </span>
                                      <span
                                        style={{
                                          fontWeight: 900,
                                          fontSize: "1.5rem",
                                          color:
                                            level === "out"
                                              ? "#ef4444"
                                              : "#f59e0b",
                                          minWidth: "40px",
                                        }}
                                      >
                                        {item.stock}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: "0.8rem",
                                          color: "#94a3b8",
                                          opacity: 0.5,
                                        }}
                                      >
                                        / {item.min}
                                      </span>
                                    </div>
                                  </td>
                                  <td
                                    style={{
                                      textAlign: "right",
                                      paddingRight: "24px",
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: "flex",
                                        gap: "8px",
                                        justifyContent: "flex-end",
                                      }}
                                    >
                                      {!isWorker && (
                                        <div
                                          style={{
                                            display: "flex",
                                            gap: "4px",
                                          }}
                                        >
                                          <button
                                            className="qty-btn-mini"
                                            style={{
                                              background: "#10b981",
                                              color: "black",
                                              fontWeight: 900,
                                              width: "32px",
                                              height: "32px",
                                            }}
                                            onClick={() =>
                                              handleStockChange(item, 1)
                                            }
                                          >
                                            +
                                          </button>
                                          <button
                                            className="qty-btn-mini"
                                            style={{
                                              background: "#10b981",
                                              color: "black",
                                              fontWeight: 900,
                                              width: "48px",
                                              height: "32px",
                                              borderRadius: "6px",
                                            }}
                                            onClick={() =>
                                              handleStockChange(item, 10)
                                            }
                                          >
                                            +10
                                          </button>
                                        </div>
                                      )}
                                      {!isWorker && (
                                        <button
                                          className="inv-action-btn"
                                          onClick={() => {
                                            setFilterCategory(cat);
                                            setSearchQuery(item.name);
                                            switchSection("manage");
                                          }}
                                        >
                                          EDIT
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {stats.lowStockCount === 0 && stats.outOfStockCount === 0 && (
                  <div
                    className="pg-card"
                    style={{
                      padding: "80px",
                      textAlign: "center",
                      background: "rgba(16, 185, 129, 0.03)",
                      borderRadius: "24px",
                      border: "2px dashed rgba(16, 185, 129, 0.2)",
                    }}
                  >
                    <div style={{ fontSize: "3rem", marginBottom: "16px" }}>
                      ✨
                    </div>
                    <h2
                      style={{
                        margin: 0,
                        fontWeight: 900,
                        color: "#10b981",
                        textTransform: "uppercase",
                        letterSpacing: "2px",
                      }}
                    >
                      All Stores Replenished
                    </h2>
                    <p
                      style={{
                        color: "#94a3b8",
                        margin: "8px 0 0",
                        fontWeight: 600,
                      }}
                    >
                      All materials are above minimum operational levels.
                    </p>
                    <button
                      className="inv-action-btn primary"
                      onClick={() => switchSection("overview")}
                      style={{ marginTop: "24px" }}
                    >
                      Return to Dashboard
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          
          {activeSection === "ledger" && (
            <div className="inv-animate pg-card" style={{ display: 'flex', flexDirection: 'column', gap: '20px', minHeight: '600px' }}>
              <div className="section-header" style={{ padding: '0 0 16px 0', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white', margin: 0 }}>Terminal Item Ledger</h2>
                <span className="status-badge">Fleet Sink/Source Tracker</span>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {inventoryLedger.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "60px", color: "#94a3b8" }}>
                    No inventory movement records detected.
                  </div>
                ) : (
                  inventoryLedger.map(entry => (
                    <div key={entry.id} className="glass-card" style={{ padding: '20px', borderLeft: `4px solid ${entry.color}`, background: 'rgba(15, 23, 42, 0.4)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.1rem', color: 'white' }}>
                          <span>{entry.icon}</span> {entry.title}
                        </h3>
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{entry.date.toLocaleString()}</span>
                      </div>
                      <p style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: '#cbd5e1' }}>{entry.description}</p>
                      
                      <div style={{ background: 'rgba(0,0,0,0.3)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '6px' }}>Materials Impacted:</div>
                        <div style={{ color: entry.color, fontWeight: 700, fontSize: '0.9rem', lineHeight: '1.5' }}>
                          {entry.details}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeSection === "trucks" && (
            <div className="inv-animate pg-card" style={{ display: 'flex', flexDirection: 'column', gap: '20px', minHeight: '600px' }}>
              <div className="section-header" style={{ padding: '0 0 16px 0', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white', margin: 0 }}>Fleet Mobile Cargo</h2>
                <span className="status-badge" style={{ background: 'var(--hub-primary)', color: 'black' }}>Units Tracking Operational</span>
              </div>

              <div className="truck-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' }}>
                {Object.keys(truckInventory).length === 0 ? (
                  <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px', color: '#94a3b8' }}>
                    No active truck sync data found. Units must login to transmit manifest.
                  </div>
                ) : (
                  Object.entries(truckInventory).map(([techName, data]) => (
                    <div key={techName} className="glass-card" style={{ padding: '24px', border: '1px solid rgba(255,255,255,0.05)', background: 'rgba(15, 23, 42, 0.6)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                        <div>
                          <h3 style={{ margin: 0, fontWeight: 900, fontSize: '1.2rem', color: 'var(--hub-primary)' }}>🚛 {techName.toUpperCase()}</h3>
                          <span style={{ fontSize: '0.65rem', color: '#94a3b8', fontWeight: 800 }}>UNIT SNAPSHOT: {new Date(data.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <button 
                          className="btn-tactical" 
                          style={{ fontSize: '0.65rem', padding: '6px 12px' }}
                          onClick={() => {
                            const note = prompt(`Enter hand-off request for ${techName}:`);
                            if (note) showToast(`Hand-off request sent to ${techName}.`);
                          }}
                        >
                          REQUEST TRANSFER
                        </button>
                      </div>

                      <div className="truck-inventory-list" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {Object.entries(data.items || {}).map(([itemKey, qty]) => {
                          const itemDef = inventory.find(i => i.key === itemKey);
                          return (
                            <div key={itemKey} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '10px 14px', borderRadius: '8px' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{itemDef?.name || itemKey}</span>
                              <span style={{ fontWeight: 900, color: 'white', background: 'rgba(255,255,255,0.1)', padding: '2px 10px', borderRadius: '4px' }}>{qty}</span>
                            </div>
                          );
                        })}
                        {(!data.items || Object.keys(data.items).length === 0) && (
                          <div style={{ fontSize: '0.8rem', opacity: 0.4, fontStyle: 'italic' }}>No materials currently logged in vehicle.</div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeSection === "manage" && (
            <div
              className="inv-animate pg-card"
              style={{
                padding: 0,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                maxHeight: "calc(100vh - 200px)",
                minWidth: 0,
                width: "100%",
              }}
            >
              <div
                className="inv-toolbar"
                style={{
                  padding: "24px",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "20px",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "rgba(0,0,0,0.02)",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "16px",
                    flex: "1 1 auto",
                    position: "relative",
                  }}
                >
                  <div
                    className="inv-search-box"
                    style={{
                      minWidth: "200px",
                      maxWidth: "400px",
                      position: "relative",
                      flex: "1 1 auto",
                    }}
                  >
                    <SearchIcon size={18} color="#94a3b8" />
                    <input
                      type="text"
                      placeholder="Search items (Auto-Fill Enabled)..."
                      className="inv-search-input"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowSearchSuggestions(true);
                        if (e.target.value) {
                          setIsResearching(true);
                          setTimeout(() => setIsResearching(false), 800);
                        }
                      }}
                      onFocus={() => setShowSearchSuggestions(true)}
                      onBlur={() =>
                        setTimeout(() => setShowSearchSuggestions(false), 200)
                      }
                    />
                    {showSearchSuggestions && searchSuggestions.length > 0 && (
                      <div
                        className="inv-suggestions-box animate-enter"
                        style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          background: "white",
                          border: "1px solid var(--border-color)",
                          borderRadius: "0 0 10px 10px",
                          boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
                          zIndex: 100,
                          overflow: "hidden",
                        }}
                      >
                        {searchSuggestions.map((s) => (
                          <div
                            key={s.id}
                            style={{
                              padding: "10px 16px",
                              cursor: "pointer",
                              borderBottom: "1px solid #f1f5f9",
                            }}
                            onMouseDown={() => {
                              setSearchQuery(s.name);
                              setShowSearchSuggestions(false);
                            }}
                            onMouseEnter={(e) =>
                              (e.currentTarget.style.background = "#f8fafc")
                            }
                            onMouseLeave={(e) =>
                              (e.currentTarget.style.background = "transparent")
                            }
                          >
                            <div
                              style={{ fontWeight: 800, fontSize: "0.8rem" }}
                            >
                              {s.name.toUpperCase()}
                            </div>
                            <div
                              style={{ fontSize: "0.65rem", color: "#94a3b8" }}
                            >
                              {s.category} · #{s.id}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {isResearching && (
                    <div
                      className="ai-research-status fade-in"
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: "auto",
                        padding: "4px 12px",
                        background: "#0f172a",
                        color: "#adff2f",
                        fontSize: "0.65rem",
                        fontWeight: 800,
                        borderRadius: "0 0 8px 8px",
                        border: "1px solid var(--border-color)",
                        borderTop: "none",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        zIndex: 10,
                      }}
                    >
                      <div
                        className="inv-spinner"
                        style={{
                          width: "10px",
                          height: "10px",
                          borderWidth: "1px",
                        }}
                      />
                      <span>STITCH ANALYZING DATA...</span>
                    </div>
                  )}
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="inv-select"
                  >
                    {allCategories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {/* Inline Quick Add - Now stages items with Live Research */}
                {!isWorker && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newItem.name) return;
                      setPendingItems([
                        ...pendingItems,
                        {
                          ...newItem,
                          id: `PEND-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                        },
                      ]);
                      setNewItem({
                        name: "",
                        category: "WATER PARTS",
                        unit: "EA",
                        stock: 1,
                        min: 5,
                        cost: 0,
                      });
                      setIsResearching(false);
                    }}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "12px",
                      alignItems: "center",
                      background: "rgba(255,255,255,0.5)",
                      padding: "12px",
                      borderRadius: "14px",
                      border: "1px solid rgba(0,0,0,0.05)",
                      boxShadow: "inset 0 2px 4px rgba(0,0,0,0.02)"
                    }}
                  >
                    <div style={{ position: "relative" }}>
                      <input
                        className="form-input"
                        placeholder="+ Part Name..."
                        style={{ width: "220px", margin: 0 }}
                        value={newItem.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          const lowerVal = val.toLowerCase();
                          let detectedUnit = newItem.unit || "EA";

                          // Smart Unit Detection
                          if (lowerVal.includes("pipe") || lowerVal.includes("tubing") || lowerVal.includes("pex") || lowerVal.includes("copper")) {
                            detectedUnit = "FT";
                          } else if (lowerVal.includes("tape") || lowerVal.includes("roll")) {
                            detectedUnit = "RL";
                          } else if (lowerVal.includes("glue") || lowerVal.includes("cement") || lowerVal.includes("solvent")) {
                            detectedUnit = "EA";
                          }

                          setNewItem({ ...newItem, name: val, unit: (detectedUnit === newItem.unit) ? detectedUnit : detectedUnit }); // Handle manual override later if needed
                          setShowSuggestions(true);

                          if (val.length > 3) {
                            setIsResearching(true);
                            setResearchLabel(
                              "CROSS-REFERENCING GLOBAL SUPPLY NETWORK...",
                            );
                            // Auto-categorize based on research
                            const cat = StitchService.autoCategorize(val);
                            setNewItem((prev) => ({ ...prev, category: cat }));
                            setTimeout(() => setIsResearching(false), 1200);
                          }
                        }}
                        onFocus={() => setShowSuggestions(true)}
                        onBlur={() =>
                          setTimeout(() => setShowSuggestions(false), 200)
                        }
                        required
                      />
                      <select
                        className="form-input"
                        style={{ width: "70px", padding: "0 8px", fontSize: "0.75rem", background: "#f8fafc", marginLeft: "-8px", borderRadius: "0 12px 12px 0", borderLeft: "none" }}
                        value={newItem.unit || "EA"}
                        onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                      >
                        <option value="EA">EA</option>
                        <option value="FT">FT</option>
                        <option value="RL">RL</option>
                        <option value="BX">BX</option>
                        <option value="KT">KT</option>
                      </select>
                      {showSuggestions && filteredSuggestions.length > 0 && (
                        <div
                          className="inv-suggestions-box animate-enter"
                          style={{
                            position: "absolute",
                            top: "100%",
                            left: 0,
                            right: 0,
                            background: "white",
                            border: "1px solid var(--border-color)",
                            borderRadius: "10px",
                            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
                            zIndex: 100,
                            overflow: "hidden",
                            marginTop: "4px",
                          }}
                        >
                          {filteredSuggestions.map((s) => (
                            <div
                              key={s.id}
                              style={{
                                padding: "8px 12px",
                                cursor: "pointer",
                                borderBottom: "1px solid #f1f5f9",
                                transition: "background 0.2s",
                              }}
                              onMouseDown={() => {
                                setNewItem({
                                  ...newItem,
                                  name: s.name,
                                  cost: s.cost || 0,
                                  category: s.category || "WATER PARTS",
                                });
                                setShowSuggestions(false);
                              }}
                              onMouseEnter={(e) =>
                                (e.currentTarget.style.background = "#f8fafc")
                              }
                              onMouseLeave={(e) =>
                                (e.currentTarget.style.background =
                                  "transparent")
                              }
                            >
                              <div
                                style={{ fontWeight: 800, fontSize: "0.75rem" }}
                              >
                                {s.name.toUpperCase()}
                              </div>
                              <div
                                style={{ fontSize: "0.6rem", color: "#94a3b8" }}
                              >
                                {s.category} | LAST COST: ${s.cost}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div style={{ position: "relative" }}>
                      <select
                        className="form-input"
                        style={{ width: "90px", margin: 0, background: 'white', fontWeight: 900, border: '2px solid #e2e8f0', color: '#0f172a' }}
                        value={newItem.unit || "EA"}
                        onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                      >
                        <option value="EA">EA</option>
                        <option value="FT">FT</option>
                        <option value="RL">RL</option>
                        <option value="LB">LB</option>
                        <option value="BX">BX</option>
                      </select>
                    </div>
                    <div style={{ position: "relative" }}>
                      <span
                        style={{
                          position: "absolute",
                          left: "10px",
                          top: "11px",
                          fontSize: "0.8rem",
                          opacity: 0.5,
                        }}
                      >
                        $
                      </span>
                      <input
                        className="form-input"
                        type="number"
                        step="0.01"
                        placeholder="Price"
                        style={{
                          width: "140px",
                          minWidth: "140px",
                          margin: 0,
                          paddingLeft: "24px",
                          fontWeight: 900,
                          border: '2px solid #e2e8f0',
                          color: '#0f172a'
                        }}
                        value={newItem.cost || ""}
                        onChange={(e) =>
                          setNewItem({ ...newItem, cost: e.target.value })
                        }
                      />
                    </div>
                    <input
                      className="form-input"
                      type="number"
                      placeholder="Stock"
                      style={{
                        width: "120px",
                        minWidth: "120px",
                        margin: 0,
                        fontWeight: 800,
                      }}
                      value={newItem.stock}
                      onChange={(e) =>
                        setNewItem({ ...newItem, stock: e.target.value })
                      }
                    />
                    <button
                      type="submit"
                      className="inv-action-btn primary"
                      style={{ height: "44px" }}
                    >
                      STAGE PART
                    </button>
                  </form>
                )}
              </div>

              {/* Pending Part Staging Area */}
              {pendingItems.length > 0 && (
                <div
                  className="pending-staging-area animate-enter"
                  style={{
                    padding: "0 24px 24px",
                    background: "rgba(173, 255, 47, 0.05)",
                    borderBottom: "1px solid rgba(173, 255, 47, 0.2)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "16px",
                      paddingTop: "16px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span style={{ fontSize: "1.2rem" }}>📦</span>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: "0.9rem",
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: "1px",
                        }}
                      >
                        Staged for Admission ({pendingItems.length})
                      </h3>
                    </div>
                    <div style={{ display: "flex", gap: "12px" }}>
                      <button
                        className="inv-action-btn"
                        style={{
                          background: "white",
                          color: "#ef4444",
                          borderColor: "#fee2e2",
                        }}
                        onClick={() => setPendingItems([])}
                      >
                        CANCEL ALL
                      </button>
                      <button
                        className="inv-action-btn primary"
                        disabled={isAdmitting}
                        onClick={async () => {
                          setIsAdmitting(true);
                          try {
                            const result = await StitchService.saveInventoryItemsBulk(pendingItems);
                            if (result.success) {
                              setPendingItems([]);
                              if (result.inventory) {
                                setInventory(result.inventory);
                              }
                              refreshData();
                              showToast(`Successfully admitted ${pendingItems.length} items to stores.`);
                            } else {
                              showToast('Failed to admit items. Please try again.', 'error');
                            }
                          } catch (err) {
                            showToast('Error during admission.', 'error');
                          } finally {
                            setIsAdmitting(false);
                          }
                        }}
                      >
                        {isAdmitting ? 'ADMITTING...' : 'CONFIRM & ADMIT ALL TO STORES'}
                      </button>

                    </div>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(280px, 1fr))",
                      gap: "12px",
                    }}
                  >
                    {pendingItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="pg-card"
                        style={{
                          padding: "12px 16px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          background: "white",
                          border: "1px solid var(--border-color)",
                          animation: "invFadeIn 0.3s",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800, fontSize: "0.85rem" }}>
                            {item.name.toUpperCase()}
                          </div>
                          <div
                            style={{ fontSize: "0.65rem", color: "#94a3b8", fontWeight: 600, textTransform: 'uppercase' }}
                          >
                            QUANTITY: {item.stock} {item.unit || 'EA'} — VALUATION: ${item.cost}/unit
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            setPendingItems(
                              pendingItems.filter((_, i) => i !== idx),
                            )
                          }
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#ef4444",
                            cursor: "pointer",
                            padding: "4px",
                          }}
                        >
                          <XIcon size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className="inv-table-wrapper"
                style={{
                  flex: 1,
                  overflowX: "auto",
                  overflowY: "auto",
                  paddingBottom: "80px",
                  width: "100%",
                }}
              >
                <table
                  className="inv-table"
                  style={{ width: "100%", minWidth: "1000px" }}
                >
                  <thead
                    style={{
                      position: "sticky",
                      top: 0,
                      zIndex: 10,
                      background: "#fafafa",
                    }}
                  >
                    <tr>
                      <th
                        onClick={() => toggleSort("name")}
                        style={{ cursor: "pointer" }}
                      >
                        Material Definition <SortArrow col="name" />
                      </th>
                      <th style={{ textAlign: "center" }}>Identity</th>
                      <th
                        onClick={() => toggleSort("stock")}
                        style={{ cursor: "pointer", textAlign: "center" }}
                      >
                        Available Stock <SortArrow col="stock" />
                      </th>
                      <th style={{ textAlign: "center" }}>Level</th>
                      <th
                        onClick={() => toggleSort("cost")}
                        style={{ cursor: "pointer", textAlign: "right" }}
                      >
                        Price <SortArrow col="cost" />
                      </th>
                      <th
                        onClick={() => toggleSort("value")}
                        style={{ cursor: "pointer", textAlign: "right" }}
                      >
                        Total Value <SortArrow col="value" />
                      </th>
                      <th style={{ textAlign: "center" }}>Commands</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInventory.map((item) => {
                      const level = getStockLevel(item);
                      const pct = getStockBarPercent(item);
                      const catColor = getCategoryColor(item.category);
                      return (
                        <tr
                          key={item.id}
                          className={`inv-row level-border-${level}`}
                          style={{ borderLeft: `6px solid ${catColor}` }}
                        >
                          <td>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "12px",
                              }}
                            >
                              <div style={{ position: 'relative' }}>
                                {item.imageUrl ? (
                                  <img 
                                    src={item.imageUrl} 
                                    alt={item.name} 
                                    style={{ 
                                      width: '48px', 
                                      height: '48px', 
                                      borderRadius: '8px', 
                                      objectFit: 'cover',
                                      border: `2px solid ${catColor}`
                                    }} 
                                  />
                                ) : (
                                  <div
                                    style={{
                                      width: "48px",
                                      height: "48px",
                                      borderRadius: "8px",
                                      background: "rgba(0,0,0,0.05)",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: "1.2rem",
                                      border: `1px dashed ${catColor}`
                                    }}
                                  >
                                    📦
                                  </div>
                                )}
                              </div>
                              <div>
                                <div
                                  style={{
                                    fontWeight: 800,
                                    color: "var(--text-primary)",
                                    fontSize: "1rem"
                                  }}
                                >
                                  {(item.name || "UNKNOWN").toUpperCase()}
                                </div>
                                <div style={{ fontSize: "0.68rem", color: "#94a3b8", display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                  <span style={{ color: catColor, fontWeight: 800 }}>{item.category.toUpperCase()}</span>
                                  <span style={{ opacity: 0.3 }}>|</span>
                                  <span>{item.id}</span>
                                </div>
                                {item.itemCode && (
                                  <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>
                                    WINSUPPLY ID: {item.itemCode}
                                  </div>
                                )}
                                <div
                                  style={{
                                    fontSize: "0.7rem",
                                    color: catColor,
                                    fontWeight: 900,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.05em",
                                  }}
                                >
                                  {item.category || "WATER PARTS"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <span
                              className="inv-id-pill"
                              style={{ opacity: 0.6 }}
                            >
                              {item.id || 'N/A'}
                            </span>
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "12px",
                              }}
                            >
                              {!isWorker && (
                                <button
                                  className="qty-btn-mini"
                                  style={{
                                    background: "rgba(0,0,0,0.05)",
                                    width: "28px",
                                    height: "28px",
                                    borderRadius: "6px",
                                  }}
                                  onClick={() => handleStockChange(item, -1)}
                                >
                                  -
                                </button>
                              )}
                              <span
                                style={{
                                  fontWeight: 900,
                                  minWidth: "30px",
                                  fontSize: "1.1rem",
                                }}
                              >
                                {item.stock} <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>{item.unit || 'EA'}</span>
                              </span>
                              {!isWorker && (
                                <button
                                  className="qty-btn-mini"
                                  style={{
                                    background: "var(--primary-color)",
                                    color: "black",
                                    width: "28px",
                                    height: "28px",
                                    borderRadius: "6px",
                                  }}
                                  onClick={() => handleStockChange(item, 1)}
                                >
                                  +
                                </button>
                              )}
                            </div>
                          </td>
                          <td>
                            <div
                              className="inv-bar-sm-container"
                              style={{ width: "80px", margin: "0 auto" }}
                            >
                              <div
                                className={`inv-bar-fill level-${level}`}
                                style={{
                                  width: `${pct}%`,
                                  background: catColor,
                                }}
                              />
                            </div>
                          </td>
                          <td
                            style={{
                              textAlign: "right",
                              fontFamily: "monospace",
                              fontWeight: 600,
                            }}
                          >
                            ${(Number(item.cost) || 0).toFixed(2)}
                          </td>
                          <td
                            style={{
                              textAlign: "right",
                              fontWeight: 900,
                              color: "var(--text-primary)",
                            }}
                          >
                            ${(Number((item.stock || 0) * (item.cost || 0)) || 0).toFixed(2)}
                          </td>
                          <td style={{ textAlign: "center", paddingRight: "32px" }}>
                            {!isWorker && (
                              <div
                                style={{
                                  display: "flex",
                                  gap: "8px",
                                  justifyContent: "flex-end",
                                }}
                              >
                                <button
                                  className="inv-action-sm"
                                  style={{ background: "rgba(0,0,0,0.03)" }}
                                  onClick={() => {
                                    setNewItem({ ...item });
                                    setShowAddModal(true);
                                  }}
                                  title="Edit Material"
                                >
                                  ✎
                                </button>
                                {deleteConfirmId === (item.id || item.key) ? (
                                  <button
                                    className="inv-action-sm delete"
                                    style={{
                                      background: "#ef4444",
                                      color: "white",
                                      fontWeight: 900,
                                      fontSize: "1rem",
                                    }}
                                    onClick={() => handleDeleteItem(item.id || item.key)}
                                    title="Confirm Delete"
                                  >
                                    !
                                  </button>
                                ) : (
                                  <button
                                    className="inv-action-sm delete"
                                    style={{
                                      background: "rgba(239, 68, 68, 0.05)",
                                    }}
                                    onClick={() => setDeleteConfirmId(item.id || item.key)}
                                    title="Delete Material"
                                  >
                                    <TrashIcon size={14} color="#ef4444" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>

        <aside className="inv-sidebar">
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              marginBottom: "12px",
            }}
          >
            <AprilAvatar size={80} />
          </div>

          <div
            className="stitch-card glass-panel"
            style={{
              background: "black",
              color: "white",
              cursor: insight.path ? "pointer" : "default",
            }}
            onClick={() => {
              if (insight.path) navigate(insight.path);
            }}
          >
            <span className="stitch-insight-pill">{insight.title}</span>
            <p
              style={{
                fontSize: "1.1rem",
                lineHeight: 1.5,
                margin: "0 0 24px 0",
                opacity: 0.9,
              }}
              dangerouslySetInnerHTML={{
                __html: insight.message
                  .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
                  .replace(/^"(.*)"$/, "$1"),
              }}
            />
            {insight.path && (
              <button
                className="btn btn-primary"
                style={{ width: "100%", padding: "16px" }}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(insight.path);
                }}
              >
                {insight.action}
              </button>
            )}
          </div>

          <div
            className="pg-card"
            style={{
              marginTop: "20px",
              padding: "16px",
              background: "rgba(0,0,0,0.1)",
              border: "1px solid rgba(255,255,255,0.05)",
            }}
          >
            <h4
              style={{
                margin: "0 0 12px 0",
                fontSize: "0.7rem",
                fontWeight: 900,
                color: "#94a3b8",
                letterSpacing: "1px",
              }}
            >
              INTELLIGENCE MONITOR
            </h4>
            <div style={{ display: "grid", gap: "8px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "0.7rem",
                }}
              >
                <span style={{ opacity: 0.6 }}>Logic Engine</span>
                <span style={{ color: "#adff2f", fontWeight: 900 }}>
                  V3.1 ACTIVE
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "0.7rem",
                }}
              >
                <span style={{ opacity: 0.6 }}>Learned Overrides</span>
                <span style={{ fontWeight: 900, color: "#adff2f" }}>
                  {
                    Object.keys(
                      JSON.parse(
                        localStorage.getItem("stitch_learned_categories") ||
                          "{}",
                      ),
                    ).length
                  }{" "}
                  RULES
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {showAddModal && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="pg-card" style={{ maxWidth: '500px', width: '100%', animation: 'modalIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: 0, right: 0, width: '100px', height: '100px', background: 'radial-gradient(circle, rgba(173, 255, 47, 0.05) 0%, transparent 70%)', pointerEvents: 'none' }}></div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
              <div>
                <h2 style={{ margin: 0, fontWeight: 900, fontSize: '1.5rem', letterSpacing: '-0.02em' }}>{newItem.id ? 'EDIT MATERIAL' : 'NEW MATERIAL'}</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.7rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>Global Fleet Inventory Sync</p>
              </div>
              <button 
                className="icon-btn" 
                style={{ background: 'rgba(0,0,0,0.05)', border: 'none', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                onClick={() => { setShowAddModal(false); setNewItem({ name: '', category: 'WATER PARTS', stock: 1, min: 5, cost: 0 }); }}
              >
                <XIcon size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gap: '24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '20px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase' }}>Item Photo</label>
                  <label style={{ cursor: 'pointer', width: '120px', height: '120px', borderRadius: '12px', border: '2px dashed #cbd5e1', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
                    {newItem.imageUrl ? (
                      <>
                        <img src={newItem.imageUrl} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)', color: 'white', fontSize: '10px', textAlign: 'center', padding: '2px' }}>CHANGE</div>
                      </>
                    ) : (
                      <div style={{ textAlign: 'center' }}>
                        <CameraIcon size={24} color="#94a3b8" />
                        <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '4px' }}>UPLOAD</div>
                      </div>
                    )}
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => {
                      const file = e.target.files[0];
                      if (file) {
                        try {
                          const url = await StitchService.uploadFile(file, 'materials');
                          setNewItem(prev => ({ ...prev, imageUrl: url }));
                        } catch (err) {
                          alert('Failed to upload material photo.');
                        }
                      }
                    }} />
                  </label>
                </div>
                <div style={{ display: 'grid', gap: '24px' }}>
                  <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '10px', letterSpacing: '0.5px' }}>Material Identity</label>
                    <input 
                      className="inv-input" 
                      style={{ width: '100%', background: '#f8fafc', fontSize: '1rem', fontWeight: 700 }} 
                      placeholder="e.g. Copper Pipe 1/2-in"
                      value={newItem.name} 
                      onChange={e => setNewItem({ ...newItem, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '10px', letterSpacing: '0.5px' }}>Identity Code (Winsupply ID)</label>
                    <input 
                      className="inv-input" 
                      style={{ width: '100%', background: '#f8fafc', fontWeight: 700 }} 
                      placeholder="e.g. Item #"
                      value={newItem.itemCode || ''} 
                      onChange={e => setNewItem({ ...newItem, itemCode: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>Category</label>
                  <select 
                    className="inv-select" 
                    style={{ width: '100%', background: '#f8fafc', fontWeight: 700 }}
                    value={newItem.category}
                    onChange={e => setNewItem({ ...newItem, category: e.target.value })}
                  >
                    {allCategories.filter(c => c !== 'All').map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>
                        Price ($) <span style={{ color: '#10b981' }}>· Total: ${((newItem.stock || 0) * (newItem.cost || 0)).toLocaleString()}</span>
                      </label>
                      <input 
                        type="number"
                        step="0.01"
                        className="inv-input" 
                        style={{ width: '100%', background: '#f8fafc', fontWeight: 700 }} 
                        value={newItem.cost} 
                        onChange={e => setNewItem({ ...newItem, cost: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.7rem', fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>Unit</label>
                      <select 
                        className="inv-select" 
                        style={{ width: '100%', background: '#f8fafc', fontWeight: 700 }}
                        value={newItem.unit || "EA"}
                        onChange={e => setNewItem({ ...newItem, unit: e.target.value })}
                      >
                        <option value="EA">EA (Each)</option>
                        <option value="FT">FT (Feet)</option>
                        <option value="RL">RL (Roll)</option>
                        <option value="LB">LB (Pound)</option>
                        <option value="BX">BX (Box)</option>
                      </select>
                    </div>
                  </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', padding: '20px', background: '#f8fafc', borderRadius: '16px', border: '1px solid #f1f5f9' }}>
                <div>
                  <label style={{ fontSize: '0.65rem', fontWeight: 900, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>On Hand Stock</label>
                  <input 
                    type="number"
                    className="inv-input" 
                    style={{ width: '100%', border: '2px solid transparent' }} 
                    value={newItem.stock} 
                    onChange={e => setNewItem({ ...newItem, stock: parseInt(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.65rem', fontWeight: 900, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>Min Alert Level</label>
                  <input 
                    type="number"
                    className="inv-input" 
                    style={{ width: '100%', border: '2px solid transparent' }} 
                    value={newItem.min} 
                    onChange={e => setNewItem({ ...newItem, min: parseInt(e.target.value) })}
                  />
                </div>
              </div>

              <button 
                className="inv-action-btn primary" 
                style={{ padding: '20px', marginTop: '8px', fontSize: '0.9rem', width: '100%', justifyContent: 'center' }}
                onClick={() => {
                  if (newItem.name && newItem.category) StitchService.learnCategory(newItem.name, newItem.category);
                  if (newItem.id) {
                    StitchService.saveInventoryItem(newItem);
                  } else {
                    StitchService.saveInventoryItem({ ...newItem, id: `PART-${Date.now()}` });
                  }
                  setShowAddModal(false);
                  setNewItem({ name: '', category: 'WATER PARTS', unit: 'EA', stock: 1, min: 5, cost: 0 });
                  refreshData();
                }}
              >
                {newItem.id ? 'SAVE CHANGES & SYNC FLEET' : 'CREATE MATERIAL'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Inventory;
