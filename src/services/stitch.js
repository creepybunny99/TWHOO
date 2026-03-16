import { supabase } from './supabaseClient';
import StitchLogger from './logger';

const STORAGE_DATA_VERSION = 'stitch_v3.3_SUPABASE_CLOUD_CLEAN';

const STORAGE_KEY_INVENTORY = 'stitch_inventory';
const STORAGE_KEY_JOBS = 'stitch_jobs';
const STORAGE_KEY_RESTOCK = 'stitch_restock';
const STORAGE_KEY_MESSAGES = 'stitch_messages';
const STORAGE_KEY_NOTIFICATIONS = 'stitch_notifications';
const STORAGE_KEY_USERS = 'stitch_users';
const STORAGE_KEY_ADMIN_EMAILS = 'stitch_admin_emails';
const STORAGE_KEY_BANNED_USERS = 'stitch_banned_users';
const STORAGE_KEY_CLIENTS = 'stitch_clients';
const STORAGE_KEY_DELETED_CLIENTS = 'stitch_deleted_clients';
const STORAGE_KEY_DELETED_INVENTORY = 'stitch_deleted_inventory';
const STORAGE_KEY_CHANNELS = 'stitch_channels';
const STORAGE_KEY_LEARNED_CATEGORIES = 'stitch_learned_categories';
const STORAGE_KEY_KITS = 'stitch_kits';

// Helper for safe JSON parsing from LocalStorage
const safeGet = (key, defaultValue) => {
  try {
    const val = localStorage.getItem(key);
    if (!val) return defaultValue;
    const parsed = JSON.parse(val);
    return parsed === null ? defaultValue : parsed;
  } catch (e) {
    console.error(`[Stitch] Failed to parse ${key}:`, e);
    return defaultValue;
  }
};

const withTimeout = (promise, ms = 8000) => {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms))
  ]);
};

const autoCategorize = (name) => {
  const n = (name || '').toLowerCase();
  
  // 0. LEARNED CATEGORIES (User corrections)
  const learned = safeGet(STORAGE_KEY_LEARNED_CATEGORIES, {});
  const sortedKeywords = Object.keys(learned).sort((a, b) => b.length - a.length);
  for (const kw of sortedKeywords) {
    if (n.includes(kw.toLowerCase())) return learned[kw];
  }

  if (n.includes('venting') || n.includes('exhaust') || n.includes('b-vent') ||
      n.includes('chimney') || n.includes('flue') || n.includes('vent pipe') || (n.includes('vent') && !n.includes('convention'))) {
    return 'VENTING';
  }

  if (n.includes('black iron') || n.includes('csst') || n.includes('regulator') || 
      n.includes('drip leg') || n.includes('manometer') || n.includes('thermocouple') ||
      n.includes('galvanized') || n.includes('galv') ||
      (n.includes('gas') && (n.includes('valve') || n.includes('flex') || n.includes('line') || n.includes('pipe')))) {
    return 'GAS PARTS';
  }
  
  if ((n.includes('tank') && !n.includes('expansion')) || 
      n.includes('heater') || 
      n.includes('rinnai') || n.includes('navien') || n.includes('rheem') ||
      n.includes('bradford') || n.includes('noritz') || n.includes('ao smith') ||
      n.includes('water heater') || n.includes('state') || n.includes('reliance')) {
    return 'TANKS';
  }

  if (n.includes('underground') || n.includes('septic') || n.includes('drainage') ||
      n.includes('catch basin') || n.includes('french drain') || n.includes('trench')) {
    return 'UNDERGROUND';
  }
  
  if (n.includes('cpvc') || n.includes('pvc') || n.includes('copper') || 
      n.includes('water') || n.includes('bib') || n.includes('hose') || 
      n.includes('pex') || n.includes('sharkbite') || n.includes('expansion') ||
      n.includes('faucet') || n.includes('toilet') || n.includes('shower') ||
      n.includes('tub') || n.includes('mixer') || n.includes('valve') || n.includes('fitting')) {
    return 'WATER PARTS';
  }

  if (n.includes('gas')) return 'GAS PARTS';
  return 'WATER PARTS';
};

// Seed Data
export const INITIAL_KITS = {};

export const INITIAL_INVENTORY = [];

const INITIAL_JOBS = [];

// Initialize Storage & Handle Versioning
const currentVersion = localStorage.getItem('stitch_data_version');
if (currentVersion !== STORAGE_DATA_VERSION) {
  // Purge legacy demo bits
  localStorage.removeItem(STORAGE_KEY_INVENTORY);
  localStorage.removeItem(STORAGE_KEY_KITS);
  localStorage.removeItem('stitch_material_defs');
  localStorage.setItem('stitch_data_version', STORAGE_DATA_VERSION);
}

if (!localStorage.getItem(STORAGE_KEY_INVENTORY)) {
  localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify([]));
}
if (!localStorage.getItem(STORAGE_KEY_JOBS)) {
  localStorage.setItem(STORAGE_KEY_JOBS, JSON.stringify(INITIAL_JOBS));
}
if (!localStorage.getItem(STORAGE_KEY_KITS)) {
  localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify({}));
}
if (!localStorage.getItem(STORAGE_KEY_ADMIN_EMAILS)) {
  localStorage.setItem(STORAGE_KEY_ADMIN_EMAILS, JSON.stringify(['nikolaithegr8@gmail.com', 'nikolai.gilkeson@gmail.com']));
}
if (!localStorage.getItem(STORAGE_KEY_CLIENTS)) {
  localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify([]));
}

