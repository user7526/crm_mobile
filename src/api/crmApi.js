import { authFetch } from './auth';
import { API_BASE_URL } from '../config';

/** CRM GETs must not use cached responses (mirrors ai_ui_react's CRM pages). */
const NO_STORE = { cache: 'no-store' };

export function apiErrorMessage(data) {
  if (!data) return 'Request failed';
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail.map((d) => (typeof d === 'string' ? d : d.msg || JSON.stringify(d))).join('; ');
  }
  return 'Request failed';
}

async function asJson(res) {
  const data = await res.json();
  if (!res.ok) throw new Error(apiErrorMessage(data));
  return data;
}

export async function listParties(params = {}) {
  const qs = new URLSearchParams(params);
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties?${qs}`, NO_STORE);
  return asJson(res);
}

export async function getParty(partyId) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}`, NO_STORE);
  return asJson(res);
}

export async function listContacts(params = {}) {
  const qs = new URLSearchParams(params);
  const res = await authFetch(`${API_BASE_URL}/api/crm/contacts?${qs}`, NO_STORE);
  return asJson(res);
}

export async function listTasks(params = {}) {
  const qs = new URLSearchParams(params);
  const res = await authFetch(`${API_BASE_URL}/api/crm/tasks?${qs}`, NO_STORE);
  return asJson(res);
}

export async function listAssignmentUsers() {
  const res = await authFetch(`${API_BASE_URL}/api/crm/users-for-assignment`, NO_STORE);
  return asJson(res);
}

export async function createActivity(partyId, body) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

// AI-A task #471 (2026-11-07): mirrors ai_ui_react's CrmParties.js addContact
// -- POST /api/crm/parties/{id}/contacts -- there was previously no way to
// add a contact from mobile at all (PartyDetail.jsx's Contacts tab only
// listed existing contacts).
export async function createContact(partyId, body) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

// Business-card reader (2026-12-18): upload a card photo -> extracted fields + ranked party candidates + possible duplicates.
export async function extractBusinessCard(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await authFetch(`${API_BASE_URL}/api/crm/business-card/extract`, { method: 'POST', body: fd });
  return asJson(res);
}

// Party-less contact (crm_contact.party_id is nullable) -- the "save without a party" fallback in the card popup.
export async function createStandaloneContact(body) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

export async function patchActivity(partyId, activityId, body) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/activities/${activityId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

export async function getChatGptImportFormatInstructions() {
  const res = await authFetch(`${API_BASE_URL}/api/crm/import/chatgpt/format-instructions`, NO_STORE);
  return asJson(res);
}

export async function previewChatGptImport(csvText) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/import/chatgpt/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csv_text: csvText }),
  });
  return asJson(res);
}

export async function commitChatGptImport(csvText, rowOverrides = []) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/import/chatgpt/commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csv_text: csvText, row_overrides: rowOverrides }),
  });
  return asJson(res);
}

// --- Bakken Watch (AI-A task #400, 2026-10-23) -- mirrors
// ai_ui_react/src/pages/CrmBakkenWatch.js's API calls one-for-one. ---

export async function listAiProposals(showAllStatuses = false) {
  const qs = showAllStatuses ? '' : '?status=pending';
  const res = await authFetch(`${API_BASE_URL}/api/crm/ai-proposals${qs}`, NO_STORE);
  return asJson(res);
}

export async function approveAiProposal(id) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/ai-proposals/${id}/approve`, { method: 'POST' });
  return asJson(res);
}

export async function rejectAiProposal(id, reason) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/ai-proposals/${id}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason || null }),
  });
  return asJson(res);
}

export async function updateAiProposal(id, toolArgs) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/ai-proposals/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tool_args: toolArgs }),
  });
  return asJson(res);
}

export async function listReferenceMaterials(params = {}) {
  const qs = new URLSearchParams(params);
  const res = await authFetch(`${API_BASE_URL}/api/crm/reference-materials?${qs}`, NO_STORE);
  return asJson(res);
}

export async function getBakkenWatchCandidates(runId) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/bakken-watch/candidates/${runId}`, NO_STORE);
  return asJson(res);
}

// --- Graphical pages (2026-12-30): same read-only endpoints the desktop map pages use. ---
export async function getPartyMap(includeInactive = false) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/party-map?include_inactive=${includeInactive}`, NO_STORE);
  return asJson(res);
}

export async function getTerritoryMap() {
  const res = await authFetch(`${API_BASE_URL}/api/crm/territory-map`, NO_STORE);
  return asJson(res);
}

export async function getRelationshipMap(partyId, { includeHistorical = false, depth = 2, secondLimit = 6, includeContacts = false } = {}) {
  const url = `${API_BASE_URL}/api/crm/parties/${partyId}/relationship-map?include_historical=${includeHistorical}&depth=${depth}&second_limit=${secondLimit}&include_contacts=${includeContacts}`;
  const res = await authFetch(url, NO_STORE);
  return asJson(res);
}

