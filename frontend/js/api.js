/* api.js — all backend communication lives here, kept separate from UI logic. */
const API_BASE = "/api";

function getToken(){ return localStorage.getItem("lsm_token"); }
function getUser(){
  try { return JSON.parse(localStorage.getItem("lsm_user") || "null"); }
  catch(e){ return null; }
}
function setSession(token, user){
  localStorage.setItem("lsm_token", token);
  localStorage.setItem("lsm_user", JSON.stringify(user));
}
function clearSession(){
  localStorage.removeItem("lsm_token");
  localStorage.removeItem("lsm_user");
  if (window.VigilantPWA && typeof window.VigilantPWA.clearApiCache === "function") {
    window.VigilantPWA.clearApiCache();
  }
  if (window.OfflineQueue && typeof window.OfflineQueue.clearAll === "function") {
    window.OfflineQueue.clearAll();
  }
}

async function apiRequest(path, { method = "GET", body = null, isForm = false, silentAuthFail = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers["Authorization"] = "Bearer " + token;
  if (!isForm && body) headers["Content-Type"] = "application/json";

  let resp;
  try {
    resp = await fetch(API_BASE + path, {
      method,
      headers,
      body: isForm ? body : (body ? JSON.stringify(body) : undefined),
    });
  } catch (networkErr) {
    throw new Error("Network error — could not reach the server. Please check your connection.");
  }

  if (resp.status === 401 && path !== "/auth/login") {
    if (!silentAuthFail) {
      clearSession();
      if (!window.location.pathname.endsWith("login.html")) {
        window.location.href = "login.html";
      }
    }
    throw new Error("Session expired. Please log in again.");
  }

  let data = null;
  try { data = await resp.json(); } catch (e) { /* empty body */ }

  if (!resp.ok) {
    const detail = (data && data.detail) ? data.detail : `Request failed (${resp.status})`;
    throw new Error(detail);
  }
  return data;
}

const Api = {
  login: (email, password) => apiRequest("/auth/login", { method: "POST", body: { email, password } }),
  register: (name, email, password) => apiRequest("/auth/register", { method: "POST", body: { name, email, password } }),
  registrationStatus: () => apiRequest("/auth/registration-status"),
  forgotPassword: (email) => apiRequest("/auth/forgot-password", { method: "POST", body: { email } }),
  dashboard: (machineId = null) => apiRequest(machineId ? `/dashboard?machine_id=${encodeURIComponent(machineId)}` : "/dashboard"),
  assets: () => apiRequest("/assets"),
  asset: (id) => apiRequest(`/assets/${encodeURIComponent(id)}`),
  assetReadings: (id, limit=200) => apiRequest(`/assets/${encodeURIComponent(id)}/readings?limit=${limit}`),
  assetAnalysis: (id) => apiRequest(`/assets/${encodeURIComponent(id)}/analysis`),
  createAsset: (payload) => apiRequest("/assets", { method: "POST", body: payload }),
  uploadCsv: (formData) => apiRequest("/data/upload", { method: "POST", body: formData, isForm: true }),
  predictions: () => apiRequest("/predictions"),
  predictionHistory: (machineId) => apiRequest(`/predictions/${encodeURIComponent(machineId)}/history`),
  interventionWindows: () => apiRequest("/intervention-windows"),
  maintenance: () => apiRequest("/maintenance"),
  createMaintenance: (payload) => apiRequest("/maintenance", { method: "POST", body: payload }),
  updateMaintenance: (id, payload) => apiRequest(`/maintenance/${id}`, { method: "PATCH", body: payload }),
  alerts: (opts = {}) => apiRequest("/alerts", opts),
  markAlertRead: (id) => apiRequest(`/alerts/${id}/read`, { method: "PATCH" }),
  analytics: () => apiRequest("/analytics"),
  runSimulation: (payload) => apiRequest("/simulation/run", { method: "POST", body: payload }),
  getThresholds: (machineId) => apiRequest(`/settings/thresholds/${encodeURIComponent(machineId)}`),
  updateThresholds: (machineId, payload) => apiRequest(`/settings/thresholds/${encodeURIComponent(machineId)}`, { method: "PATCH", body: payload }),
  getCosts: (machineId) => apiRequest(`/settings/costs/${encodeURIComponent(machineId)}`),
  updateCosts: (machineId, payload) => apiRequest(`/settings/costs/${encodeURIComponent(machineId)}`, { method: "PATCH", body: payload }),
  getUserProfile: () => apiRequest("/settings/user"),
  updateUserProfile: (payload) => apiRequest("/settings/user", { method: "PATCH", body: payload }),
  deleteAccount: () => apiRequest("/settings/user", { method: "DELETE" }),
};
