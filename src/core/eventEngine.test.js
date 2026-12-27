import { describe, expect, it } from 'vitest';
import { LightCurtainEventEngine } from './eventEngine.js';
import { UNKNOWN_CAUSE } from './constants.js';
import { formatIsoBangkok, getShiftBangkok } from './formatters.js';
import { isRedHsv, rgbToHsv } from './hsvRedDetector.js';
import { MOCK_AFTER_DATA, MOCK_BEFORE_DATA } from './mockData.js';

const ALL_RECEIVING = [true, true, true, true, true, true];

describe('LightCurtainEventEngine', () => {
  it('does not record events when uncalibrated', () => {
    const saved = [];
    const engine = new LightCurtainEventEngine({
      onEventSaved: (e) => saved.push(e),
    });

    engine.processBands([false, true, true, true, true, true], 1000);
    engine.processBands(ALL_RECEIVING, 2000);
    engine.tick(15000);

    expect(saved).toHaveLength(0);
  });

  it('counts 3 flickers within 0.4s (<300ms clear gaps) as 1 event and accumulates all interrupted zones', () => {
    const saved = [];
    const pending = [];
    const engine = new LightCurtainEventEngine({
      machine: 'PACK-02',
      onEventSaved: (e) => saved.push(e),
      onPendingCause: (p) => pending.push(p),
    });
    engine.setCalibrated(true);

    // Flicker 1: Band 1 (L) interrupted at t=1000..1080
    engine.processBands([false, true, true, true, true, true], 1000);
    engine.processBands(ALL_RECEIVING, 1080);

    // Clear for 100ms (< 300ms debounce)
    engine.processBands(ALL_RECEIVING, 1180);

    // Flicker 2: Band 3 (M) interrupted at t=1190..1260
    engine.processBands([true, true, false, true, true, true], 1190);
    engine.processBands(ALL_RECEIVING, 1260);

    // Clear for 110ms (< 300ms debounce)
    engine.processBands(ALL_RECEIVING, 1370);

    // Flicker 3: Band 6 (H) interrupted at t=1380..1400
    engine.processBands([true, true, true, true, true, false], 1380);
    engine.processBands(ALL_RECEIVING, 1400);

    // Still not ended until 300ms continuous clear
    engine.processBands(ALL_RECEIVING, 1650);
    expect(pending).toHaveLength(0);

    // At t=1700 (>= 300ms clear since 1400), event ends and enters pending cause
    engine.processBands(ALL_RECEIVING, 1700);
    expect(pending).toHaveLength(1);
    expect(saved).toHaveLength(0);

    // Select cause
    engine.selectCause('ฟิล์ม/วัสดุติด', 1800);
    expect(saved).toHaveLength(1);
    expect(saved[0].machine).toBe('PACK-02');
    expect(saved[0].zones).toEqual(['L', 'M', 'H']);
    // Duration = startTime (1000) to lastInterruptedTime (1380) = 0.38s
    expect(saved[0].duration).toBe(0.38);
    expect(saved[0].cause).toBe('ฟิล์ม/วัสดุติด');
  });

  it('auto-saves as "ไม่ระบุ" after 10 seconds if no cause is selected', () => {
    const saved = [];
    const engine = new LightCurtainEventEngine({
      onEventSaved: (e) => saved.push(e),
    });
    engine.setCalibrated(true);

    engine.processBands([false, true, true, true, true, true], 1000);
    engine.processBands([false, true, true, true, true, true], 2000);
    engine.processBands(ALL_RECEIVING, 2000);
    // Ends at t=2300
    engine.processBands(ALL_RECEIVING, 2300);
    expect(saved).toHaveLength(0);

    // Before 10s (t=12299)
    engine.tick(12299);
    expect(saved).toHaveLength(0);

    // At 10s (t=12300)
    engine.tick(12300);
    expect(saved).toHaveLength(1);
    expect(saved[0].cause).toBe(UNKNOWN_CAUSE);
    expect(saved[0].duration).toBe(1);
  });

  it('saves previous pending event as "ไม่ระบุ" if a new event starts before cause is chosen', () => {
    const saved = [];
    const engine = new LightCurtainEventEngine({
      onEventSaved: (e) => saved.push(e),
    });
    engine.setCalibrated(true);

    // Event 1: 1000..1500, ends at 1800
    engine.processBands([false, true, true, true, true, true], 1000);
    engine.processBands([false, true, true, true, true, true], 1500);
    engine.processBands(ALL_RECEIVING, 1500);
    engine.processBands(ALL_RECEIVING, 1800);
    expect(saved).toHaveLength(0);

    // Event 2 starts at t=3000 before user selects cause for Event 1
    engine.processBands([true, true, false, true, true, true], 3000);
    expect(saved).toHaveLength(1);
    expect(saved[0].cause).toBe(UNKNOWN_CAUSE);
    expect(saved[0].zones).toEqual(['L']);

    // Finish Event 2 and select cause
    engine.processBands([true, true, false, true, true, true], 3500);
    engine.processBands(ALL_RECEIVING, 3500);
    engine.processBands(ALL_RECEIVING, 3800);
    engine.selectCause('ปรับตั้งเครื่อง', 4000);

    expect(saved).toHaveLength(2);
    expect(saved[1].cause).toBe('ปรับตั้งเครื่อง');
    expect(saved[1].zones).toEqual(['M']);
  });

  it('allows selecting cause while beam is still interrupted and saves immediately on clear', () => {
    const saved = [];
    const engine = new LightCurtainEventEngine({
      onEventSaved: (e) => saved.push(e),
    });
    engine.setCalibrated(true);

    engine.processBands([false, true, true, true, true, true], 1000);
    const res = engine.selectCause('ทำความสะอาด', 1200);
    expect(res.status).toBe('assigned_active');

    engine.processBands([false, true, true, true, true, true], 2000);
    engine.processBands(ALL_RECEIVING, 2000);
    engine.processBands(ALL_RECEIVING, 2300);

    expect(saved).toHaveLength(1);
    expect(saved[0].cause).toBe('ทำความสะอาด');
    expect(saved[0].duration).toBe(1);
  });
});

