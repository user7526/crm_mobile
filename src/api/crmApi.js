import { authFetch, withViewAs } from './auth';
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
export async function getContact(contactId) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/contacts/${contactId}`, NO_STORE);
  return asJson(res);
}

// Party-agnostic partial update (only the fields sent are changed).
export async function updateContact(contactId, body) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/contacts/${contactId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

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
export async function getPartyMap(includeInactive = false, eventId = null) {
  const res = await authFetch(`${API_BASE_URL}/api/crm/party-map?include_inactive=${includeInactive}${eventId ? `&event_id=${eventId}` : ''}`, NO_STORE);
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


// Logos (2026-12-31). The image itself is served at logoUrl() (cookie-authenticated <img> request).
export function logoUrl(partyId, logoId, size = 'thumb') {
  return withViewAs(`${API_BASE_URL}/api/crm/parties/${partyId}/logo?size=${size}&v=${logoId || 0}`);
}

export async function uploadPartyLogo(partyId, blob, { mode = 'keep_existing', sourceKind = 'business_card', contactId, representedBrand = false, notes } = {}) {
  const fd = new FormData();
  fd.append('file', blob, 'logo.png');
  fd.append('mode', mode);
  fd.append('source_kind', sourceKind);
  if (contactId) fd.append('contact_id', String(contactId));
  fd.append('represented_brand', representedBrand ? 'true' : 'false');
  if (notes) fd.append('notes', notes);
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/logos`, { method: 'POST', body: fd });
  return asJson(res);
}

// Retained business cards (2026-12-31, migrations 338/339). A card is a historical observation: new cards are ADDED, never replace older ones.
export async function retainCardImage(front, { back, contactId, partyId, eventName, eventPartyId, metPersonally, linkCompany, linkContact, metOn, observedPrecision, snapshot, corners } = {}) {
  const fd = new FormData();
  fd.append('file', front);
  if (back) fd.append('back', back);
  if (contactId) fd.append('contact_id', String(contactId));
  if (partyId) fd.append('party_id', String(partyId));
  if (eventName) fd.append('event_name', eventName);
  if (eventPartyId) fd.append('event_party_id', String(eventPartyId));
  if (metPersonally) fd.append('met_personally', 'true');   // explicit confirmation only; a card never implies a meeting
  if (linkCompany === false) fd.append('link_company', 'false');
  if (linkContact === false) fd.append('link_contact', 'false');
  if (metOn) fd.append('met_on', metOn);
  if (observedPrecision && !metOn) fd.append('observed_precision', observedPrecision);   // event | unknown: the exact day is not known (never substituted by today)
  if (corners) fd.append('corners', JSON.stringify(corners));   // server straightens the stored card (original kept)
  if (snapshot) fd.append('snapshot', JSON.stringify(snapshot));
  const res = await authFetch(`${API_BASE_URL}/api/crm/business-card/retain`, { method: 'POST', body: fd });
  return asJson(res);
}

export async function getContactCards(contactId) {
  return asJson(await authFetch(`${API_BASE_URL}/api/crm/contacts/${contactId}/business-cards`, NO_STORE));
}

export async function getPartyCards(partyId) {
  return asJson(await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/business-cards`, NO_STORE));
}

export async function getCardCounts({ partyIds = [], contactIds = [] } = {}) {
  const qs = new URLSearchParams();
  if (partyIds.length) qs.set('party_ids', partyIds.join(','));
  if (contactIds.length) qs.set('contact_ids', contactIds.join(','));
  return asJson(await authFetch(`${API_BASE_URL}/api/crm/business-card-counts?${qs}`, NO_STORE));
}

/** `path` is the server-relative front_url/back_url from the card list; size = preview | full (the original upload). */
export function cardImageUrl(path, size = 'full') {
  return withViewAs(`${API_BASE_URL}${path}${size === 'preview' ? '?size=preview' : ''}`);
}

// Events (2026-12-31, migration 340): Event parties, company/contact participation, navigation both ways.
export async function listEvents(q = '') { return asJson(await authFetch(`${API_BASE_URL}/api/crm/events?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}`, NO_STORE)); }
export async function getEvent(id) { return asJson(await authFetch(`${API_BASE_URL}/api/crm/events/${id}`, NO_STORE)); }
export async function getPartyEvents(partyId) { return asJson(await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/events`, NO_STORE)); }
export async function getContactEvents(contactId) { return asJson(await authFetch(`${API_BASE_URL}/api/crm/contacts/${contactId}/events`, NO_STORE)); }
export async function eventSetMet(eventId, contactId, met) {
  return asJson(await authFetch(`${API_BASE_URL}/api/crm/events/${eventId}/contacts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact_id: contactId, met_personally: met }) }));
}
/** Associate without a card photo: contact (represented company recorded), company (role unknown unless given), both idempotent. met = explicit confirmation only. */
export async function eventAssociate(eventId, { contactId, partyId, met, linkCompany = true, linkContact = true, title, observedOn, observedPrecision }) {
  const out = {};
  const post = async (path, body) => asJson(await authFetch(`${API_BASE_URL}/api/crm/events/${eventId}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  if (linkCompany && partyId) out.company = await post('participants', { party_id: partyId, roles: ['unknown'], confidence: 'likely', observed_on: observedOn, observed_precision: observedOn ? undefined : observedPrecision, source_kind: 'business_card_scan' });
  if (linkContact && contactId) out.contact = await post('contacts', { contact_id: contactId, represented_party_id: partyId || null, title_at_event: title || null, kinds: ['card_obtained'], met_personally: met ? true : null, observed_on: observedOn, observed_precision: observedOn ? undefined : observedPrecision, source_kind: 'business_card_scan' });
  return out;
}

// ---- 2026-12-31 account-first CRM (migrations 346/347): admin-only management endpoints (app/routes/crm_party_ops.py) ----
async function postJson(path, body) {
  const res = await authFetch(`${API_BASE_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.detail && (data.detail.message || data.detail)) || res.statusText);
  return data;
}
export async function getAccountView(partyId, locationId) {
  const q = locationId ? `?location_id=${locationId}` : '';
  const res = await authFetch(`${API_BASE_URL}/api/crm/parties/${partyId}/account-view${q}`, NO_STORE);
  return asJson(res);
}
export const previewLocationLink = (body) => postJson('/api/crm/party-ops/location-preview', body);
export const commitLocationLink = (body) => postJson('/api/crm/party-ops/location-link', body);
export const previewScope = (body) => postJson('/api/crm/party-ops/scope-preview', body);
export const commitScope = (body) => postJson('/api/crm/party-ops/scope-assign', body);
