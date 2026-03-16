import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { StitchService } from '../services/stitch';
import { AprilAvatar } from '../components/AprilAvatar';
import { ChevronLeftIcon, TrashIcon, ExclamationIcon, ZoomInIcon, RefreshCwIcon, CameraIcon, XIcon } from '../components/Icons';
import './Restock.css';

function Restock() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [activeTab, setActiveTab] = useState('restock'); // 'restock' | 'history'
  const [inventory, setInventory] = useState([]);
  const [restockHistory, setRestockHistory] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    supplier: '',
    invoiceDate: new Date().toISOString().split('T')[0],
    invoiceNumber: '',
    notes: '',
    items: [{ id: 1, name: '', itemCode: '', quantity: 1, cost: 0, unit: '', imageUrl: null }]
  });
  const [removeItemConfirmId, setRemoveItemConfirmId] = useState(null);

  const [quickAddSearch, setQuickAddSearch] = useState('');
  const [historyDateFilter, setHistoryDateFilter] = useState('All');
  const [historySupplierFilter, setHistorySupplierFilter] = useState('All');
  const [deleteHistoryConfirmId, setDeleteHistoryConfirmId] = useState(null);
  const [activeLightbox, setActiveLightbox] = useState(null);
  const [expandedLogs, setExpandedLogs] = useState({});
  const historyFileInputRef = useRef(null);
  const [replacingHistoryId, setReplacingHistoryId] = useState(null);

  const toggleLog = (id) => {
    setExpandedLogs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Real data — cloud sync
  useEffect(() => {
    const load = async () => {
      const inv = await StitchService.getInventory();
      const hist = await StitchService.getRestockHistory();
      setInventory(inv || []);
      setRestockHistory(hist || []);
    };
    load();
    // Real-time subscriptions
    const invSub = StitchService.subscribeToTable('inventory', load);
    const restockSub = StitchService.subscribeToTable('restock', load);
    // Polling fallback every 5s
    const interval = setInterval(load, 5000);
    return () => {
      StitchService.unsubscribe(invSub);
      StitchService.unsubscribe(restockSub);
      clearInterval(interval);
    };
  }, []);

  const suppliers = [
    'Winsupply of Orlando',
    'Tempaco Orlando',
    'Ferguson Plumbing Supply',
    'Hughes Supply',
    'Home Depot / Lowe\'s',
    'Tom Baker Plumbing Supply',
    'Winsupply',
    'Tempaco'
  ];

  const [managedSuppliers, setManagedSuppliers] = useState([]);
  useEffect(() => {
    setManagedSuppliers(StitchService.getSuppliers());
  }, []);

  // Quick-add filtering (from existing inventory)
  const quickAddItems = useMemo(() => {
    if (!quickAddSearch) return inventory.slice(0, 10);
    const q = quickAddSearch.toLowerCase();
    return inventory.filter(i =>
      i.name?.toLowerCase().includes(q) || i.id?.toLowerCase().includes(q)
    ).slice(0, 10);
  }, [inventory, quickAddSearch]);

  // Low stock items for quick restock suggestions
  const lowStockItems = useMemo(() => {
    return inventory.filter(i => (i.stock || 0) <= (i.min || 10)).sort((a, b) => (a.stock || 0) - (b.stock || 0));
  }, [inventory]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleItemChange = (id, field, value) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.map(item => item.id === id ? { ...item, [field]: value } : item)
    }));
  };

  const addItem = () => {
    const newId = Math.max(0, ...formData.items.map(i => i.id)) + 1;
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, { id: newId, name: '', itemCode: '', quantity: 1, cost: 0, unit: '', imageUrl: null, isNew: true }]
    }));
  };

  const addFromInventory = (invItem) => {
    const newId = Math.max(0, ...formData.items.map(i => i.id)) + 1;
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, {
        id: newId,
        name: invItem.name,
        itemCode: invItem.itemCode || '',
        imageUrl: invItem.imageUrl || null,
        quantity: Math.max(1, (invItem.min || 10) - (invItem.stock || 0)),
        cost: invItem.cost || 0,
        unit: invItem.unit || '',
        existingStock: invItem.stock || 0
      }]
    }));
    setQuickAddSearch('');
  };

  const addAllLowStock = () => {
    if (lowStockItems.length === 0) return;
    const newItems = lowStockItems.map((invItem, i) => ({
      id: Date.now() + i,
      name: invItem.name,
      quantity: Math.max(1, (invItem.min || 10) * 2 - (invItem.stock || 0)),
      cost: invItem.cost || 0,
      unit: invItem.unit || ''
    }));
    setFormData(prev => ({
      ...prev,
      items: [...prev.items.filter(i => i.name), ...newItems]
    }));
  };

  const removeItem = (id) => {
    if (formData.items.length === 1) return;
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter(item => item.id !== id)
    }));
    setRemoveItemConfirmId(null);
  };

  const orderTotal = useMemo(() => {
    const subtotal = formData.items.reduce((sum, item) => sum + ((item.quantity || 0) * (item.cost || 0)), 0);
    return subtotal + (parseFloat(formData.tax) || 0);
  }, [formData.items, formData.tax]);

  const totalUnits = useMemo(() => {
    return formData.items.reduce((sum, item) => sum + (item.quantity || 0), 0);
  }, [formData.items]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const validItems = formData.items.filter(i => i.name && i.quantity > 0);
    if (validItems.length === 0) { alert('Please add at least one item with a name.'); return; }

    setIsSubmitting(true);
    try {
      // 0. Cloud Upload of Receipt if present
      let cloudReceiptUrl = receiptPreview;
      if (receiptPreview && receiptPreview.startsWith('data:')) {
        cloudReceiptUrl = await StitchService.autoUploadBase64(receiptPreview, 'restock/receipts');
      }

      const result = await StitchService.submitRestock({
        ...formData,
        tax: parseFloat(formData.tax) || 0,
        items: validItems,
        receiptImage: cloudReceiptUrl,
        submittedAt: new Date().toISOString()
      });

      if (result.success) {
        setSubmitted(true);
        // Update local state immediately from results
        if (result.inventory) setInventory(result.inventory);
        if (result.history) setRestockHistory(result.history);

        setTimeout(() => {
          setSubmitted(false);
          setFormData({
            supplier: '',
            invoiceDate: new Date().toISOString().split('T')[0],
            invoiceNumber: '',
            notes: '',
            items: [{ id: 1, name: '', itemCode: '', quantity: 1, cost: 0, unit: '', imageUrl: null }]
          });
          setReceiptPreview(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
          setIsSubmitting(false);
        }, 2500);
      } else {
        alert('Failed to submit restock.');
        setIsSubmitting(false);
      }
    } catch (err) {
      alert('Failed to submit restock: ' + err.message);
      setIsSubmitting(false);
    }
  };

  // Photo upload (receipt/invoice) with real Gemini AI
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [loadingOCR, setLoadingOCR] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [scannedItems, setScannedItems] = useState([]);
  const [scannedSupplier, setScannedSupplier] = useState('');
  const [scannedInvoiceNumber, setScannedInvoiceNumber] = useState('');
  const [scannedDate, setScannedDate] = useState('');
  const [scannedTax, setScannedTax] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const compressImage = (dataUrl, maxWidth = 1000) => {
    return new Promise((resolve) => {
      if (dataUrl.startsWith('data:application/pdf')) return resolve(dataUrl);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let scale = maxWidth / img.width;
        if (scale > 1) scale = 1; // Don't upscale, but still re-encode to drop file size
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.src = dataUrl;
    });
  };

  const handleReceiptUpload = (eOrFile) => {
    // Determine if it came from the input event or the drag event
    const file = eOrFile?.target?.files?.[0] || eOrFile;
    if (!file) return;
    
    // Preview the image
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const originalDataUrl = ev.target.result;
      
      // Start actual AI Scan
      setLoadingOCR(true);
      try {
        const dataUrl = await compressImage(originalDataUrl);
        setReceiptPreview(dataUrl);
        
        const result = await StitchService.scanReceipt(originalDataUrl, file.type);
        
        const mappedItems = (result.items || []).map((item, idx) => ({
          id: Date.now() + idx,
          name: item.name || 'Unknown Item',
          itemCode: item.itemCode || '',
          quantity: parseFloat(item.quantity) || 1,
          cost: parseFloat(item.cost) || 0,
          unit: item.unit || '',
          category: item.category, // Capture AI category
          imageUrl: null
        }));

        // Intelligent Supplier Snapping
        const rawSupplier = result.supplier || '';
        const lowerRaw = rawSupplier.toLowerCase();
        let finalSupplier = rawSupplier;
        const knownMatch = suppliers.find(s => lowerRaw.includes(s.toLowerCase().replace(' of orlando', '')) || s.toLowerCase().includes(lowerRaw));
        if (knownMatch) finalSupplier = knownMatch;

        setScannedSupplier(finalSupplier);
        setScannedInvoiceNumber(result.invoiceNumber || '');
        setScannedDate(result.date || '');
        setScannedTax(result.tax || 0);
        setScannedItems(mappedItems);
        setShowConfirmModal(true);
      } catch (err) {
        alert(err.message || 'Error scanning receipt via AI. Please try again.');
        setReceiptPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      } finally {
        setLoadingOCR(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleReplaceReceipt = (id) => {
    setReplacingHistoryId(id);
    historyFileInputRef.current?.click();
  };

  const handleHistoryImageReplace = (e) => {
    const file = e.target.files?.[0];
    if (!file || !replacingHistoryId) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const originalDataUrl = event.target.result;
      const dataUrl = await compressImage(originalDataUrl);
      const cloudUrl = await StitchService.autoUploadBase64(dataUrl, `restock/history/${replacingHistoryId}`);
      const updated = await StitchService.updateRestockEntry(replacingHistoryId, { receiptImage: cloudUrl });
      setRestockHistory(updated);
      setReplacingHistoryId(null);
    };
    reader.readAsDataURL(file);
  };

  const deleteReceiptImage = async (id) => {
    const updated = await StitchService.updateRestockEntry(id, { receiptImage: null });
    setRestockHistory(updated);
  };

  const confirmAddScannedItems = () => {
    setFormData(prev => ({
      ...prev,
      supplier: scannedSupplier || prev.supplier,
      invoiceNumber: scannedInvoiceNumber || prev.invoiceNumber,
      invoiceDate: scannedDate || prev.invoiceDate,
      tax: parseFloat(scannedTax) || prev.tax,
      items: scannedItems.length > 0 ? scannedItems : prev.items
    }));
    setShowConfirmModal(false);
  };

  // History filtering & stats
  const availableDates = useMemo(() => {
    const dates = new Set();
    restockHistory.forEach(r => {
      const d = r.date ? r.date.split('T')[0] : null;
      if (d) dates.add(d);
    });
    return ['All', ...Array.from(dates).sort((a,b) => b.localeCompare(a))];
  }, [restockHistory]);

  const filteredHistory = useMemo(() => {
    let filtered = restockHistory;
    if (historyDateFilter !== 'All') {
      filtered = filtered.filter(r => r.date && r.date.startsWith(historyDateFilter));
    }
    if (historySupplierFilter !== 'All') {
      filtered = filtered.filter(r => (r.supplier || '').trim() === historySupplierFilter.trim());
    }
    return filtered;
  }, [restockHistory, historyDateFilter, historySupplierFilter]);

  const handleDeleteHistory = async (idOrDate) => {
    const updated = await StitchService.deleteRestockEntry(idOrDate);
    // Merge back local image data for display
    const localHistory = StitchService.getRestockHistorySync();
    const merged = updated.map(r => {
      const local = localHistory.find(l => l.id === r.id);
      return local ? { ...r, receiptImage: local.receiptImage } : r;
    });
    setRestockHistory(merged);
    const inv = await StitchService.getInventory();
    setInventory(inv || []);
    setDeleteHistoryConfirmId(null);
  };

  const historyStats = useMemo(() => {
    const total = filteredHistory.length;
    const totalSpent = filteredHistory.reduce((sum, r) => {
      const parsedTax = parseFloat(r.tax) || 0;
      const sub = (r.items || []).reduce((s, i) => s + (parseFloat(i.quantity || 0) * parseFloat(i.cost || 0)), 0);
      return sum + sub + parsedTax;
    }, 0);
    const totalItems = filteredHistory.reduce((sum, r) =>
      sum + (r.items || []).reduce((s, i) => s + parseFloat(i.quantity || 0), 0), 0
    );
    return { total, totalSpent, totalItems };
  }, [filteredHistory]);

  return (
    <div className="rs-page">
      <header className="pg-header">
        <div className="pg-header-left">
          <button className="pg-back" onClick={() => navigate('/inventory')}>
            <ChevronLeftIcon size={14} /> INVENTORY
          </button>
          <h1 className="pg-title">Restock</h1>
          <p className="pg-sub">Procurement & stock replenishment</p>
        </div>
      </header>

      {/* Tabs */}
      <nav className="rs-tabs">
        <button className={`rs-tab ${activeTab === 'restock' ? 'active' : ''}`} onClick={() => setActiveTab('restock')}>
          📦 New Restock
        </button>
        <button className={`rs-tab ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
          📜 History ({restockHistory.length})
        </button>
      </nav>

      {/* ═══ SUCCESS OVERLAY ═══ */}
      {submitted && (
        <div className="rs-success-overlay">
          <div className="rs-success-card">
            <div style={{ fontSize: '3rem' }}>✅</div>
            <h2>Restock Committed!</h2>
            <p>Inventory has been updated. All quantities & costs synced.</p>
          </div>
        </div>
      )}

      {/* ═══ RESTOCK TAB ═══ */}
      {activeTab === 'restock' && (
        <div className="rs-layout rs-animate">
          <div className="rs-main">
            <form onSubmit={handleSubmit}>
              {/* Receipt Upload Dropzone */}
              <div 
                className={`rs-card rs-dropzone ${isDragging ? 'dragging' : ''}`} 
                style={{ 
                  textAlign: 'center', 
                  padding: '32px', 
                  position: 'relative', 
                  overflow: 'hidden',
                  border: isDragging ? '2px dashed #adff2f' : '2px dashed #e2e8f0',
                  background: isDragging ? '#f8fafc' : 'white',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease-in-out'
                }}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleReceiptUpload(file);
                }}
                onClick={() => { if (!receiptPreview) fileInputRef.current?.click(); }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.pdf"
                  style={{ display: 'none' }}
                  onChange={handleReceiptUpload}
                />
                {loadingOCR && (
                  <div className="rs-ocr-overlay">
                    <div className="rs-ocr-scanner-line" />
                    <AprilAvatar size={64} />
                    <h3 style={{ margin: '8px 0', color: '#adff2f' }}>April Scanning...</h3>
                    <p style={{ fontSize: '0.8rem', opacity: 0.8 }}>Extracting line items & supplier details</p>
                  </div>
                )}
                {receiptPreview ? (
                  <div onClick={(e) => e.stopPropagation()} style={{ position: 'relative' }}>
                    {receiptPreview.startsWith('data:application/pdf') ? (
                      <div style={{ padding: '24px', background: '#f1f5f9', borderRadius: '12px', border: '2px solid var(--primary-color)' }}>
                        <div style={{ fontSize: '3rem', marginBottom: '8px' }}>📄</div>
                        <h4 style={{ margin: 0 }}>PDF Uploaded</h4>
                      </div>
                    ) : (
                      <div style={{ position: 'relative' }}>
                        <img 
                          src={receiptPreview} 
                          alt="Receipt" 
                          style={{ maxWidth: '100%', maxHeight: '400px', borderRadius: '12px', border: '2px solid var(--primary-color)', boxShadow: '0 8px 24px rgba(0,0,0,0.1)', cursor: 'zoom-in' }} 
                          onClick={() => setActiveLightbox(receiptPreview)}
                        />
                        <div 
                          className="rs-thumb-btn" 
                          style={{ position: 'absolute', top: '10px', right: '10px', width: '36px', height: '36px', pointerEvents: 'none' }}
                        >
                          <ZoomInIcon size={20} />
                        </div>
                      </div>
                    )}
                    <p style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 700, margin: '12px 0 0' }}>✅ Receipt attached — items extracted below</p>
                    <button type="button" className="rs-text-btn" onClick={() => { 
                      setReceiptPreview(null); 
                      if (fileInputRef.current) fileInputRef.current.value = '';
                      setFormData(prev => ({ ...prev, supplier: '', invoiceNumber: '', items: [{ id: 1, name: '', quantity: 1, cost: 0 }] }));
                    }}>Remove File</button>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '2rem', marginBottom: '8px' }}>🧾</div>
                    <h3 style={{ margin: '0 0 4px', fontWeight: 800 }}>Supply Order confirmation / Invoice</h3>
                    <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 16px' }}>Drag & drop a photo/PDF here, or click to upload</p>
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button type="button" className="rs-action-btn" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>BROWSE FILES</button>
                      {managedSuppliers.map(s => (
                        <button 
                          key={s.name}
                          type="button" 
                          className="rs-action-btn secondary" 
                          onClick={(e) => { e.stopPropagation(); window.open(s.url || '#', '_blank'); }}
                          style={{ background: '#0f172a', color: 'white', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          🔗 {s.name.includes('Win') ? 'WINSUPPLY' : (s.name.includes('Temp') ? 'TEMPACO' : s.name.toUpperCase())}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Supplier Details */}
              <div className="rs-card">
                <h3 className="rs-card-title">Procurement Details</h3>
                <div className="rs-form-grid">
                  <div className="rs-form-group">
                    <label>Supplier</label>
                    <input 
                      list="supplier-options" 
                      name="supplier" 
                      value={formData.supplier} 
                      onChange={handleInputChange} 
                      required 
                      className="rs-input" 
                      placeholder="Enter or select supplier..." 
                    />
                    <datalist id="supplier-options">
                      {suppliers.map(s => <option key={s} value={s} />)}
                    </datalist>
                  </div>
                  <div className="rs-form-group">
                  <label>Date</label>
                  <input type="date" className="rs-input" value={formData.invoiceDate} onChange={e => setFormData({...formData, invoiceDate: e.target.value})} />
                </div>
                <div className="rs-form-group">
                  <label>Sales Tax ($)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    className="rs-input" 
                    placeholder="0.00"
                    value={formData.tax} 
                    onChange={e => setFormData({...formData, tax: parseFloat(e.target.value) || 0})} 
                  />
                </div>
              <div className="rs-form-group">
                    <label>Invoice #</label>
                    <input type="text" name="invoiceNumber" value={formData.invoiceNumber} onChange={handleInputChange} placeholder="e.g. INV-2026-001" className="rs-input" />
                  </div>
                  <div className="rs-form-group" style={{ gridColumn: '1 / -1' }}>
                    <label>Notes</label>
                    <input type="text" name="notes" value={formData.notes} onChange={handleInputChange} placeholder="Optional notes about this order..." className="rs-input" />
                  </div>
                </div>
              </div>

              {/* Quick Add from Inventory */}
              <div className="rs-card">
                <h3 className="rs-card-title">Quick Add from Inventory</h3>
                {inventory.length > 0 ? (
                  <>
                    <div className="rs-quick-add-search">
                      <input
                        type="text"
                        placeholder="🔍 Search existing materials..."
                        value={quickAddSearch}
                        onChange={e => setQuickAddSearch(e.target.value)}
                        className="rs-input"
                      />
                    </div>
                    <div className="rs-quick-chips">
                      {quickAddItems.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          className="rs-quick-chip"
                          onClick={() => addFromInventory(item)}
                        >
                          <span className="rs-chip-name">{item.name}</span>
                          <span className="rs-chip-stock" style={{ color: (item.stock || 0) <= (item.min || 10) ? '#ef4444' : '#10b981' }}>
                            {item.stock || 0} in stock
                          </span>
                        </button>
                      ))}
                    </div>
                    {lowStockItems.length > 0 && (
                      <button type="button" className="rs-action-btn" style={{ marginTop: '12px', width: '100%' }} onClick={addAllLowStock}>
                        ⚡ ADD ALL LOW STOCK ITEMS ({lowStockItems.length})
                      </button>
                    )}
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '12px', opacity: 0.6 }}>
                    <p style={{ fontSize: '0.85rem', margin: 0 }}>Scan a receipt or add items manually to build your inventory.</p>
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div className="rs-card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="rs-items-header">
                  <span>Material</span>
                  <span style={{ textAlign: 'center' }}>Qty</span>
                  <span style={{ textAlign: 'right', paddingRight: '10px' }}>Price</span>
                  <span style={{ textAlign: 'right', paddingRight: '10px' }}>Total</span>
                  <span></span>
                </div>
                <div className="rs-items-list">
                  {formData.items.map(item => (
                    <div key={item.id} className="rs-item-row">
                      <div>
                        <input
                          list="inv-names"
                          className="rs-input compact"
                          placeholder="Item name..."
                          value={item.name}
                          onChange={e => handleItemChange(item.id, 'name', e.target.value)}
                        />
                        {item.existingStock !== undefined && (
                          <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '2px' }}>Currently: {item.existingStock} in stock</div>
                        )}
                        <input
                          className="rs-input compact"
                          style={{ marginTop: '4px', fontSize: '0.75rem', opacity: 0.8 }}
                          placeholder="Winsupply Item # / ID"
                          value={item.itemCode}
                          onChange={e => handleItemChange(item.id, 'itemCode', e.target.value)}
                        />
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div className="rs-qty-control">
                          <button type="button" className="rs-qty-btn" onClick={() => handleItemChange(item.id, 'quantity', Math.max(1, (item.quantity || 1) - 1))}>−</button>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            <input
                              type="number"
                              className="rs-qty-input"
                              value={item.quantity}
                              onChange={e => handleItemChange(item.id, 'quantity', parseInt(e.target.value) || 0)}
                              min="1"
                            />
                            {item.unit && (
                              <span className="rs-qty-unit-label">{item.unit}</span>
                            )}
                          </div>
                          <button type="button" className="rs-qty-btn" onClick={() => handleItemChange(item.id, 'quantity', (item.quantity || 0) + 1)}>+</button>
                        </div>
                      </div>
                       <div style={{ textAlign: 'right', paddingRight: '10px' }}>
                          <input
                            type="number"
                            step="0.01"
                            className="rs-input compact"
                            style={{ textAlign: 'right', width: '130px', minWidth: '130px', fontWeight: 800 }}
                            value={item.cost}
                            onChange={e => handleItemChange(item.id, 'cost', parseFloat(e.target.value) || 0)}
                          />
                      </div>
                      <div style={{ textAlign: 'right', fontWeight: 900, fontSize: '1rem', color: '#0f172a', paddingRight: '10px' }}>
                        ${((item.quantity || 0) * (item.cost || 0)).toFixed(2)}
                      </div>
                      <div style={{ textAlign: 'center', display: 'flex', gap: '8px', justifyContent: 'center' }}>
                         <div style={{ position: 'relative' }}>
                           <input 
                             type="file" 
                             id={`img-upload-${item.id}`} 
                             style={{ display: 'none' }} 
                             accept="image/*"
                             onChange={(e) => {
                               const file = e.target.files?.[0];
                               if (file) {
                                 const reader = new FileReader();
                                 reader.onload = (ev) => handleItemChange(item.id, 'imageUrl', ev.target.result);
                                 reader.readAsDataURL(file);
                               }
                             }}
                           />
                           <button 
                             type="button" 
                             className="rs-remove-btn" 
                             style={{ background: item.imageUrl ? '#adff2f' : '#f1f5f9', color: item.imageUrl ? '#0f172a' : '#64748b', width: '30px', height: '30px' }}
                             onClick={() => document.getElementById(`img-upload-${item.id}`).click()}
                             title="Upload Item Photo"
                           >
                             📸
                           </button>
                         </div>
                         <button 
                           type="button" 
                           className="rs-remove-btn" 
                           style={{ width: '30px', height: '30px' }}
                           onClick={(e) => {
                             e.stopPropagation();
                             removeItem(item.id);
                           }} 
                           disabled={formData.items.length === 1}
                         >
                           <TrashIcon size={14} />
                         </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className="rs-add-row-btn" onClick={addItem}>
                  + Add Another Item
                </button>

                <datalist id="inv-names">
                  {inventory.map(i => <option key={i.id} value={i.name} />)}
                </datalist>
              </div>

              {/* Footer with total */}
              <div className="rs-footer">
                <div className="rs-footer-stats">
                  <div className="rs-footer-stat">
                    <span className="rs-footer-label">Items</span>
                    <span className="rs-footer-value">{formData.items.filter(i => i.name).length}</span>
                  </div>
                  <div className="rs-footer-stat">
                    <span className="rs-footer-label">Total Qty</span>
                    <span className="rs-footer-value">{totalUnits}</span>
                  </div>
                  <div className="rs-footer-stat">
                    <span className="rs-footer-label">Tax</span>
                    <span className="rs-footer-value">${(parseFloat(formData.tax) || 0).toFixed(2)}</span>
                  </div>
                  <div className="rs-footer-stat">
                    <span className="rs-footer-label">Final Total</span>
                    <span className="rs-footer-value" style={{ color: '#adff2f', fontSize: '1.8rem' }}>
                      ${orderTotal.toFixed(2)}
                    </span>
                  </div>
                </div>
                <button type="submit" className="rs-submit-btn" disabled={isSubmitting}>
                  {isSubmitting ? 'PROCESSING...' : 'ADD TO STOCK 📦'}
                </button>
              </div>
            </form>
          </div>

          {/* Sidebar */}
          <aside className="rs-sidebar">
            <div className="rs-stitch-box">
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '16px' }}>
                 <AprilAvatar size={48} />
                <div>
                  <h4 style={{ margin: 0, color: '#adff2f', fontSize: '0.85rem' }}>April</h4>
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>PROCUREMENT ASSISTANT</span>
                </div>
              </div>
              <div className="rs-stitch-speech">
                {lowStockItems.length > 0
                  ? `"${lowStockItems.length} item(s) need restocking. If you just placed a Winsupply order, upload the confirmation email PDF here and I'll stage the inventory update for you."`
                  : '"All inventory levels are nominal. If you\'re buying stock ahead of time, upload your Winsupply or Tempaco order slips here and I\'ll process them instantly."'
                }
              </div>
            </div>

            {/* Low stock alerts */}
            {lowStockItems.length > 0 && (
              <div className="rs-sidebar-card" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                <h4 className="rs-sidebar-title" style={{ color: '#92400e' }}>⚠️ NEEDS RESTOCKING</h4>
                {lowStockItems.slice(0, 5).map(item => (
                  <div key={item.id} className="rs-low-item" onClick={() => addFromInventory(item)}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{item.name}</div>
                      <div style={{ fontSize: '0.7rem', color: '#92400e' }}>Min: {item.min || 10}</div>
                    </div>
                    <div style={{ fontWeight: 900, color: (item.stock || 0) === 0 ? '#ef4444' : '#f59e0b', fontSize: '1.1rem' }}>
                      {item.stock || 0}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="rs-sidebar-card">
              <h4 className="rs-sidebar-title">LIFETIME STATS</h4>
              <div className="rs-sidebar-stats">
                <div className="rs-sidebar-stat">
                  <strong>{historyStats.total}</strong>
                  <label>Orders</label>
                </div>
                <div className="rs-sidebar-stat">
                  <strong>{historyStats.totalItems}</strong>
                  <label>Items</label>
                </div>
              </div>
              <div className="rs-sidebar-stats" style={{ marginTop: '8px' }}>
                <div className="rs-sidebar-stat" style={{ gridColumn: '1 / -1' }}>
                  <strong style={{ color: '#10b981' }}>${historyStats.totalSpent.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                  <label>Total Spent</label>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ═══ HISTORY TAB ═══ */}
      {activeTab === 'history' && (
        <div className="rs-animate">
          {/* Stats row */}
          <div className="rs-history-stats">
            <div className="rs-hstat">
              <div className="rs-hstat-val">{historyStats.total}</div>
              <div className="rs-hstat-label">Total Orders</div>
            </div>
            <div className="rs-hstat">
              <div className="rs-hstat-val">{historyStats.totalItems.toLocaleString()}</div>
              <div className="rs-hstat-label">Total Items Restocked</div>
            </div>
            <div className="rs-hstat">
              <div className="rs-hstat-val" style={{ color: '#10b981' }}>${historyStats.totalSpent.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
              <div className="rs-hstat-label">Total Spent</div>
            </div>
          </div>

          {restockHistory.length === 0 ? (
            <div className="rs-card" style={{ textAlign: 'center', padding: '64px' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>📦</div>
              <h3 style={{ margin: '0 0 8px' }}>No Restock History</h3>
              <p style={{ color: '#64748b' }}>Submit your first restock order to start tracking procurement.</p>
              <button className="rs-action-btn primary" style={{ marginTop: '16px' }} onClick={() => setActiveTab('restock')}>NEW RESTOCK</button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px', gap: '12px' }}>
                <select 
                  className="rs-input" 
                  style={{ width: '180px', background: 'white' }} 
                  value={historySupplierFilter} 
                  onChange={e => setHistorySupplierFilter(e.target.value)}
                >
                  <option value="All">All Suppliers</option>
                  {[...new Set(restockHistory.map(r => r.supplier).filter(Boolean).map(s => s.trim()))].sort().map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <select 
                  className="rs-input" 
                  style={{ width: '180px', background: 'white' }} 
                  value={historyDateFilter} 
                  onChange={e => setHistoryDateFilter(e.target.value)}
                >
                  {availableDates.map(d => <option key={d} value={d}>{d === 'All' ? 'All Dates' : new Date(d + 'T12:00:00Z').toLocaleDateString()}</option>)}
                </select>
              </div>

              {filteredHistory.length === 0 ? (
                 <div className="rs-card" style={{ textAlign: 'center', padding: '32px' }}>
                   <p style={{ color: '#64748b', margin: 0 }}>No history for this date.</p>
                 </div>
              ) : (
                <div className="rs-history-list">
                  {[...filteredHistory].reverse().map((entry) => {
                    const parsedTax = parseFloat(entry.tax) || 0;
                    const subtotal = (entry.items || []).reduce((s, i) => s + (parseFloat(i.quantity || 0) * parseFloat(i.cost || 0)), 0);
                    const entryTotal = subtotal + parsedTax;
                    const entryUnits = (entry.items || []).reduce((s, i) => s + parseFloat(i.quantity || 0), 0);
                    const uniqueId = entry.id || entry.date;
                    
                    return (
                      <div key={uniqueId} className="rs-history-card">
                        <div className="rs-history-row">
                          <div className="rs-history-content">
                            <div 
                              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}
                              onClick={() => toggleLog(uniqueId)}
                            >
                              <div style={{ transform: expandedLogs[uniqueId] ? 'rotate(-90deg)' : 'rotate(180deg)', transition: 'transform 0.2s', color: '#cbd5e1' }}>
                                <ChevronLeftIcon size={16} />
                              </div>
                              <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{entry.supplier || 'Unknown Supplier'}</div>
                            </div>
                            
                            <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '28px' }}>
                              {entry.invoiceNumber && <span style={{fontWeight: 700}}>#{entry.invoiceNumber} · </span>}
                              {entry.date ? new Date(entry.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown date'}
                            </div>

                            <div style={{ marginTop: '12px', marginLeft: '28px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                              <div>
                                <div style={{ fontWeight: 900, fontSize: '1.1rem', color: '#10b981' }}>${entryTotal.toFixed(2)}</div>
                                <div style={{ fontSize: '0.65rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{entryUnits} qty · {(entry.items || []).length} items</div>
                              </div>
                              
                              <div style={{ display: 'flex', gap: '8px' }}>
                                  <button 
                                    className="rs-remove-btn" 
                                    style={{ background: 'rgba(239, 68, 68, 0.05)', color: '#ef4444', borderRadius: '50%', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteHistory(uniqueId);
                                    }}
                                  >
                                    <TrashIcon size={12} color="#ef4444" />
                                  </button>
                              </div>
                            </div>
                          </div>

                          <div className="rs-history-thumb-container">
                            {entry.receiptImage ? (
                              <>
                                <img 
                                  src={entry.receiptImage} 
                                  className="rs-history-thumb" 
                                  style={{ cursor: 'zoom-in' }}
                                  alt="Receipt thumbnail" 
                                  onClick={() => setActiveLightbox(entry.receiptImage)}
                                />
                                <div className="rs-history-thumb-actions">
                                  <button title="Replace Photo" className="rs-thumb-btn" onClick={() => handleReplaceReceipt(uniqueId)}>
                                    <RefreshCwIcon size={12} />
                                  </button>
                                  <button title="Delete Photo" className="rs-thumb-btn" style={{color: '#ef4444'}} onClick={() => deleteReceiptImage(uniqueId)}>
                                    <TrashIcon size={12} />
                                  </button>
                                </div>
                              </>
                            ) : (
                              <div className="rs-history-thumb-placeholder" onClick={() => handleReplaceReceipt(uniqueId)} title="Attach Photo">
                                <CameraIcon size={24} />
                              </div>
                            )}
                          </div>
                        </div>

                        {expandedLogs[uniqueId] && (
                          <div className="rs-history-body animate-enter" style={{ padding: '0 24px 24px 52px', background: '#fafafa' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                              <div className="rs-history-items" style={{ padding: 0 }}>
                                {(entry.items || []).map((item, i) => (
                                  <div key={i} className="rs-history-item" style={{ background: 'white', border: '1px solid #e2e8f0', marginBottom: '8px', padding: '10px 16px', borderRadius: '10px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 60px 80px', gap: '12px', alignItems: 'center' }}>
                                    <span className="rs-history-item-name">{item.name}</span>
                                    <span className="rs-history-item-qty">×{parseFloat(item.quantity) || 0}</span>
                                    <span className="rs-history-item-price">${((parseFloat(item.quantity) || 0) * (parseFloat(item.cost) || 0)).toFixed(2)}</span>
                                  </div>
                                ))}
                                <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '8px', paddingTop: '8px', display: 'flex', justifyContent: 'flex-end', gap: '24px' }}>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Subtotal: <strong>${Math.max(0, subtotal).toFixed(2)}</strong></div>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Tax: <strong>${parsedTax.toFixed(2)}</strong></div>
                                  <div style={{ fontSize: '0.85rem', color: '#0f172a', fontWeight: 900 }}>Total: <strong>${entryTotal.toFixed(2)}</strong></div>
                                </div>
                              </div>
                              {entry.notes && (
                                <div style={{ fontSize: '0.85rem', color: '#64748b', padding: '14px', background: 'white', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                  📝 <strong>Notes:</strong> {entry.notes}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {/* ═══ CONFIRMATION MODAL ═══ */}
      {showConfirmModal && (
        <div className="rs-modal-overlay">
          <div className="rs-modal-card animate-enter">
            <div className="rs-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <AprilAvatar size={40} />
                <div>
                  <h3 style={{ margin: 0 }}>Review Scanned Items</h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', opacity: 0.6 }}>April extracted {scannedItems.length} materials</p>
                </div>
              </div>
            </div>
            
            <div className="rs-modal-body">
              <p style={{ fontSize: '0.85rem', marginBottom: '16px' }}>Do you want to add these items to the company warehouse?</p>
              <div style={{ maxHeight: '300px', overflowY: 'auto', background: 'rgba(0,0,0,0.02)', borderRadius: '12px', padding: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(0,0,0,0.1)', textAlign: 'left' }}>
                      <th style={{ padding: '8px' }}>Name</th>
                      <th style={{ padding: '8px', textAlign: 'center' }}>Qty</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scannedItems.map(item => (
                      <tr key={item.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.03)' }}>
                        <td style={{ padding: '8px', fontWeight: 700 }}>{item.name}</td>
                        <td style={{ padding: '8px', textAlign: 'center' }}>{item.quantity}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>${(item.cost || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rs-modal-footer">
              <button className="rs-modal-btn secondary" onClick={() => setShowConfirmModal(false)}>Discard</button>
              <button className="rs-modal-btn primary" onClick={confirmAddScannedItems}>Yes, Add All to Warehouse</button>
            </div>
          </div>
        </div>
      )}
      {/* ═══ LIGHTBOX ═══ */}
      {activeLightbox && (
        <div className="rs-lightbox" onClick={() => setActiveLightbox(null)}>
          <button className="rs-lightbox-close" onClick={(e) => { e.stopPropagation(); setActiveLightbox(null); }}>
            <XIcon size={24} />
          </button>
          <img src={activeLightbox} alt="Lightbox" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {/* Hidden File Input for History Replace */}
      <input 
        type="file" 
        ref={historyFileInputRef} 
        style={{ display: 'none' }} 
        accept="image/*" 
        onChange={handleHistoryImageReplace} 
      />

    </div>
  );
}

export default Restock;
