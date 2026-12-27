export const MACHINES = ['PACK-01', 'PACK-02', 'PACK-03'];

export const CAUSES = [
  'ฟิล์ม/วัสดุติด',
  'ปรับตั้งเครื่อง',
  'ทำความสะอาด',
  'อื่นๆ',
];

export const UNKNOWN_CAUSE = 'ไม่ระบุ';

// Band 1 is bottom, Band 6 is top
export const BAND_DEFINITIONS = [
  { band: 6, zone: 'H', label: 'แถบ 6 (บน)', zoneLabel: 'โซนบน (H)' },
  { band: 5, zone: 'H', label: 'แถบ 5 (บน)', zoneLabel: 'โซนบน (H)' },
  { band: 4, zone: 'M', label: 'แถบ 4 (กลาง)', zoneLabel: 'โซนกลาง (M)' },
  { band: 3, zone: 'M', label: 'แถบ 3 (กลาง)', zoneLabel: 'โซนกลาง (M)' },
  { band: 2, zone: 'L', label: 'แถบ 2 (ล่าง)', zoneLabel: 'โซนล่าง (L)' },
  { band: 1, zone: 'L', label: 'แถบ 1 (ล่าง)', zoneLabel: 'โซนล่าง (L)' },
];

export function bandToZone(bandNumber) {
  if (bandNumber <= 2) return 'L';
  if (bandNumber <= 4) return 'M';
  return 'H';
}

export const DEFAULT_THRESHOLDS = {
  hueLowMax: 15,
  hueHighMin: 345,
  satMin: 0.5,
  valMin: 0.4,
  baselineRatio: 0.4,
  minBaselineRed: 0.015,
};

export const DEBOUNCE_CLEAR_MS = 300;
export const CAUSE_TIMEOUT_MS = 10000;
export const CALIBRATION_DURATION_MS = 1500;