describe('HSV & Formatters & MockData', () => {
  it('detects red pixels in HSV correctly', () => {
    const pureRed = rgbToHsv(240, 20, 20);
    expect(isRedHsv(pureRed.h, pureRed.s, pureRed.v)).toBe(true);

    const green = rgbToHsv(20, 220, 40);
    expect(isRedHsv(green.h, green.s, green.v)).toBe(false);

    const dimRed = rgbToHsv(50, 10, 10);
    expect(isRedHsv(dimRed.h, dimRed.s, dimRed.v)).toBe(false);
  });

  it('formats ISO +07:00 and computes Bangkok shifts accurately', () => {
    // 2026-12-27T07:30:00+07:00 == 2026-12-27T00:30:00Z
    const morningMs = Date.UTC(2026, 11, 27, 0, 30, 0);
    expect(formatIsoBangkok(morningMs)).toBe('2026-12-27T07:30:00+07:00');
    expect(getShiftBangkok(morningMs)).toBe('เช้า');

    // 15:00+07:00 == 08:00Z
    const afternoonMs = Date.UTC(2026, 11, 27, 8, 0, 0);
    expect(getShiftBangkok(afternoonMs)).toBe('บ่าย');

    // 23:00+07:00 == 16:00Z
    const nightMs = Date.UTC(2026, 11, 27, 16, 0, 0);
    expect(getShiftBangkok(nightMs)).toBe('ดึก');
  });

  it('has exact mock data sums (Before=312, After=168)', () => {
    const sum = (arr) => arr.reduce((a, b) => a + b, 0);
    expect(sum(MOCK_BEFORE_DATA.hourly)).toBe(312);
    expect(sum(MOCK_BEFORE_DATA.machines.map((m) => m.count))).toBe(312);
    expect(sum(MOCK_BEFORE_DATA.causes.map((c) => c.count))).toBe(312);
    expect(sum(MOCK_BEFORE_DATA.zones.map((z) => z.count))).toBe(312);

    expect(sum(MOCK_AFTER_DATA.hourly)).toBe(168);
    expect(sum(MOCK_AFTER_DATA.machines.map((m) => m.count))).toBe(168);
    expect(sum(MOCK_AFTER_DATA.causes.map((c) => c.count))).toBe(168);
    expect(sum(MOCK_AFTER_DATA.zones.map((z) => z.count))).toBe(168);
  });
});
