import { authFetch } from './auth';
import { API_BASE_URL } from '../config';
import { apiErrorMessage } from './crmApi';

// Web Push subscription management (AI_WATCH_DEPLOYMENT_PLAN.md D4,
// migration 247) -- mirrors ai_ui_react's src/services/pushApi.js. Uses the
// same borrowed AIW session as every other call in this app (authFetch).

async function asJson(res) {
  const data = await res.json();
  if (!res.ok) throw new Error(apiErrorMessage(data));
  return data;
}

export async function getPushPublicKey() {
  const res = await authFetch(`${API_BASE_URL}/api/push/public-key`);
  return asJson(res);
}

export async function subscribePush(body) {
  const res = await authFetch(`${API_BASE_URL}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}

export async function unsubscribePush(endpoint) {
  const res = await authFetch(`${API_BASE_URL}/api/push/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  return asJson(res);
}

export async function sendTestPush() {
  const res = await authFetch(`${API_BASE_URL}/api/push/test`, { method: 'POST' });
  return asJson(res);
}

export async function updateProfile(body) {
  const res = await authFetch(`${API_BASE_URL}/api/users/profile`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return asJson(res);
}
