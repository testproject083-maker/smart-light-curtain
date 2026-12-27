import React, { useState } from 'react';
import {
  CloudUpload,
  Download,
  RotateCcw,
  Sliders,
  Trash2,
} from 'lucide-react';
import { DEFAULT_THRESHOLDS } from '../core/constants.js';
import { formatDisplayDateTime } from '../core/formatters.js';
import { exportEventsToCsv } from '../core/storage.js';

export default function DataSettingsView({
  events,
  onClearEvents,
  thresholds,
  onThresholdsChange,
  appsScriptUrl,
  onAppsScriptUrlChange,
  queueCount,
  onRetrySync,
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');

  const updateThreshold = (key, value) => {
    onThresholdsChange({
      ...thresholds,
      [key]: value,
    });
  };

  const handleResetThresholds = () => {
    onThresholdsChange({ ...DEFAULT_THRESHOLDS });
  };

  const handleManualSync = async () => {
    setSyncMessage('กำลังส่งข้อมูลค้างส่ง...');
    const res = await onRetrySync();
    if (res.sent > 0) {
      setSyncMessage(`ส่งสำเร็จ ${res.sent} รายการ (คงเหลือ ${res.remaining} รายการ)`);
    } else if (res.remaining === 0) {
      setSyncMessage('ไม่มีข้อมูลค้างส่ง');
    } else {
      setSyncMessage(`ยังไม่สามารถส่งได้ (คงเหลือ ${res.remaining} รายการ)`);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Recorded Events & CSV Export */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">ข้อมูลเหตุการณ์ที่บันทึก ({events.length})</h2>
            <p className="section-subtitle">
              จัดเก็บบนอุปกรณ์นี้เท่านั้น ไม่มีการบันทึกภาพหรือชื่อผู้ปฏิบัติงาน
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={events.length === 0}
              onClick={() => exportEventsToCsv(events)}
            >
              <Download size={18} strokeWidth={1.75} />
              ส่งออก CSV
            </button>

            {!confirmClear ? (
              <button
                type="button"
                className="btn btn-danger"
                disabled={events.length === 0}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={18} strokeWidth={1.75} />
                ล้างข้อมูล
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    onClearEvents();
                    setConfirmClear(false);
                  }}
                >
                  ยืนยันลบทั้งหมด
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmClear(false)}
                >
                  ยกเลิก
                </button>
              </div>
            )}
          </div>
        </div>

        {events.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: '8px 0 0' }}>
            ยังไม่มีเหตุการณ์ที่บันทึกไว้
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.875rem',
                minWidth: 580,
              }}
            >
              <thead>
                <tr
                  style={{
                    textAlign: 'left',
                    borderBottom: '1px solid var(--border-faint)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <th style={{ padding: '10px 8px' }}>วันเวลา</th>
                  <th style={{ padding: '10px 8px' }}>กะ</th>
                  <th style={{ padding: '10px 8px' }}>เครื่อง</th>
                  <th style={{ padding: '10px 8px' }}>ระยะเวลา</th>
                  <th style={{ padding: '10px 8px' }}>โซน</th>
                  <th style={{ padding: '10px 8px' }}>สาเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {[...events].reverse().map((evt) => (
                  <tr
                    key={evt.id}
                    style={{ borderBottom: '1px solid var(--border-faint)' }}
                  >
                    <td className="tabular-nums" style={{ padding: '10px 8px' }}>
                      {evt.startTimeMs
                        ? formatDisplayDateTime(evt.startTimeMs)
                        : evt.timestamp}
                    </td>
                    <td style={{ padding: '10px 8px' }}>{evt.shift}</td>
                    <td style={{ padding: '10px 8px', fontWeight: 500 }}>
                      {evt.machine}
                    </td>
                    <td className="tabular-nums" style={{ padding: '10px 8px' }}>
                      {Number(evt.duration).toFixed(2)} วิ
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      {Array.isArray(evt.zones) ? evt.zones.join('/') : evt.zones}
                    </td>
                    <td style={{ padding: '10px 8px' }}>{evt.cause}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* HSV Threshold Tuning & Google Apps Script */}
      <div className="bento-grid">
        <section className="card bento-span-6">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sliders size={18} strokeWidth={1.75} style={{ color: 'var(--accent-primary)' }} />
              <h3 className="section-title">ตั้งค่าการตรวจจับแสงสีแดง (HSV)</h3>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 40, padding: '0 14px', fontSize: '0.8125rem' }}
              onClick={handleResetThresholds}
            >
              <RotateCcw size={15} strokeWidth={1.75} />
              ค่าเริ่มต้น
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span>ช่วง Hue ต่ำ (0° – {thresholds.hueLowMax}°)</span>
                <span className="tabular-nums">{thresholds.hueLowMax}°</span>
              </div>
              <input
                type="range"
                min={5}
                max={40}
                step={1}
                className="range-slider"
                value={thresholds.hueLowMax}
                onChange={(e) => updateThreshold('hueLowMax', Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span>ช่วง Hue สูง ({thresholds.hueHighMin}° – 360°)</span>
                <span className="tabular-nums">{thresholds.hueHighMin}°</span>
              </div>
              <input
                type="range"
                min={315}
                max={355}
                step={1}
                className="range-slider"
                value={thresholds.hueHighMin}
                onChange={(e) => updateThreshold('hueHighMin', Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span>ความอิ่มสีขั้นต่ำ (Saturation)</span>
                <span className="tabular-nums">{thresholds.satMin.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.9}
                step={0.05}
                className="range-slider"
                value={thresholds.satMin}
                onChange={(e) => updateThreshold('satMin', Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span>ความสว่างขั้นต่ำ (Value)</span>
                <span className="tabular-nums">{thresholds.valMin.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.9}
                step={0.05}
                className="range-slider"
                value={thresholds.valMin}
                onChange={(e) => updateThreshold('valMin', Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span>เกณฑ์รับแสงเทียบค่าฐาน (Baseline Ratio)</span>
                <span className="tabular-nums">{Math.round(thresholds.baselineRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.8}
                step={0.05}
                className="range-slider"
                value={thresholds.baselineRatio}
                onChange={(e) => updateThreshold('baselineRatio', Number(e.target.value))}
              />
            </label>
          </div>
        </section>

        <section className="card bento-span-6">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CloudUpload
                size={18}
                strokeWidth={1.75}
                style={{ color: 'var(--accent-primary)' }}
              />
              <h3 className="section-title">ส่งข้อมูลเข้า Google Apps Script (ไม่บังคับ)</h3>
            </div>
          </div>

          <p className="section-subtitle" style={{ marginBottom: 12 }}>
            หากใส่ Web App URL ระบบจะส่ง JSON (machine, time, duration, zones, cause)
            อัตโนมัติ และเก็บเข้าคิวเมื่อออฟไลน์
          </p>

          <input
            type="url"
            className="input-field"
            placeholder="https://script.google.com/macros/s/.../exec"
            value={appsScriptUrl}
            onChange={(e) => onAppsScriptUrlChange(e.target.value)}
            aria-label="URL ของ Google Apps Script"
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              marginTop: 14,
            }}
          >
            <span className="status-pill neutral tabular-nums">
              คิวรอส่ง: {queueCount} รายการ
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!appsScriptUrl.trim() || queueCount === 0}
              onClick={handleManualSync}
            >
              ส่งคิวที่ค้างทันที
            </button>
          </div>

          {syncMessage && (
            <p style={{ margin: '10px 0 0', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {syncMessage}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
