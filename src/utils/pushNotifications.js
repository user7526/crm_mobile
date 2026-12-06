import { getPushPublicKey, subscribePush, unsubscribePush } from '../api/pushApi';

// Web Push wiring for AIW Tasks alert/due notifications
// (AI_WATCH_DEPLOYMENT_PLAN.md D4, migration 247). Mirrors
// ai_ui_react/src/utils/pushNotifications.js -- separate file (not a shared
// package) since this is a separate Vite app with its own public/sw.js and
// its own PushManager subscription per origin.

export function isPushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function detectPlatformLabel() {
  return 'Mobile';
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

let swRegistrationPromise = null;

export function registerServiceWorker() {
  if (!isPushSupported()) return Promise.resolve(null);
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker.register('/sw.js').catch((e) => {
      swRegistrationPromise = null;
      throw e;
    });
  }
  return swRegistrationPromise;
}

export async function getExistingSubscription() {
  if (!isPushSupported()) return null;
  const reg = await registerServiceWorker();
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function subscribeToPush() {
  if (!isPushSupported()) throw new Error('Push notifications are not supported on this device/browser.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notification permission was not granted.');

  const reg = await registerServiceWorker();
  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    const { public_key: publicKey } = await getPushPublicKey();
    if (!publicKey) throw new Error('Push is not configured on the server yet.');
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  const json = subscription.toJSON();
  await subscribePush({ endpoint: json.endpoint, keys: json.keys, platform_label: detectPlatformLabel() });
  return subscription;
}

export async function unsubscribeFromPush() {
  const subscription = await getExistingSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  await unsubscribePush(endpoint);
}
