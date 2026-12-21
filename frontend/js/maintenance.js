let MAINT_ASSETS = [];
let MAINT_RECORDS = [];

function getLastScheduledForMachine(machineId){
  let latest = null;
  for (const r of MAINT_RECORDS){
    if (r.machine_id === machineId && r.scheduled_at){
      if (!latest || new Date(r.scheduled_at) > new Date(latest)){
        latest = r.scheduled_at;
      }
    }
  }
  return latest;
}

async function initMaintenancePage(){
  const el = document.getElementById("page-content");
  el.innerHTML = loadingHtml("Loading maintenance records...");
  const params = new URLSearchParams(window.location.search);
  const preselectMachine = params.get("machine_id");
  try {
    const [records, assets] = await Promise.all([Api.maintenance(), Api.assets()]);
    MAINT_RECORDS = records;
    MAINT_ASSETS = assets;
    el.innerHTML = renderMaintenancePage(records);
    document.getElementById("new-maint-btn").addEventListener("click", () => openMaintForm());
    if (preselectMachine){
      openMaintForm(preselectMachine);
    }
    bindMaintOfflineHandlers();
    await renderQueuedMaintenance();
    if (navigator.onLine && window.OfflineQueue){
      window.OfflineQueue.flushMaintenanceQueue();
    }
  } catch (err) {
    el.innerHTML = emptyHtml("Couldn't load maintenance", err.message);
  }
}

function renderMaintenancePage(records){
  const groups = { Recommended: [], Scheduled: [], "In Progress": [], Completed: [], Cancelled: [] };
  records.forEach(r => { (groups[r.status] || (groups[r.status] = [])).push(r); });

  const overallLastScheduled = records
    .map(r => r.scheduled_at)
    .filter(Boolean)
    .sort((a, b) => new Date(b) - new Date(a))[0] || null;

  return `
    <div id="maint-sync-banner"></div>
    <div class="flex-between mb-16" style="gap:12px;flex-wrap:wrap">
      <div>
        <div class="section-sub" style="margin-bottom:4px">Recommended, scheduled, and completed maintenance across the fleet.</div>
        <div style="font-size:12px;color:var(--smoke)">
          <i class="fa-regular fa-calendar-check" style="margin-right:4px"></i>
          Last Scheduled Date: <strong style="color:var(--text)">${fmtDate(overallLastScheduled)}</strong>
        </div>
      </div>
      <button class="btn btn-primary btn-sm" id="new-maint-btn"><i class="fa-solid fa-plus"></i> Schedule Maintenance</button>
    </div>
    <div id="maint-form-slot"></div>
    <div id="maint-queue-slot"></div>
    ${records.length === 0 ? emptyHtml("No maintenance records yet", "Click Schedule Maintenance to plan an intervention.") : ""}
    ${Object.entries(groups).map(([status, rows]) => rows.length ? `
      <div class="card mt-16">
        <div class="card-title">${status} (${rows.length})</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Machine</th><th>Type</th><th>Scheduled</th><th>Last Scheduled</th><th>Cost</th><th>Downtime</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td data-label="Machine">${escHtml(r.machine_name || r.machine_id)}</td>
                  <td data-label="Type">${escHtml(r.maintenance_type)}</td>
                  <td data-label="Scheduled">${fmtDate(r.scheduled_at)}</td>
                  <td data-label="Last Scheduled">${fmtDate(r.last_scheduled_at)}</td>
                  <td data-label="Cost">${fmtMoney(r.cost)}</td>
                  <td data-label="Downtime">${r.downtime_hours || 0}h</td>
                  <td data-label="Status"><span class="pill pill-neutral">${escHtml(r.status)}</span></td>
                  <td data-label="">
                    ${r.status !== "Completed" && r.status !== "Cancelled" ? `<button class="btn btn-secondary btn-sm" data-maint-advance="1" onclick="advanceStatus(${r.id}, '${r.status}')">Advance</button>` : ""}
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>` : "").join("")}
  `;
}

function updateLastScheduledHint(){
  const sel = document.getElementById("mf-machine");
  const hint = document.getElementById("mf-last-scheduled");
  if (!sel || !hint) return;
  const last = getLastScheduledForMachine(sel.value);
  hint.textContent = last ? fmtDate(last) : "No previous scheduled date";
}

