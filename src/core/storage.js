import { DEFAULT_THRESHOLDS, MACHINES } from './constants.js';

const EVENTS_KEY = 'slcs_events_v1';
const SETTINGS_KEY = 'slcs_settings_v1';
const QUEUE_KEY = 'slcs_sync_queue_v1';

export const DEFAULT_SETTINGS = {
  machine: MACHINES[0],
  thresholds: { ...DEFAULT_THRESHOLDS },
  appsScriptUrl: '',
};

export function loadEvents() {
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveEvents(events) {
  try {
    localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, thresholds: { ...DEFAULT_THRESHOLDS } };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      thresholds: {
        ...DEFAULT_THRESHOLDS,
        ...(parsed.thresholds || {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, thresholds: { ...DEFAULT_THRESHOLDS } };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadSyncQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage errors
  }
}

export function eventToAppsScriptPayload(event) {
  return {
    machine: event.machine,
    time: event.timestamp,
    duration: event.duration,
    zones: Array.isArray(event.zones) ? event.zones.join(',') : String(event.zones || ''),
    cause: event.cause,
  };
}

/**
 * Sends a single payload to Google Apps Script.
 * Treats HTTP 200-299, 302, or opaqueredirect as success (no retry).
 */
export async function postToAppsScript(url, payload) {
  if (!url || !url.trim()) return { ok: true, skipped: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }

  try {
    const res = await fetch(url.trim(), {
      method: 'POST',
      mode: 'cors',
      redirect: 'manual',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (
      res.type === 'opaqueredirect' ||
      res.status === 302 ||
      (res.status >= 200 && res.status < 300)
    ) {
      return { ok: true };
    }
    return { ok: false, reason: `HTTP ${res.status}` };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

export async function flushSyncQueue(url) {
  if (!url || !url.trim()) return { sent: 0, remaining: loadSyncQueue().length };
  const queue = loadSyncQueue();
  if (queue.length === 0) return { sent: 0, remaining: 0 };

  const remaining = [];
  let sent = 0;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const result = await postToAppsScript(url, item);
    if (result.ok) {
      sent += 1;
    } else {
      remaining.push(...queue.slice(i));
      break;
    }
  }

  saveSyncQueue(remaining);
  return { sent, remaining: remaining.length };
}

export function exportEventsToCsv(events) {
  const headers = [
    'id',
    'วันเวลา',
    'กะ',
    'เครื่อง',
    'ระยะเวลา(วินาที)',
    'โซนที่ถูกตัด',
    'สาเหตุ',
  ];

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = events.map((e) => [
    e.id,
    e.timestamp,
    e.shift,
    e.machine,
    e.duration,
    Array.isArray(e.zones) ? e.zones.join('/') : e.zones,
    e.cause,
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `light-curtain-events-${dateTag}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
