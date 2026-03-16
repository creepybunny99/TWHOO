import { supabase } from './supabaseClient';
import { StitchService } from './stitch';

export const TacticalService = {
  analyzeMissionNotes: async (notes, ctx = {}) => {
    if (!notes || notes.length < 10) return { empty: true };
    const lower = notes.toLowerCase();
    
    // Mission Status distillation
    let tacticalAbridged = notes.slice(0, 150) + (notes.length > 150 ? "..." : "");
    if (lower.includes("leak") && lower.includes("main")) tacticalAbridged = "Critical mainline breach detected. System shutdown recommended.";
    if (lower.includes("permit") && lower.includes("city")) tacticalAbridged = "Municipal secondary clearance required. Standby for permit verification.";
    
    // Delay Flags
    const flags = [];
    if (lower.includes("waiting") || lower.includes("later") || lower.includes("stuck")) flags.push({ id: 'delay', type: 'WARNING', label: 'Potential Schedule Drift' });
    if (lower.includes("access") || lower.includes("gate") || lower.includes("key")) flags.push({ id: 'access', type: 'INFO', label: 'Tactical Entry Complexity' });
    if (lower.includes("missing") || lower.includes("part") || lower.includes("store")) flags.push({ id: 'supply', type: 'CRITICAL', label: 'Supply Chain Interruption' });

    // Technical Suggestions
    const suggestions = [];
    const isWaterHeater = ctx.jobType?.toLowerCase().includes('water heater');
    const isGas = ctx.jobType?.toLowerCase().includes('gas');
    
    if (isWaterHeater && !lower.includes("expansion tank")) suggestions.push("Consider suggesting thermal expansion tank for warranty compliance.");
    if (isGas && lower.includes("corrosion")) suggestions.push("Identify gas flex line age; suggest safety upgrade if >10yrs.");

    await new Promise(r => setTimeout(r, 800)); // Tactical calculation delay

    return {
      summary: tacticalAbridged,
      flags,
      suggestions,
      score: lower.length > 100 ? 100 : 75
    };
  },

  getPredictiveFlags: (job) => {
    const flags = [];
    if (job.status === 'scheduled') {
        const jobDate = new Date(job.date);
        const now = new Date();
        if (jobDate < now && job.status !== 'completed') {
            flags.push({ id: 'overdue', type: 'CRITICAL', label: 'Mission Overdue' });
        }
    }
    return flags;
  },

  getTruckInventory: async () => {
    try {
      // Use the messages bus to track truck stock
      const { data } = await supabase.from('messages')
        .select('content, timestamp')
        .eq('recipient', 'system_truck_sync')
        .order('timestamp', { ascending: false });
      
      if (!data) return {};

      // Resolve current state for all trucks
      const truckStates = {};
      data.forEach(m => {
        try {
          const sync = JSON.parse(m.content);
          if (!truckStates[sync.techName] || new Date(m.timestamp) > new Date(truckStates[sync.techName].timestamp)) {
            truckStates[sync.techName] = { ...sync, timestamp: m.timestamp };
          }
        } catch(e) {}
      });
      return truckStates;
    } catch (e) {
      console.error("[Tactical] getTruckInventory error:", e);
      return {};
    }
  },

  transferMaterial: async (item, qty, fromUnit, toUnit) => {
    // Implementation for hand-off between units
    console.log(`[Tactical] Hand-off: ${qty}x ${item.name} from ${fromUnit} to ${toUnit}`);
    // This would send a message to both units to sync local state
    return { success: true };
  },

  getGlobalOptimizationAlerts: async () => {
    const alerts = [];
    const jobs = await StitchService.getJobs();
    const inventory = await StitchService.getInventory();

    const upcoming = jobs.filter(j => !['Completed', 'Cancelled', 'Draft'].includes(j.status));
    
    // 1. Check for Inventory Bottlenecks
    upcoming.forEach(job => {
      // Check jobType keywords vs stock
      const type = job.jobType?.toLowerCase() || '';
      
      if (type.includes('tankless') || type.includes('water heater')) {
        const heaters = inventory.filter(i => (i.name?.toLowerCase().includes('heater') || i.category === 'TANKS'));
        const totalHeaters = heaters.reduce((sum, i) => sum + (i.stock || 0), 0);
        
        if (totalHeaters < 2) {
          alerts.push({
            id: `opt-stock-${job.id}`,
            type: 'CRITICAL',
            title: 'Critical Supply Collision',
            message: `Mission for ${job.customerName} requires unit stock, but global inventory is at ${totalHeaters}.`,
            action: 'Order Parts',
            path: '/restock'
          });
        }
      }

      // Check specifically included materials
      const jobMats = job.materials || {};
      Object.entries(jobMats).forEach(([key, qty]) => {
        const item = inventory.find(i => i.key === key);
        if (item && item.stock < qty) {
          alerts.push({
            id: `opt-shortage-${job.id}-${key}`,
            type: 'WARNING',
            title: 'Inventory Shortage',
            message: `Shortfall detected: ${job.customerName} mission requires ${qty}x ${item.name}, but warehouse holds ${item.stock}.`,
            action: 'Adjust Stock',
            path: '/inventory'
          });
        }
      });
    });

    // 2. Schedule Concentration
    const techs = [...new Set(upcoming.map(j => j.workerName).filter(Boolean))];
    techs.forEach(tech => {
      const techJobs = upcoming.filter(j => j.workerName === tech);
      if (techJobs.length > 5) {
        alerts.push({
          id: `opt-tech-load-${tech}`,
          type: 'INFO',
          title: 'High Load Alert',
          message: `Technical Specialist ${tech} has ${techJobs.length} active assignments. Efficiency drift possible.`,
          action: 'Reassign Jobs',
          path: '/schedule'
        });
      }
    });

    return alerts;
  }
};