function openMaintForm(preselectMachineId = null){
  document.getElementById("maint-form-slot").innerHTML = `
    <div class="card mb-16">
      <div class="card-title">Schedule Maintenance</div>
      <div class="grid grid-2">
        <div class="form-group">
          <label>Machine</label>
          <select class="form-control" id="mf-machine">
            ${MAINT_ASSETS.map(a => `<option value="${escHtml(a.machine_id)}" ${a.machine_id === preselectMachineId ? 'selected' : ''}>${escHtml(a.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label>Maintenance Type</label>
          <input class="form-control" id="mf-type" placeholder="e.g. Bearing inspection">
        </div>
        <div class="form-group">
          <label>Scheduled At</label>
          <input class="form-control" type="datetime-local" id="mf-date">
        </div>
        <div class="form-group">
          <label>Last Scheduled Date</label>
          <div class="form-control" id="mf-last-scheduled" style="display:flex;align-items:center;color:var(--smoke);background:rgba(255,255,255,0.02)">—</div>
        </div>
        <div class="form-group">
          <label>Estimated Cost (₹)</label>
          <input class="form-control" type="number" id="mf-cost" value="5000">
        </div>
        <div class="form-group">
          <label>Estimated Downtime (hours)</label>
          <input class="form-control" type="number" id="mf-downtime" value="2">
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label>Notes</label>
          <input class="form-control" id="mf-notes" placeholder="Optional notes">
        </div>
      </div>
      <button class="btn btn-primary" id="mf-submit">${navigator.onLine ? "Save" : "Queue Offline"}</button>
      <button class="btn btn-secondary" onclick="document.getElementById('maint-form-slot').innerHTML=''">Cancel</button>
    </div>
  `;
  document.getElementById("mf-machine").addEventListener("change", updateLastScheduledHint);
  updateLastScheduledHint();
  document.getElementById("mf-submit").addEventListener("click", submitMaintForm);
  syncMaintOfflineState();
}

function syncMaintOfflineState(){
  const offline = !navigator.onLine;
  const banner = document.getElementById("maint-sync-banner");
  const isSyncing = window.OfflineQueue && window.OfflineQueue.isSyncing();
  if (banner){
    if (isSyncing){
      banner.innerHTML = `<div class="offline-action-notice syncing" role="status"><i class="fa-solid fa-rotate fa-spin"></i><span>Syncing queued maintenance requests...</span></div>`;
    } else if (offline){
      banner.innerHTML = `<div class="offline-action-notice" role="alert"><i class="fa-solid fa-wifi"></i><span>You are offline — requests will be queued in IndexedDB and synced when back online.</span></div>`;
    } else {
      banner.innerHTML = "";
    }
  }
  const submitBtn = document.getElementById("mf-submit");
  if (submitBtn){
    submitBtn.textContent = offline ? "Queue Offline" : "Save";
  }
  document.querySelectorAll("[data-maint-advance]").forEach((btn) => {
    btn.disabled = offline;
  });
}

async function renderQueuedMaintenance(){
  const slot = document.getElementById("maint-queue-slot");
  if (!slot || !window.OfflineQueue) return;
  const items = await window.OfflineQueue.listMaintenance();
  if (!items.length){
    slot.innerHTML = "";
    return;
  }
  slot.innerHTML = `
    <div class="card mb-16" style="border-color:rgba(96,165,250,.55)">
      <div class="card-title"><i class="fa-solid fa-clock-rotate-left"></i> Pending Sync (${items.length})</div>
      <div class="section-sub">Saved offline in IndexedDB — will sync automatically when online.</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Machine</th><th>Type</th><th>Scheduled</th><th>Queued</th><th>Status</th></tr></thead>
          <tbody>
            ${items.map(it => `
              <tr>
                <td data-label="Machine">${escHtml(it.payload.machine_id)}</td>
                <td data-label="Type">${escHtml(it.payload.maintenance_type)}</td>
                <td data-label="Scheduled">${fmtDate(it.payload.scheduled_at)}</td>
                <td data-label="Queued">${fmtDate(it.queued_at)}</td>
                <td data-label="Status"><span class="pill pill-medium">Pending Sync</span></td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function handleMaintSyncEvent(e){
  const d = (e && e.detail) || {};
  const banner = document.getElementById("maint-sync-banner");
  if (d.state === "syncing" && banner){
    banner.innerHTML = `<div class="offline-action-notice syncing" role="status"><i class="fa-solid fa-rotate fa-spin"></i><span>Syncing... (${d.pending} queued)</span></div>`;
  } else if (d.state === "idle" && d.synced > 0){
    showToast(`Synced ${d.synced} queued maintenance request${d.synced > 1 ? "s" : ""}`);
    initMaintenancePage();
  } else {
    syncMaintOfflineState();
    renderQueuedMaintenance();
  }
}

function bindMaintOfflineHandlers(){
  window.removeEventListener("online", syncMaintOfflineState);
  window.removeEventListener("offline", syncMaintOfflineState);
  window.removeEventListener("vigilant:sync-status", handleMaintSyncEvent);
  window.addEventListener("online", syncMaintOfflineState);
  window.addEventListener("offline", syncMaintOfflineState);
  window.addEventListener("vigilant:sync-status", handleMaintSyncEvent);
  syncMaintOfflineState();
}

async function submitMaintForm(){
  const payload = {
    machine_id: document.getElementById("mf-machine").value,
    maintenance_type: document.getElementById("mf-type").value || "General maintenance",
    scheduled_at: document.getElementById("mf-date").value || null,
    cost: parseFloat(document.getElementById("mf-cost").value) || 0,
    downtime_hours: parseFloat(document.getElementById("mf-downtime").value) || 0,
    notes: document.getElementById("mf-notes").value,
    status: "Scheduled",
  };
  if (!navigator.onLine){
    if (window.OfflineQueue){
      try {
        await window.OfflineQueue.enqueueMaintenance(payload);
        showToast("You are offline — saved to sync queue");
        document.getElementById("maint-form-slot").innerHTML = "";
        await renderQueuedMaintenance();
      } catch (err) {
        showToast("You are offline and could not queue request: " + err.message, "error");
      }
    } else {
      showToast("You are offline — maintenance scheduling requires a connection.", "error");
    }
    return;
  }
  try {
    await Api.createMaintenance(payload);
    showToast("Maintenance scheduled");
    initMaintenancePage();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function advanceStatus(id, current){
  if (!navigator.onLine){
    showToast("You are offline — status updates require a connection.", "error");
    return;
  }
  const flow = { Recommended: "Scheduled", Scheduled: "In Progress", "In Progress": "Completed" };
  const next = flow[current];
  if (!next) return;
  try {
    await Api.updateMaintenance(id, { status: next, completed_at: next === "Completed" ? new Date().toISOString() : null });
    showToast(`Marked as ${next}`);
    initMaintenancePage();
  } catch (err) {
    showToast(err.message, "error");
  }
}