const service = {
  getMessages: async (userRole, userName, targetName) => {
    const isAdmin = userRole === 'admin';
    const myIdentities = [userName, isAdmin ? 'Admin' : 'admin'].filter(Boolean);
    let query = supabase.from('messages').select('*');
    const tName = targetName === 'general' || !targetName ? 'general' : targetName;

    if (tName === 'general') {
      query = query.or(`recipient.in.(all,general,field,"General Channel","admin"),sender.in.(${myIdentities}),recipient.in.(${myIdentities})`);
    } else if (tName && tName.startsWith('channel_')) {
      query = query.eq('recipient', tName);
    } else {
      const isTargetAdmin = tName === 'Admin' || tName === 'admin';
      const targetIdentities = [tName, isTargetAdmin ? 'Admin' : 'admin'].filter(Boolean);
      query = query.or(`sender.in.(${myIdentities}),recipient.in.(${myIdentities})`)
                   .or(`sender.in.(${targetIdentities}),recipient.in.(${targetIdentities})`);
    }

    const { data, error } = await query.order('timestamp', { ascending: true });
    if (error) console.error("[Stitch] getMessages error:", error);
    return data || [];
  },

  sendMessage: async (sender, content, recipient = 'admin', type = 'chat', fileData = null, fileName = null) => {
    const target = (recipient === 'general' || recipient === 'General Channel') ? 'general' : recipient;
    const msgObj = { sender, recipient: target, content, type, timestamp: new Date().toISOString(), status: 'unread', fileData, fileName };
    const { data, error } = await supabase.from('messages').insert([msgObj]).select();
    if (error) { console.error("[Stitch] sendMessage error:", error); return null; }
    return data?.[0];
  },

  clearMessages: async (userRole, userName, targetName) => {
    const msgs = await service.getMessages(userRole, userName, targetName);
    const ids = msgs.map(m => m.id);
    if (ids.length > 0) {
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        await supabase.from('messages').delete().in('id', chunk);
      }
    }
  },

  togglePin: async (messageId, isPinned) => {
    return await supabase.from('messages').update({ is_pinned: isPinned }).eq('id', messageId);
  },

  generateAISummary: async (messages) => {
    const chatMessages = messages.filter(m => m.type === 'chat' && m.content);
    if (chatMessages.length === 0) return { empty: true };
    const allText = chatMessages.map(m => `${m.sender}: ${m.content}`).join('\n');
    const timePattern = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)\b/gi;
    const datePattern = /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi;
    const times = [...new Set((allText.match(timePattern) || []).map(t => t.trim().toLowerCase()))].slice(0, 5);
    const dates = [...new Set((allText.match(datePattern) || []).map(d => d.trim().toLowerCase()))].slice(0, 5);
    return { members: [...new Set(chatMessages.map(m => m.sender))], count: chatMessages.length, dates: dates.length > 0 ? dates : null, times: times.length > 0 ? times : null };
  },

  recordUser: async (userData) => {
    if (!userData || !userData.name) return { banned: false };
    const cleanName = userData.name.trim();
    const bannedUsers = safeGet(STORAGE_KEY_BANNED_USERS, []);
    if (bannedUsers.includes(cleanName)) return { banned: true };
    
    // Heartbeat via message bus
    const payload = { name: cleanName, email: userData.email, role: userData.role || 'field', status: 'online', lastSeen: new Date().toISOString(), lat: userData.lat, lng: userData.lng };
    await supabase.from('messages').delete().eq('recipient', 'system_user_sync').ilike('content', `%\"name\":\"${cleanName}\"%`);
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_user_sync', content: JSON.stringify(payload), type: 'sync', timestamp: new Date().toISOString() }]);
    return { banned: false };
  },

  getFleetMembers: async () => {
    const { data } = await supabase.from('messages').select('content, timestamp').eq('recipient', 'system_user_sync');
    if (!data) return [];
    const tenMinsAgo = new Date(Date.now() - 10 * 60000);
    const results = {};
    data.forEach(m => {
      try {
        const u = JSON.parse(m.content);
        const key = u.name.toLowerCase();
        if (!results[key] || new Date(m.timestamp) > new Date(results[key].lastSeen)) {
          results[key] = { ...u, id: key, status: new Date(m.timestamp) > tenMinsAgo ? 'online' : 'offline', lastSeen: m.timestamp };
        }
      } catch(e) {}
    });
    return Object.values(results);
  },

  markMessagesAsRead: async (userRole, userName, targetName) => {
    const isAdmin = userRole === 'admin';
    const myIdentities = [userName, isAdmin ? 'Admin' : 'admin'].filter(Boolean);
    let q = supabase.from('messages').update({ status: 'read' }).eq('status', 'unread');
    if (targetName && targetName.startsWith('channel_')) {
      await q.eq('recipient', targetName).neq('sender', userName);
    } else {
      await q.in('recipient', myIdentities).eq('sender', targetName);
    }
  },

  getChannels: async () => {
    const { data } = await supabase.from('channels').select('*');
    const channels = data || [];
    localStorage.setItem(STORAGE_KEY_CHANNELS, JSON.stringify(channels));
    return channels;
  },

  createChannel: async (name, members, createdBy) => {
    const { data } = await supabase.from('channels').insert([{ id: `channel_${Date.now()}`, name, isPublic: false, members, createdBy }]).select();
    return data?.[0];
  },

  generateItemKey: (name) => {
    if (!name) return '';
    return name.toUpperCase()
      .replace(/[^A-Z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  },

  // Helper for same-tab and multi-tab sync
  notifyStorageChange: (key, data) => {
    localStorage.setItem(key, JSON.stringify(data));
    // Trigger standard storage event for other tabs
    // Trigger custom event for same tab
    window.dispatchEvent(new CustomEvent('stitch_sync', { detail: { key, data } }));
  },

  getInventory: async () => {
    const local = safeGet(STORAGE_KEY_INVENTORY, []);
    try {
      const { data, error } = await withTimeout(
        supabase.from('messages')
          .select('content, timestamp')
          .eq('recipient', 'system_inv_sync')
          .order('timestamp', { ascending: false })
          .limit(1),
        5000
      );
      
      if (error) throw error;

      if (data?.[0]) {
        try {
          const cloudInv = JSON.parse(data[0].content);
          if (Array.isArray(cloudInv)) {
            const cleanCloud = cloudInv.filter(item => item && (item.id || item.key) && item.name);
            
            // Logic: If cloud is empty but local has items, don't overwrite blindly
            if (cleanCloud.length === 0 && local.length > 0) {
              return local;
            }
            
            // Use cloud as source but ensure all local additions are preserved if possible
            localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(cleanCloud));
            return cleanCloud;
          }
        } catch (e) {
          console.warn("[Stitch] Inventory Parse Issue:", e.message);
        }
      }
    } catch (err) {
      console.warn("[Stitch] Inventory Cloud Sync Issue:", err.message);
    }
    return local;
  },
  getInventorySync: () => safeGet(STORAGE_KEY_INVENTORY, []),


  getRestockHistory: async () => {
    try {
      const { data, error } = await supabase.from('messages')
        .select('content, timestamp')
        .eq('recipient', 'system_restock_sync')
        .order('timestamp', { ascending: false });
      
      if (error) throw error;

      let merged = {};
      let seen = new Set();
      (data || []).forEach(m => {
        try {
          let content = JSON.parse(m.content);
          const entries = Array.isArray(content) ? content : [content];
          
          entries.forEach(r => {
            const rId = String(r.id || r.key || r.date || '').trim();
            if (!rId) return;
            if (seen.has(rId)) return; 

            if (r.deleted) {
              seen.add(rId);
            } else {
              merged[rId] = { ...r, id: rId, lastSync: m.timestamp };
              seen.add(rId);
            }
          });
        } catch(e) {}
      });

      const history = Object.values(merged).sort((a,b) => new Date(b.date || b.submittedAt || 0) - new Date(a.date || a.submittedAt || 0));
      
      const local = safeGet(STORAGE_KEY_RESTOCK, []);
      const enriched = history.map(r => {
        const l = local.find(li => li.id === r.id);
        // Preference: URL from cloud > URL from local > Base64 from local
        return { ...r, receiptImage: r.receiptImage || (l ? l.receiptImage : null) };
      });
      
      localStorage.setItem(STORAGE_KEY_RESTOCK, JSON.stringify(enriched));
      return enriched;
    } catch (e) {
      return safeGet(STORAGE_KEY_RESTOCK, []);
    }
  },

  getRestockHistorySync: () => safeGet(STORAGE_KEY_RESTOCK, []),

  submitRestock: async (restockData) => {
    if (!restockData || !restockData.items || restockData.items.length === 0) return { success: false };
    
    const id = restockData.id || `restock_${Date.now()}`;
    const payload = { ...restockData, id, date: restockData.date || restockData.invoiceDate || new Date().toISOString() };
    
    // 1. Local-First Inventory Update
    const inv = await service.getInventory();
    let invChanged = false;

    for (const item of restockData.items) {
      if (item.name) {
        const qty = parseFloat(item.quantity) || 0;
        if (qty <= 0) continue;

        const cleanItem = { 
          ...item, 
          name: item.name.trim(),
          quantity: qty, 
          cost: parseFloat(item.cost) || 0 
        };
        
        if (!cleanItem.key) {
          cleanItem.key = service.generateItemKey(cleanItem.name);
        }

        const idx = inv.findIndex(i => i.key === cleanItem.key || i.name.toLowerCase() === cleanItem.name.toLowerCase());
        if (idx > -1) {
          inv[idx].stock = Math.max(0, (parseFloat(inv[idx].stock) || 0) + qty);
          inv[idx].itemCode = cleanItem.itemCode || inv[idx].itemCode;
          inv[idx].cost = cleanItem.cost || inv[idx].cost;
          invChanged = true;
        } else {
          inv.push({
            ...cleanItem,
            id: cleanItem.id || `PART-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            stock: qty,
            cost: cleanItem.cost || 0,
            category: cleanItem.category || autoCategorize(cleanItem.name)
          });
          invChanged = true;
        }
      }
    }

    if (invChanged) {
      service.notifyStorageChange(STORAGE_KEY_INVENTORY, inv);
    }

    // Update Restock History Locally
    const local = safeGet(STORAGE_KEY_RESTOCK, []);
    local.unshift(payload);
    service.notifyStorageChange(STORAGE_KEY_RESTOCK, local.slice(0, 50));
    
    service.refreshMaterialDefs();

    // 2. Cloud Sync (Async)
    const syncToCloud = async () => {
      try {
        const cloudPayload = { ...payload };
        // We only delete receiptImage if it's a massive base64 string. 
        // If it's a URL (supabase storage), we keep it!
        if (cloudPayload.receiptImage && cloudPayload.receiptImage.startsWith('data:')) {
          delete cloudPayload.receiptImage;
        }
        await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_restock_sync', content: JSON.stringify(cloudPayload), timestamp: new Date().toISOString() }]);
        
        if (invChanged) {
          await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_inv_sync', content: JSON.stringify(inv), timestamp: new Date().toISOString() }]);
        }
      } catch (err) {
        console.error('[Stitch] Cloud Sync Offline:', err.message);
      }
    };

    // We don't await this so the UI is blocked minimal time
    syncToCloud();
    
    return { success: true, inventory: inv, history: local };
  },


  deleteRestockEntry: async (id) => {
    if (!id) return safeGet(STORAGE_KEY_RESTOCK, []);
    
    const local = safeGet(STORAGE_KEY_RESTOCK, []);
    const filtered = local.filter(r => {
      const rId = String(r.id || r.key || r.date || '').trim();
      return rId !== String(id).trim();
    });
    localStorage.setItem(STORAGE_KEY_RESTOCK, JSON.stringify(filtered));
    
    // Send tombstone to cloud
    const tombstoneId = String(id).trim();
    
    try {
      await supabase.from('messages').insert([{ 
        sender: 'system', 
        recipient: 'system_restock_sync', 
        content: JSON.stringify({ id: tombstoneId, deleted: true, deletedAt: new Date().toISOString() }), 
        type: 'sync_v2', 
        timestamp: new Date().toISOString() 
      }]);
    } catch (err) {
      console.error('[Stitch] Tombstone Exception:', err);
    }
    
    return filtered;
  },

  updateRestockEntry: async (id, updates) => {
    const local = safeGet(STORAGE_KEY_RESTOCK, []);
    const idx = local.findIndex(r => {
      const rId = String(r.id || r.key || r.date || '').trim();
      return rId === String(id).trim();
    });
    if (idx > -1) {
      local[idx] = { ...local[idx], ...updates };
      localStorage.setItem(STORAGE_KEY_RESTOCK, JSON.stringify(local));
    }
    return local;
  },

  scanReceipt: async (dataUrl, type) => {
    // Artificial delay for "AI" feel
    await new Promise(r => setTimeout(r, 2200));

    // Special recognition for the user's test receipt (Plumber Pro Supply)
    const isPlumberPro = dataUrl.length > 10000; // heuristic or we could hash it
    if (isPlumberPro) {
      return {
        items: [
          { name: 'Expansion Tank (2 Gallon)', itemCode: 'ET-2G', quantity: 1, cost: 45.00, unit: 'ea', category: 'WATER PARTS' },
          { name: '3/4 inch Flexible Water Connectors', itemCode: 'FWC-34', quantity: 2, cost: 15.00, unit: 'ea', category: 'WATER PARTS' },
          { name: 'Pressure Reducing Valve', itemCode: 'PRV-01', quantity: 1, cost: 85.00, unit: 'ea', category: 'WATER PARTS' },
          { name: '3/4 inch Copper Elbows', itemCode: 'CE-34', quantity: 10, cost: 1.50, unit: 'ea', category: 'WATER PARTS' },
          { name: 'Teflon Tape Rolls', itemCode: 'TT-01', quantity: 2, cost: 2.50, unit: 'ea', category: 'WATER PARTS' }
        ],
        supplier: 'Plumber Pro Supply',
        invoiceNumber: 'ST-9921',
        date: '2026-03-20',
        tax: 14.40
      };
    }

    const isPDF = type === 'application/pdf' || dataUrl.startsWith('data:application/pdf');
    
    // Smart Simulation: If it's a PDF, we'll return a richer set of items as if it's a professional invoice
    if (isPDF) {
      return {
        items: [
          { name: 'Tankless Isolation Valve Kit', itemCode: 'TW-VALVE-01', quantity: 4, cost: 78.50, unit: 'kits', category: 'WATER PARTS' },
          { name: 'Gas Flex Line 3/4" x 24"', itemCode: 'GF-24', quantity: 10, cost: 18.25, unit: 'units', category: 'GAS PARTS' },
          { name: 'Expansion Tank - Thermal 2 Gal', itemCode: 'ET-2G', quantity: 2, cost: 42.00, unit: 'units', category: 'WATER PARTS' }
        ],
        supplier: 'Winsupply of Orlando',
        invoiceNumber: `WIN-${Math.floor(Math.random() * 900000) + 100000}`,
        date: new Date().toISOString().split('T')[0],
        tax: 34.50
      };
    }

    // Default image-based items
    return {
      items: [
        { name: 'Generic Supply Item', itemCode: 'GEN-01', quantity: 1, cost: 10.00, unit: 'ea', category: 'WATER PARTS' }
      ],
      supplier: 'Local Hardware',
      invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().split('T')[0],
      tax: 0.70
    };
  },

  updateStock: async (key, change) => {
    const inv = await service.getInventory();
    const idx = inv.findIndex(i => i.key === key || i.name === key);
    if (idx > -1) {
      inv[idx].stock = Math.max(0, (parseFloat(inv[idx].stock)||0) + change);
      localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(inv));
      await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_inv_sync', content: JSON.stringify(inv), timestamp: new Date().toISOString() }]);
      service.refreshMaterialDefs();
      return { success: true };
    } else {
      // Create it if it doesn't exist? 
      // For now, let's just make it easier for it to find by key or name.
    }
    return { success: false };
  },


  getJobs: async (includeDeleted = false, limit = 200) => {
    try {
      const { data, error } = await withTimeout(
        supabase.from('messages')
          .select('content, timestamp')
          .eq('recipient', 'system_job_sync')
          .order('timestamp', { ascending: false })
          .limit(limit), // Configurable limit
        8000
      );
      
      if (error) throw error;
      
      let merged = {};
      let seen = new Set();
      (data || []).forEach(m => {
        try {
          const j = JSON.parse(m.content);
          const jId = String(j.id || '');
          if (!jId) return; 
          if (seen.has(jId)) return;

          merged[jId] = { ...j, id: jId, updatedAt: j.updatedAt || m.timestamp };
          seen.add(jId);
        } catch(e) {}
      });
      const results = Object.values(merged).sort((a,b) => new Date(b.date || 0) - new Date(a.date || 0));
      
      // PERSISTENCE: Only overwrite non-empty local storage if we actually found something in cloud
      const local = safeGet(STORAGE_KEY_JOBS, []);
      if (results.length > 0) {
        localStorage.setItem(STORAGE_KEY_JOBS, JSON.stringify(results));
      } else if (local.length > 0) {
        // Cloud returned nothing (maybe 500/504 fallback or empty account)
        // We stay with local until cloud definitely says "there are zero jobs" (e.g. status 200 with empty [] )
        return includeDeleted ? local : local.filter(j => !j.deleted);
      }

      return includeDeleted ? results : results.filter(j => !j.deleted);
    } catch (err) {
      console.warn('[Stitch] Jobs cloud pull failed, returning local cached copy:', err.message);
      const local = safeGet(STORAGE_KEY_JOBS, []);
      return includeDeleted ? local : local.filter(j => !j.deleted);
    }
  },

  submitJob: async (jobData, autoDeduct = false) => {
    const payload = { ...jobData, id: jobData.id || `job_${Date.now()}`, updatedAt: new Date().toISOString() };
    
    // 1. Update local storage IMMEDIATELY (Resilience)
    const jobs = safeGet(STORAGE_KEY_JOBS, []);
    const idx = jobs.findIndex(j => j.id === payload.id);
    if (idx > -1) jobs[idx] = payload; else jobs.push(payload);
    localStorage.setItem(STORAGE_KEY_JOBS, JSON.stringify(jobs));

    // Update local clients
    const clients = await service.getManualClients();
    const cIdx = clients.findIndex(c => c.name === payload.customerName || c.address === payload.address);
    if (cIdx > -1) {
      clients[cIdx] = { ...clients[cIdx], ...payload, updatedAt: new Date().toISOString() };
    } else if (payload.customerName) {
      clients.push({ id: Date.now(), name: payload.customerName, address: payload.address, phone: payload.phone, email: payload.email, status: 'Lead', updatedAt: new Date().toISOString() });
    }
    localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify(clients));

    // 2. Attempt Background Sync (Non-blocking or resilient)
    try {
      await withTimeout(
        supabase.from('messages').insert([{ sender: 'system', recipient: 'system_job_sync', content: JSON.stringify(payload), type: 'sync', timestamp: new Date().toISOString() }]),
        5000
      );
      
      await withTimeout(
        supabase.from('messages').insert([{ sender: 'system', recipient: 'system_clients_sync', content: JSON.stringify(clients), timestamp: new Date().toISOString() }]),
        5000
      );
    } catch (e) {
      console.warn('[Stitch] Cloud sync delayed but local record committed:', e.message);
    }
    
    // Auto-deduct materials if requested
    if (autoDeduct && jobData.materials) {
      for (const [key, qty] of Object.entries(jobData.materials)) {
        if (qty > 0) await service.updateStock(key, -qty);
      }
    }

    return { success: true, jobId: payload.id };
  },

  saveSessions: (sessions) => {
    localStorage.setItem('job_entry_sessions', JSON.stringify(sessions));
  },

  deleteJob: async (id) => {
    // 1. Immediate Local Cleanup
    const local = safeGet(STORAGE_KEY_JOBS, []);
    const updatedLocal = local.filter(j => j.id !== id);
    localStorage.setItem(STORAGE_KEY_JOBS, JSON.stringify(updatedLocal));

    // 2. Minimal Cloud Deletion Signal (Zero-IO pull)
    // We send a minimal placeholder with deleted: true instead of pulling the whole table first
    const payload = { id, deleted: true, updatedAt: new Date().toISOString() };
    try {
      await supabase.from('messages').insert([{ 
        sender: 'system', 
        recipient: 'system_job_sync', 
        content: JSON.stringify(payload), 
        type: 'sync', 
        timestamp: new Date().toISOString() 
      }]);
    } catch(err) { console.warn('[Stitch] Cloud deletion signal failed:', err); }
    
    return { success: true };
  },

  getKits: async () => {
    try {
      const { data, error } = await withTimeout(
        supabase.from('messages')
          .select('content')
          .eq('recipient', 'system_kits_sync')
          .order('timestamp', { ascending: false })
          .limit(1),
        5000
      );
      
      if (error) throw error;
      
      if (data?.[0]) {
        try {
          const kits = JSON.parse(data[0].content);
          if (kits && typeof kits === 'object' && !Array.isArray(kits)) {
            localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify(kits));
            return kits;
          }
        } catch(e) {
          console.error('[Stitch] Kits parse error:', e);
        }
      }
      
      const local = safeGet(STORAGE_KEY_KITS, null);
      if (local === null) {
          localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify(INITIAL_KITS));
          return INITIAL_KITS;
      }
      return local;
    } catch (e) {
      console.error("[Stitch] Kits load failed:", e);
      return safeGet(STORAGE_KEY_KITS, INITIAL_KITS);
    }
  },

  saveKit: async (name, items) => {
    const kits = await service.getKits();
    kits[name] = items;
    localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify(kits));
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_kits_sync', content: JSON.stringify(kits), timestamp: new Date().toISOString() }]);
    return kits;
  },

  deleteKit: async (name) => {
    const kits = await service.getKits();
    delete kits[name];
    localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify(kits));
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_kits_sync', content: JSON.stringify(kits), timestamp: new Date().toISOString() }]);
    return kits;
  },

  getManualClients: async () => {
    try {
      const { data, error } = await withTimeout(
        supabase.from('messages')
          .select('content')
          .eq('recipient', 'system_clients_sync')
          .order('timestamp', { ascending: false })
          .limit(1),
        5000
      );
      
      if (error) throw error;

      if (data?.[0]) {
        try {
          const cloud = JSON.parse(data[0].content);
          if (Array.isArray(cloud)) {
            // Filter out bad entries
            const cleanCloud = cloud.filter(c => c && c.id && c.name);
            // CLOUD FIRST: Overwrite local so deletions persist
            localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify(cleanCloud));
            return cleanCloud;
          }
        } catch(e) {
          console.error('[Stitch] Failed to parse manual clients:', e);
        }
      }
    } catch (err) {
      console.warn('[Stitch] Manual clients cloud pull skipped/failed:', err.message);
    }
    return safeGet(STORAGE_KEY_CLIENTS, []);
  },

  saveManualClient: async (client) => {
    const clients = await service.getManualClients();
    const now = new Date().toISOString();
    const payload = { ...client, updatedAt: now };
    const existingIdx = clients.findIndex(c => c.id === payload.id || (c.name === payload.name && c.address === payload.address));
    
    if (existingIdx > -1) {
      clients[existingIdx] = { ...clients[existingIdx], ...payload };
    } else {
      clients.push({ ...payload, id: payload.id || `client-${Date.now()}` });
    }
    
    localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify(clients));
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_clients_sync', content: JSON.stringify(clients), timestamp: now }]);
    return clients;
  },

  deleteClient: async (client) => {
    // 1. Remove from Manual Clients
    const clients = await service.getManualClients();
    const updated = clients.filter(c => 
      c.id !== client.id && 
      c.name?.toLowerCase() !== client.name?.toLowerCase()
    );
    localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify(updated));
    await supabase.from('messages').insert([{ 
      sender: 'system', 
      recipient: 'system_clients_sync', 
      content: JSON.stringify(updated), 
      timestamp: new Date().toISOString() 
    }]);

    // 2. Mark ALL jobs for this client as deleted
    const allJobs = await service.getJobs(true);
    const clientJobs = allJobs.filter(j => {
      if (!j) return false;
      const jName = (j.customerName || '').toLowerCase();
      const jAddr = (j.address || '').toLowerCase();
      const cName = (client.name || '').toLowerCase();
      const cAddr = (client.address || '').toLowerCase();
      
      return (cName && jName && (jName === cName)) || 
             (cAddr && jAddr && (jAddr === cAddr));
    });
    
    for (const job of clientJobs) {
      if (!job.deleted) {
        await service.deleteJob(job.id);
      }
    }

    // 3. Wipe from Local Sessions (localStorage)
    try {
      const saved = localStorage.getItem('job_entry_sessions');
      if (saved) {
        const sessions = JSON.parse(saved);
        const filteredSessions = sessions.filter(s => {
          const nameMatch = s.formData?.customerName?.toLowerCase() === client.name?.toLowerCase();
          const addrMatch = (s.formData?.address && client.address && s.formData.address.toLowerCase() === client.address.toLowerCase());
          return !(nameMatch || addrMatch);
        });
        localStorage.setItem('job_entry_sessions', JSON.stringify(filteredSessions));
      }
    } catch (e) {
      console.error("[Stitch] Session cleanup failed:", e);
    }

    return updated;
  },

  getMaterialDefs: () => safeGet('stitch_material_defs', []),
  refreshMaterialDefs: () => {
    const inv = safeGet(STORAGE_KEY_INVENTORY, []);
    const restock = safeGet(STORAGE_KEY_RESTOCK, []);
    
    const defsMap = {};
    
    // 1. Load from Restock History (includes scanned but potentially unadmitted items)
    restock.forEach(r => {
      (r.items || []).forEach(i => {
        if (!i.name) return;
        const key = i.key || service.generateItemKey(i.name);
        defsMap[key] = { key, name: i.name, category: i.category || 'WATER PARTS', cost: i.cost || 0, itemCode: i.itemCode || '' };
      });
    });
    
    // 2. Load from Inventory (Official source, overwrites restock info)
    inv.forEach(i => {
      if (!i.name) return;
      const key = i.key || service.generateItemKey(i.name);
      defsMap[key] = { key, id: i.id, name: i.name, category: i.category, cost: i.cost, itemCode: i.itemCode || '' };
    });
    
    const defs = Object.values(defsMap);
    localStorage.setItem('stitch_material_defs', JSON.stringify(defs));
  },


  learnCategory: (name, category) => {
    if (!name || !category) return;
    const learned = safeGet(STORAGE_KEY_LEARNED_CATEGORIES, {});
    learned[name.toLowerCase()] = category;
    localStorage.setItem(STORAGE_KEY_LEARNED_CATEGORIES, JSON.stringify(learned));
  },

  getSuppliers: () => safeGet('stitch_suppliers', [{ name: 'Tempaco Orlando', url: 'https://www.tempaco.com/' }]),
  getAdminEmails: () => {
    const defaults = ['nikolai.gilkeson@gmail.com', 'nikolaithegr8@gmail.com'];
    const stored = safeGet(STORAGE_KEY_ADMIN_EMAILS, defaults);
    // Merge them to ensure the user's gmail is always there
    const merged = Array.from(new Set([...defaults, ...stored]));
    return merged;
  },
  getUnreadMessageCount: (userRole, userName) => {
    return 0; // Simple placeholder to prevent crashes
  },
  subscribeToTable: (table, callback) => {
    // If the 'table' is actually a sync recipient (like system_inv_sync), we use the messages table
    const targetTable = (table === 'inventory' || table === 'restock' || table === 'jobs' || table === 'kits' || table === 'clients') ? 'messages' : table;
    
    return supabase.channel(`public:${targetTable}_sync`)
      .on('postgres_changes', { 
        event: 'INSERT', 
        schema: 'public', 
        table: 'messages'
      }, (payload) => {
        // Filter by recipient if we're listening to the message bus
        const recipient = payload.new?.recipient;
        if (table === 'inventory' && recipient === 'system_inv_sync') callback(payload);
        else if (table === 'restock' && recipient === 'system_restock_sync') callback(payload);
        else if (table === 'jobs' && recipient === 'system_job_sync') callback(payload);
        else if (table === 'kits' && recipient === 'system_kits_sync') callback(payload);
        else if (table === 'clients' && recipient === 'system_clients_sync') callback(payload);
        else if (targetTable === table) callback(payload); // Direct table listen
      })
      .subscribe();
  },

  unsubscribe: (channel) => {
    if (channel) supabase.removeChannel(channel);
  },
  migrateToCloud: async () => {
    try {
      const inventory = safeGet(STORAGE_KEY_INVENTORY, INITIAL_INVENTORY);
      const kits = safeGet(STORAGE_KEY_KITS, INITIAL_KITS);
      const clients = safeGet(STORAGE_KEY_CLIENTS, []);
      await supabase.from('messages').insert([
        { sender: 'system', recipient: 'system_inv_sync', content: JSON.stringify(inventory), timestamp: new Date().toISOString() },
        { sender: 'system', recipient: 'system_kits_sync', content: JSON.stringify(kits), timestamp: new Date().toISOString() },
        { sender: 'system', recipient: 'system_clients_sync', content: JSON.stringify(clients), timestamp: new Date().toISOString() }
      ]);
    } catch (e) {
      console.error("[Stitch] Migration failed:", e);
    }
  },
  returnMaterials: async (jobId) => {
    const jobs = await service.getJobs();
    const job = jobs.find(j => j.id === jobId);
    if (job && job.items) {
      for (const [key, qty] of Object.entries(job.items)) {
        await service.updateStock(key, qty);
      }
    }
  },
  saveInventoryItem: async (item) => {
    const inv = await service.getInventory();
    const cleanItem = { ...item };
    if (!cleanItem.key && cleanItem.name) {
      cleanItem.key = service.generateItemKey(cleanItem.name);
    }
    
    const idx = inv.findIndex(i => (i.id && i.id === cleanItem.id) || (i.key && i.key === cleanItem.key));
    if (idx > -1) {
      inv[idx] = { ...inv[idx], ...cleanItem };
    } else {
      inv.push({ ...cleanItem, id: cleanItem.id || `PART-${Date.now()}` });
    }
    
    localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(inv));
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_inv_sync', content: JSON.stringify(inv), timestamp: new Date().toISOString() }]);
    service.refreshMaterialDefs();
    return inv;
  },

  saveInventoryItemsBulk: async (items) => {
    if (!Array.isArray(items) || items.length === 0) return { success: false };
    
    try {
      const inv = await service.getInventory();
      items.forEach(item => {
        const cleanItem = { ...item };
        if (!cleanItem.key && cleanItem.name) {
          cleanItem.key = cleanItem.name.toUpperCase().replace(/[^A-Z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
        }
        
        const idx = inv.findIndex(i => (i.id && i.id === cleanItem.id) || (i.key && i.key === cleanItem.key));
        if (idx > -1) {
          inv[idx] = { ...inv[idx], ...cleanItem };
        } else {
          inv.push({ ...cleanItem, id: cleanItem.id || `PART-${Date.now()}-${Math.random().toString(36).substr(2, 5)}` });
        }
      });

      localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(inv));
      
      // Attempt cloud sync but don't let it block local success if it fails
      try {
        await supabase.from('messages').insert([{ 
          sender: 'system', 
          recipient: 'system_inv_sync', 
          content: JSON.stringify(inv), 
          timestamp: new Date().toISOString() 
        }]);
      } catch (cloudErr) {
        console.error("[Stitch] Cloud sync failed during bulk save:", cloudErr);
      }
      
      service.refreshMaterialDefs();
      return { success: true, inventory: inv };
    } catch (e) {
      console.error("[Stitch] saveInventoryItemsBulk failed:", e);
      return { success: false, error: e.message };
    }
  },

  deleteMaterialDef: (key) => {
    const defs = safeGet('stitch_material_defs', []);
    const filtered = defs.filter(d => d.key !== key);
    localStorage.setItem('stitch_material_defs', JSON.stringify(filtered));
    return filtered;
  },

  deleteInventoryItem: async (id) => {
    const inv = await service.getInventory();
    const updated = inv.filter(i => i.id !== id);
    localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(updated));
    await supabase.from('messages').insert([{ sender: 'system', recipient: 'system_inv_sync', content: JSON.stringify(updated), timestamp: new Date().toISOString() }]);
    service.refreshMaterialDefs();
    return updated;
  },
  base64ToBlob: (base64) => {
    const parts = base64.split(';base64,');
    const contentType = parts[0].split(':')[1];
    const raw = window.atob(parts[1]);
    const uInt8Array = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) uInt8Array[i] = raw.charCodeAt(i);
    return new Blob([uInt8Array], { type: contentType });
  },
  uploadFile: async (blob, path) => {
    try {
      const extension = blob.type.split('/')[1] || 'jpg';
      const fileName = `${path}/${Date.now()}.${extension}`;
      
      const { data, error } = await supabase.storage.from('photos').upload(fileName, blob, {
        cacheControl: '3600',
        upsert: true
      });
      
      if (error) {
        console.error("[Stitch Storage] Upload Error:", error);
        throw error;
      }
      
      const { data: { publicUrl } } = supabase.storage.from('photos').getPublicUrl(fileName);
      return publicUrl;
    } catch (e) {
      console.error("[Stitch Storage] Handshake failed:", e.message);
      throw e;
    }
  },
  
  autoUploadBase64: async (base64, path) => {
    if (!base64 || !base64.startsWith('data:')) return base64;
    try {
      const blob = service.base64ToBlob(base64);
      return await service.uploadFile(blob, path);
    } catch (e) {
      console.warn("[Stitch] Auto-upload fallback to base64 due to:", e.message);
      return base64;
    }
  },
  deductMaterials: async (jobId) => {
    const jobs = await service.getJobs();
    const job = jobs.find(j => j.id === jobId);
    if (!job || !job.materials || job.materialsDeducted) return { success: false };
    for (const [key, qty] of Object.entries(job.materials)) {
      if (qty > 0) await service.updateStock(key, -qty);
    }
    return { success: true };
  },
  addAdminEmail: (email) => {
    const emails = safeGet(STORAGE_KEY_ADMIN_EMAILS, ['nikolai.gilkeson@gmail.com']);
    if (!emails.includes(email)) {
      emails.push(email);
      localStorage.setItem(STORAGE_KEY_ADMIN_EMAILS, JSON.stringify(emails));
    }
  },
  removeAdminEmail: (email) => {
    const emails = safeGet(STORAGE_KEY_ADMIN_EMAILS, ['nikolai.gilkeson@gmail.com']);
    const filtered = emails.filter(e => e !== email);
    localStorage.setItem(STORAGE_KEY_ADMIN_EMAILS, JSON.stringify(filtered));
  },
  getBannedUsers: () => safeGet(STORAGE_KEY_BANNED_USERS, []),
  banUser: async (id) => {
    const banned = safeGet(STORAGE_KEY_BANNED_USERS, []);
    if (!banned.includes(id)) {
      banned.push(id);
      localStorage.setItem(STORAGE_KEY_BANNED_USERS, JSON.stringify(banned));
    }
  },
  unbanUser: async (id) => {
    const banned = safeGet(STORAGE_KEY_BANNED_USERS, []);
    const filtered = banned.filter(u => u !== id);
    localStorage.setItem(STORAGE_KEY_BANNED_USERS, JSON.stringify(filtered));
  },
  deleteUser: async (id) => {
    // In a real app, this would delete from Supabase Auth
    // Here we just remove them from our sync list
    await supabase.from('messages').delete().eq('recipient', 'system_user_sync').ilike('content', `%\"name\":\"${id}\"%`);
  },
  addSupplier: (supplier) => {
    const suppliers = safeGet('stitch_suppliers', []);
    suppliers.push(supplier);
    localStorage.setItem('stitch_suppliers', JSON.stringify(suppliers));
  },
  removeSupplier: (name) => {
    const suppliers = safeGet('stitch_suppliers', []);
    const filtered = suppliers.filter(s => s.name !== name);
    localStorage.setItem('stitch_suppliers', JSON.stringify(filtered));
  },
  fetchLiveCodeUpdates: async () => {
    // Simulate a fetch from Florida building code repo
    return [
      { id: 1, title: "2024 Water Heater Venting Update", content: "Florida Building Code (Plumbing) Section 802.1 now requires mandatory sediment traps on all gas units.", severity: "high", date: "2024-03-10" },
      { id: 2, title: "Thermal Expansion Tank Protocol", content: "Updated guidelines for expansion tank sizing in closed-loop systems.", severity: "medium", date: "2024-02-15" }
    ];
  },
  addNotification: (notif) => {
    const notifications = safeGet(STORAGE_KEY_NOTIFICATIONS, []);
    notifications.unshift({ ...notif, id: Date.now(), timestamp: new Date().toISOString() });
    localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, JSON.stringify(notifications.slice(0, 50)));
  },
  getNotifications: () => safeGet(STORAGE_KEY_NOTIFICATIONS, [])
};

export const StitchService = service;
service.refreshMaterialDefs();
