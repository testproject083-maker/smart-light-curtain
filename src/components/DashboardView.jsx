import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Lightbulb, ScanLine } from 'lucide-react';
import {
  MOCK_AFTER_DATA,
  MOCK_BEFORE_DATA,
  buildScanDashboardData,
  generateDashboardInsights,
} from '../core/mockData.js';

function useAnimatedNumber(target, durationMs = 220) {
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplay(target);
      return;
    }

    const startVal = display;
    const diff = target - startVal;
    if (diff === 0) return;

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return display;
}

function HorizontalBarChart({ items, total, highlightFirstOnly = false }) {
  const maxVal = Math.max(1, ...items.map((i) => i.count));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {items.map((item, idx) => {
        const isPeak = highlightFirstOnly ? idx === 0 : item.count === maxVal && item.count > 0;
        const widthPct = Math.round((item.count / maxVal) * 100);
        const sharePct = total > 0 ? Math.round((item.count / total) * 100) : 0;

        return (
          <div key={item.name} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.875rem',
                fontWeight: isPeak ? 600 : 500,
              }}
            >
              <span>{item.label || item.name}</span>
              <span className="tabular-nums" style={{ color: isPeak ? 'var(--danger-coral)' : 'var(--text-secondary)' }}>
                {item.count} ครั้ง ({sharePct}%)
              </span>
            </div>
            <div
              style={{
                height: 10,
                borderRadius: 9999,
                background: 'var(--bg-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${widthPct}%`,
                  height: '100%',
                  borderRadius: 9999,
                  background: isPeak ? 'var(--danger-coral)' : 'var(--accent-primary)',
                  transition: 'width 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HourlyBarChartSvg({ hourly }) {
  const maxVal = Math.max(1, ...hourly);
  // Find top 2 peak hours
  const sortedIndices = hourly
    .map((val, idx) => ({ val, idx }))
    .sort((a, b) => b.val - a.val)
    .filter((x) => x.val > 0)
    .slice(0, 2)
    .map((x) => x.idx);
  const top2Set = new Set(sortedIndices);

  const svgWidth = 600;
  const svgHeight = 190;
  const padLeft = 28;
  const padRight = 10;
  const padTop = 14;
  const padBottom = 28;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const slotW = chartW / 24;
  const barW = Math.max(8, slotW * 0.64);

  const gridTicks = [0, Math.round(maxVal / 2), maxVal];

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        style={{ width: '100%', height: 'auto', minWidth: 360, display: 'block' }}
        role="img"
        aria-label="กราฟจำนวนครั้งตามชั่วโมง 0 ถึง 23 นาฬิกา"
      >
        {gridTicks.map((tick, i) => {
          const y = padTop + chartH - (tick / maxVal) * chartH;
          return (
            <g key={i}>
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.08}
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                opacity={0.55}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {hourly.map((val, hour) => {
          const barH = (val / maxVal) * chartH;
          const x = padLeft + hour * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - barH;
          const isTop2 = top2Set.has(hour);

          return (
            <g key={hour}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(2, barH)}
                rx={4}
                fill={isTop2 ? 'var(--danger-coral)' : 'var(--accent-primary)'}
                opacity={val === 0 ? 0.2 : 0.92}
              >
                <title>{`เวลา ${String(hour).padStart(2, '0')}:00 น. — ${val} ครั้ง`}</title>
              </rect>
              {hour % 3 === 0 && (
                <text
                  x={x + barW / 2}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.65}
                >
                  {String(hour).padStart(2, '0')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function DashboardView({ events, onGoToScan }) {
  const [viewMode, setViewMode] = useState('before'); // 'before' | 'after' | 'scan'

  const scanData = useMemo(() => buildScanDashboardData(events), [events]);

  const activeData = useMemo(() => {
    if (viewMode === 'before') return MOCK_BEFORE_DATA;
    if (viewMode === 'after') return MOCK_AFTER_DATA;
    return scanData;
  }, [viewMode, scanData]);

  const insights = useMemo(() => generateDashboardInsights(activeData), [activeData]);

  const animatedTotal = useAnimatedNumber(activeData.totalEvents);

  const topMachine = useMemo(() => {
    if (activeData.totalEvents === 0) return { name: '-', count: 0, pct: 0 };
    const top = [...activeData.machines].sort((a, b) => b.count - a.count)[0];
    return {
      name: top.name,
      count: top.count,
      pct: Math.round((top.count / activeData.totalEvents) * 100),
    };
  }, [activeData]);

  const topCause = useMemo(() => {
    if (activeData.totalEvents === 0 || activeData.causes.length === 0) {
      return { name: '-', count: 0, pct: 0 };
    }
    const top = activeData.causes[0];
    return {
      name: top.name,
      count: top.count,
      pct: Math.round((top.count / activeData.totalEvents) * 100),
    };
  }, [activeData]);

  const sortedCauses = useMemo(
    () => [...activeData.causes].sort((a, b) => b.count - a.count),
    [activeData.causes]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* View Switcher & Mock Badge */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div className="pill-tabs" role="tablist" aria-label="เลือกชุดข้อมูลแดชบอร์ด">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'before'}
            className={`pill-tab ${viewMode === 'before' ? 'active' : ''}`}
            onClick={() => setViewMode('before')}
          >
            ก่อนใช้มาตรการ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'after'}
            className={`pill-tab ${viewMode === 'after' ? 'active' : ''}`}
            onClick={() => setViewMode('after')}
          >
            หลังใช้มาตรการ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'scan'}
            className={`pill-tab ${viewMode === 'scan' ? 'active' : ''}`}
            onClick={() => setViewMode('scan')}
          >
            ข้อมูลจากการสแกนของคุณ ({events.length})
          </button>
        </div>

        {activeData.isMock ? (
          <span className="status-pill warn">
            ข้อมูลสมมติสำหรับเปรียบเทียบ (Mock Data)
          </span>
        ) : (
          <span className="status-pill ok">ข้อมูลจริงจากเครื่องของคุณ</span>
        )}
      </div>

      {/* Empty State for User Scan Data */}
      {viewMode === 'scan' && activeData.totalEvents === 0 ? (
        <section
          className="card"
          style={{
            textAlign: 'center',
            padding: '40px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <BarChart3 size={40} strokeWidth={1.5} style={{ color: 'var(--accent-primary)' }} />
          <h2 className="section-title">ยังไม่มีข้อมูลจากการสแกน</h2>
          <p className="section-subtitle" style={{ maxWidth: 420 }}>
            ไปที่หน้า &ldquo;สแกน&rdquo; เพื่อปรับเทียบแสงสีแดงจากไฟ LED หรือเปิดโหมดทดสอบ
            แล้วลองบังแสงเพื่อบันทึกเหตุการณ์แรกของคุณ
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToScan}>
            <ScanLine size={18} strokeWidth={1.75} />
            ไปหน้าสแกน
          </button>
        </section>
      ) : (
        <>
          {/* 4 KPI Summary Cards */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">จำนวนครั้งทั้งหมด</span>
              <span className="kpi-value tabular-nums">{animatedTotal}</span>
              <span className="kpi-sub">เหตุการณ์แสงถูกตัด</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">เครื่องที่ถูกตัดมากสุด</span>
              <span className="kpi-value" style={{ color: 'var(--danger-coral)' }}>
                {topMachine.name}
              </span>
              <span className="kpi-sub tabular-nums">
                {topMachine.count} ครั้ง ({topMachine.pct}%)
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">สาเหตุอันดับ 1</span>
              <span className="kpi-value" style={{ fontSize: '1.35rem' }}>
                {topCause.name}
              </span>
              <span className="kpi-sub tabular-nums">
                {topCause.count} ครั้ง ({topCause.pct}%)
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">เวลารวม</span>
              <span className="kpi-value tabular-nums">{activeData.downtimeLabel}</span>
              <span className="kpi-sub">{activeData.downtimeSublabel}</span>
            </div>
          </div>

          {/* Insights Box */}
          <section className="insights-card" aria-label="ข้อสังเกตจากข้อมูล">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Lightbulb size={20} strokeWidth={1.75} style={{ color: 'var(--accent-primary)' }} />
              <h3 className="section-title">ข้อสังเกตจากข้อมูล</h3>
            </div>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {insights.map((line, i) => (
                <li key={i} style={{ fontSize: '0.9375rem' }}>
                  {line}
                </li>
              ))}
            </ul>
          </section>

          {/* Bento Grid of 4 Charts */}
          <div className="bento-grid">
            <section className="card bento-span-6">
              <div className="card-header">
                <div>
                  <h3 className="section-title">จำนวนครั้งแยกตามเครื่อง</h3>
                  <p className="section-subtitle">เน้นสีแดงปะการังที่เครื่องสูงสุด</p>
                </div>
              </div>
              <HorizontalBarChart
                items={activeData.machines}
                total={activeData.totalEvents}
              />
            </section>

            <section className="card bento-span-6">
              <div className="card-header">
                <div>
                  <h3 className="section-title">สาเหตุการตัดแสง (เรียงมากไปน้อย)</h3>
                  <p className="section-subtitle">เน้นสีที่สาเหตุอันดับ 1</p>
                </div>
              </div>
              <HorizontalBarChart
                items={sortedCauses}
                total={activeData.totalEvents}
                highlightFirstOnly
              />
            </section>

            <section className="card bento-span-7">
              <div className="card-header">
                <div>
                  <h3 className="section-title">จำนวนครั้งตามชั่วโมง (0–23 น.)</h3>
                  <p className="section-subtitle">เน้นสีแดงปะการังที่ 2 ชั่วโมงสูงสุด</p>
                </div>
              </div>
              <HourlyBarChartSvg hourly={activeData.hourly} />
            </section>

            <section className="card bento-span-5">
              <div className="card-header">
                <div>
                  <h3 className="section-title">ระดับความสูงที่ถูกตัด (L / M / H)</h3>
                  <p className="section-subtitle">โซนล่าง (1–2), กลาง (3–4), บน (5–6)</p>
                </div>
              </div>
              <HorizontalBarChart
                items={activeData.zones}
                total={activeData.zones.reduce((a, b) => a + b.count, 0)}
              />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
