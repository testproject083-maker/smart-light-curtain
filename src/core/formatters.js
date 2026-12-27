const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function getBangkokDateParts(ms) {
  const d = new Date(ms + BANGKOK_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Formats epoch milliseconds into ISO 8601 with +07:00 timezone offset.
 * Example: 2026-12-27T11:28:00+07:00
 */
export function formatIsoBangkok(ms) {
  const p = getBangkokDateParts(ms);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}+07:00`;
}

/**
 * Formats epoch milliseconds into readable Thai date/time in Asia/Bangkok.
 */
export function formatDisplayDateTime(ms) {
  const p = getBangkokDateParts(ms);
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year} ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

/**
 * Returns shift name in Thai based on Bangkok local hour:
 * เช้า: 06:00 - 13:59
 * บ่าย: 14:00 - 21:59
 * ดึก: 22:00 - 05:59
 */
export function getShiftBangkok(ms) {
  const { hour } = getBangkokDateParts(ms);
  if (hour >= 6 && hour < 14) return 'เช้า';
  if (hour >= 14 && hour < 22) return 'บ่าย';
  return 'ดึก';
}

export function getHourBangkok(ms) {
  return getBangkokDateParts(ms).hour;
}

/**
 * Orders zones canonically as L, M, H.
 */
export function sortZones(zonesIterable) {
  const order = { L: 0, M: 1, H: 2 };
  return Array.from(new Set(zonesIterable)).sort((a, b) => order[a] - order[b]);
}
