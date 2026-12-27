import { CAUSES, MACHINES, UNKNOWN_CAUSE } from './constants.js';
import { getHourBangkok } from './formatters.js';

const BEFORE_HOURLY = [
  3, 3, 3, 3, 5, 5, 8, 10, 12, 13, 14, 12,
  6, 14, 42, 48, 36, 20, 14, 12, 9, 7, 8, 5,
];

function buildAfterHourly() {
  const reduced = BEFORE_HOURLY.map((val, hour) =>
    hour >= 14 && hour <= 16 ? val * 0.6 : val
  );
  const sumReduced = reduced.reduce((acc, v) => acc + v, 0);
  const targetTotal = 168;
  const exact = reduced.map((v) => (v / sumReduced) * targetTotal);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = targetTotal - floored.reduce((acc, v) => acc + v, 0);

  const fractions = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[fractions[i].idx] += 1;
  }
  return floored;
}

export const MOCK_BEFORE_DATA = {
  id: 'before',
  label: 'ก่อนใช้มาตรการ',
  isMock: true,
  totalEvents: 312,
  downtimeLabel: '9.5 ชม./เดือน',
  downtimeSublabel: 'เครื่องหยุดต่อเดือน (สมมติ)',
  machines: [
    { name: 'PACK-01', count: 48 },
    { name: 'PACK-02', count: 205 },
    { name: 'PACK-03', count: 59 },
  ],
  causes: [
    { name: 'ฟิล์ม/วัสดุติด', count: 212 },
    { name: 'ปรับตั้งเครื่อง', count: 47 },
    { name: 'ทำความสะอาด', count: 37 },
    { name: 'อื่นๆ', count: 16 },
  ],
  zones: [
    { name: 'L', label: 'โซนล่าง (L)', count: 140 },
    { name: 'M', label: 'โซนกลาง (M)', count: 118 },
    { name: 'H', label: 'โซนบน (H)', count: 54 },
  ],
  hourly: BEFORE_HOURLY,
};

export const MOCK_AFTER_DATA = {
  id: 'after',
  label: 'หลังใช้มาตรการ',
  isMock: true,
  totalEvents: 168,
  downtimeLabel: '3.2 ชม./เดือน',
  downtimeSublabel: 'เครื่องหยุดต่อเดือน (สมมติ)',
  machines: [
    { name: 'PACK-01', count: 48 },
    { name: 'PACK-02', count: 61 },
    { name: 'PACK-03', count: 59 },
  ],
  causes: [
    { name: 'ฟิล์ม/วัสดุติด', count: 52 },
    { name: 'ปรับตั้งเครื่อง', count: 52 },
    { name: 'ทำความสะอาด', count: 44 },
    { name: 'อื่นๆ', count: 20 },
  ],
  zones: [
    { name: 'L', label: 'โซนล่าง (L)', count: 75 },
    { name: 'M', label: 'โซนกลาง (M)', count: 63 },
    { name: 'H', label: 'โซนบน (H)', count: 30 },
  ],
  hourly: buildAfterHourly(),
};

export function buildScanDashboardData(events) {
  const totalEvents = events.length;
  const machineCounts = Object.fromEntries(MACHINES.map((m) => [m, 0]));
  const causeCounts = Object.fromEntries(
    [...CAUSES, UNKNOWN_CAUSE].map((c) => [c, 0])
  );
  const zoneCounts = { L: 0, M: 0, H: 0 };
  const hourly = new Array(24).fill(0);
  let totalDurationSec = 0;

  for (const evt of events) {
    if (machineCounts[evt.machine] !== undefined) {
      machineCounts[evt.machine] += 1;
    } else {
      machineCounts[evt.machine] = 1;
    }

    const causeKey = evt.cause || UNKNOWN_CAUSE;
    causeCounts[causeKey] = (causeCounts[causeKey] || 0) + 1;

    if (Array.isArray(evt.zones)) {
      for (const z of evt.zones) {
        if (zoneCounts[z] !== undefined) zoneCounts[z] += 1;
      }
    }

    const ms = evt.startTimeMs || Date.parse(evt.timestamp);
    if (!Number.isNaN(ms)) {
      const hour = getHourBangkok(ms);
      hourly[hour] += 1;
    }

    totalDurationSec += Number(evt.duration) || 0;
  }

  const causesList = Object.entries(causeCounts)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const downtimeLabel =
    totalDurationSec >= 60
      ? `${(totalDurationSec / 60).toFixed(1)} นาที`
      : `${totalDurationSec.toFixed(1)} วินาที`;

  return {
    id: 'scan',
    label: 'ข้อมูลจากการสแกนของคุณ',
    isMock: false,
    totalEvents,
    downtimeLabel,
    downtimeSublabel: 'เวลาตัดแสงรวม',
    machines: MACHINES.map((name) => ({
      name,
      count: machineCounts[name] || 0,
    })),
    causes: causesList,
    zones: [
      { name: 'L', label: 'โซนล่าง (L)', count: zoneCounts.L },
      { name: 'M', label: 'โซนกลาง (M)', count: zoneCounts.M },
      { name: 'H', label: 'โซนบน (H)', count: zoneCounts.H },
    ],
    hourly,
  };
}

export function generateDashboardInsights(data) {
  if (!data || data.totalEvents === 0) {
    return [
      'ยังไม่มีข้อมูลเหตุการณ์จากการสแกนจริง ลองไปที่หน้า "สแกน" เพื่อปรับเทียบแสงสีแดงหรือใช้โหมดทดสอบเพื่อสร้างเหตุการณ์แรก',
    ];
  }

  const topMachine = [...data.machines].sort((a, b) => b.count - a.count)[0];
  const topMachinePct = Math.round((topMachine.count / data.totalEvents) * 100);

  const topCause = data.causes[0];
  const topCausePct = topCause
    ? Math.round((topCause.count / data.totalEvents) * 100)
    : 0;

  let peakHour = 0;
  let peakVal = -1;
  data.hourly.forEach((v, h) => {
    if (v > peakVal) {
      peakVal = v;
      peakHour = h;
    }
  });
  const peakHourStr = `${String(peakHour).padStart(2, '0')}:00–${String(
    (peakHour + 1) % 24
  ).padStart(2, '0')}:00 น.`;

  const topZone = [...data.zones].sort((a, b) => b.count - a.count)[0];

  const insights = [];
  insights.push(
    `เครื่อง ${topMachine.name} เกิดเหตุการณ์ตัดแสงสูงสุด (${topMachine.count} ครั้ง หรือ ${topMachinePct}% ของทั้งหมด)`
  );
  if (topCause) {
    insights.push(
      `สาเหตุหลักอันดับ 1 คือ "${topCause.name}" (${topCause.count} ครั้ง, ${topCausePct}%) และพบการตัดแสงบ่อยสุดใน${topZone.label}`
    );
  }
  if (peakVal > 0) {
    insights.push(
      `ช่วงเวลาที่มีการตัดแสงหนาแน่นที่สุดคือ ${peakHourStr} (${peakVal} ครั้ง)`
    );
  }

  return insights;
}
