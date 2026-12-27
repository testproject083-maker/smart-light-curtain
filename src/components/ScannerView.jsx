import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  FlaskConical,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';
import {
  BAND_DEFINITIONS,
  CALIBRATION_DURATION_MS,
  CAUSES,
  MACHINES,
} from '../core/constants.js';
import { analyzeFrameBands } from '../core/hsvRedDetector.js';
import { LightCurtainEventEngine } from '../core/eventEngine.js';

const PROCESS_WIDTH = 160;
const PROCESS_HEIGHT = 120;

export default function ScannerView({
  machine,
  onMachineChange,
  thresholds,
  onEventSaved,
}) {
  const videoRef = useRef(null);
  const debugCanvasRef = useRef(null);
  const offscreenCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const wakeLockRef = useRef(null);
  const rafRef = useRef(null);

  const [cameraStatus, setCameraStatus] = useState('initializing'); // initializing | active | error
  const [cameraError, setCameraError] = useState('');
  const [debugMode, setDebugMode] = useState(false);
  const [testMode, setTestMode] = useState(false);

  // Calibration state
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [calibrationWarning, setCalibrationWarning] = useState('');
  const [baselines, setBaselines] = useState([0, 0, 0, 0, 0, 0]);
  const [activeBands, setActiveBands] = useState([true, true, true, true, true, true]);
  const [calibrated, setCalibrated] = useState(false);

  // Real-time band ratios & receiving state (index 0 = band 1 .. index 5 = band 6)
  const [bandRatios, setBandRatios] = useState([0, 0, 0, 0, 0, 0]);
  const [bandReceiving, setBandReceiving] = useState([true, true, true, true, true, true]);

  // Simulated bands when testMode is ON (true = receiving, false = interrupted)
  const [simBands, setSimBands] = useState([true, true, true, true, true, true]);
  const simBandsRef = useRef(simBands);
  simBandsRef.current = simBands;

  const debugModeRef = useRef(debugMode);
  debugModeRef.current = debugMode;
  const testModeRef = useRef(testMode);
  testModeRef.current = testMode;
  const thresholdsRef = useRef(thresholds);
  thresholdsRef.current = thresholds;
  const baselinesRef = useRef(baselines);
  baselinesRef.current = baselines;
  const activeBandsRef = useRef(activeBands);
  activeBandsRef.current = activeBands;
  const calibratedRef = useRef(calibrated);
  calibratedRef.current = calibrated;

  // Calibration accumulator refs
  const calibSamplesRef = useRef(null);
  const calibStartRef = useRef(0);

  // Event engine instance
  const engineRef = useRef(null);
  const [engineSnap, setEngineSnap] = useState({
    calibrated: false,
    state: 'IDLE',
    activeElapsedMs: 0,
    activeCause: null,
    activeZones: [],
    hasPendingCause: false,
    pendingRemainingMs: 0,
    pendingZones: [],
  });
  const [lastSavedNotice, setLastSavedNotice] = useState('');

  if (!engineRef.current) {
    engineRef.current = new LightCurtainEventEngine({
      machine,
      onEventSaved: (evt) => {
        onEventSaved(evt);
        setLastSavedNotice(
          `บันทึกแล้ว: ${evt.machine} · ${evt.duration.toFixed(2)} วิ · โซน ${
            evt.zones.join('/') || '-'
          } · ${evt.cause}`
        );
      },
    });
  }

  useEffect(() => {
    engineRef.current.setMachine(machine);
  }, [machine]);

  // Wake Lock management
  const acquireWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator && !wakeLockRef.current) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => {
          wakeLockRef.current = null;
        });
      }
    } catch {
      // Ignore if unsupported or denied
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

  // Stop camera helper
  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    releaseWakeLock();
  }, [releaseWakeLock]);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraStatus('initializing');
    setCameraError('');

    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setCameraStatus('error');
      setCameraError(
        'เบราว์เซอร์อนุญาตให้เปิดกล้องได้เฉพาะบน HTTPS เท่านั้น กรุณาเปิดผ่านลิงก์ HTTPS หรือใช้โหมดทดสอบด้านล่าง'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setCameraError(
        'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง (getUserMedia) กรุณาใช้ Chrome/Safari รุ่นล่าสุด หรือใช้โหมดทดสอบ'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraStatus('active');
      acquireWakeLock();
    } catch (err) {
      setCameraStatus('error');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setCameraError(
          'ยังไม่ได้รับอนุญาตให้ใช้กล้อง กรุณากดอนุญาตสิทธิ์กล้องในการตั้งค่าเบราว์เซอร์แล้วลองใหม่อีกครั้ง'
        );
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setCameraError(
          'ไม่พบกล้องบนอุปกรณ์นี้ คุณสามารถเปิด "โหมดทดสอบ" เพื่อจำลองการตัดแสงบนคอมพิวเตอร์ได้'
        );
      } else if (err?.name === 'NotReadableError') {
        setCameraError(
          'กล้องกำลังถูกใช้งานโดยแอปอื่นอยู่ กรุณาปิดแอปอื่นแล้วกดลองใหม่'
        );
      } else {
        setCameraError(
          'ไม่สามารถเปิดกล้องได้ในขณะนี้ กรุณาลองใหม่หรือใช้โหมดทดสอบ'
        );
      }
    }
  }, [acquireWakeLock, stopCamera]);

  useEffect(() => {
    startCamera();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && streamRef.current) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      stopCamera();
    };
  }, [acquireWakeLock, startCamera, stopCamera]);

  // Main processing loop (camera frames + test mode + engine tick)
  useEffect(() => {
    if (!offscreenCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = PROCESS_WIDTH;
      c.height = PROCESS_HEIGHT;
      offscreenCanvasRef.current = c;
    }

    let lastUiUpdate = 0;

    const loop = () => {
      const now = Date.now();
      const video = videoRef.current;
      const offscreen = offscreenCanvasRef.current;
      const ctx = offscreen.getContext('2d', { willReadFrequently: true });

      let currentRatios = [0, 0, 0, 0, 0, 0];
      let currentReceiving = [true, true, true, true, true, true];

      if (testModeRef.current) {
        // Test mode drives band states directly
        currentReceiving = [...simBandsRef.current];
        currentRatios = currentReceiving.map((ok) => (ok ? 0.65 : 0.02));
      } else if (
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        ctx
      ) {
        ctx.drawImage(video, 0, 0, PROCESS_WIDTH, PROCESS_HEIGHT);
        const frame = ctx.getImageData(0, 0, PROCESS_WIDTH, PROCESS_HEIGHT);

        let maskImageData = null;
        if (debugModeRef.current && debugCanvasRef.current) {
          const dbgCtx = debugCanvasRef.current.getContext('2d');
          if (dbgCtx) {
            maskImageData = dbgCtx.createImageData(PROCESS_WIDTH, PROCESS_HEIGHT);
          }
        }

        currentRatios = analyzeFrameBands(
          frame.data,
          PROCESS_WIDTH,
          PROCESS_HEIGHT,
          thresholdsRef.current,
          maskImageData ? maskImageData.data : null
        );

        if (maskImageData && debugCanvasRef.current) {
          const dbgCtx = debugCanvasRef.current.getContext('2d');
          dbgCtx.putImageData(maskImageData, 0, 0);
        }

        // Handle ongoing calibration
        if (calibSamplesRef.current) {
          const elapsed = now - calibStartRef.current;
          for (let i = 0; i < 6; i++) {
            calibSamplesRef.current[i].push(currentRatios[i]);
          }
          const pct = Math.min(100, Math.round((elapsed / CALIBRATION_DURATION_MS) * 100));
          setCalibrationProgress(pct);

          if (elapsed >= CALIBRATION_DURATION_MS) {
            const samples = calibSamplesRef.current;
            calibSamplesRef.current = null;
            setCalibrating(false);

            const avgBaselines = samples.map(
              (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)
            );
            const minRed = thresholdsRef.current.minBaselineRed ?? 0.015;
            const nextActive = avgBaselines.map((val) => val >= minRed);
            const disabledNums = nextActive
              .map((ok, idx) => (ok ? null : idx + 1))
              .filter(Boolean);

            setBaselines(avgBaselines);
            setActiveBands(nextActive);

            if (nextActive.some(Boolean)) {
              setCalibrated(true);
              engineRef.current.setCalibrated(true, nextActive);
              if (disabledNums.length > 0) {
                setCalibrationWarning(
                  `แถบที่ ${disabledNums.join(', ')} ไม่พบแสงสีแดงเพียงพอ จึงปิดใช้งานชั่วคราว`
                );
              } else {
                setCalibrationWarning('');
              }
            } else {
              setCalibrated(false);
              engineRef.current.setCalibrated(false, nextActive);
              setCalibrationWarning(
                'ไม่พบแสงสีแดงในทุกแถบ กรุณาส่องไฟ LED สีแดงเข้ากล้องแล้วกดปรับเทียบอีกครั้ง'
              );
            }
          }
        }

        if (calibratedRef.current) {
          const ratioReq = thresholdsRef.current.baselineRatio ?? 0.4;
          currentReceiving = currentRatios.map((r, i) => {
            if (!activeBandsRef.current[i]) return true;
            return r >= baselinesRef.current[i] * ratioReq;
          });
        } else {
          // Before calibration, just show live red detection preview
          const minRed = thresholdsRef.current.minBaselineRed ?? 0.015;
          currentReceiving = currentRatios.map((r) => r >= minRed);
        }
      } else if (debugCanvasRef.current) {
        const dbgCtx = debugCanvasRef.current.getContext('2d');
        dbgCtx?.clearRect(0, 0, PROCESS_WIDTH, PROCESS_HEIGHT);
      }

      const snap = engineRef.current.processBands(currentReceiving, now);

      if (now - lastUiUpdate >= 60) {
        lastUiUpdate = now;
        setBandRatios(currentRatios);
        setBandReceiving(currentReceiving);
        setEngineSnap(snap);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleStartCalibration = () => {
    if (testMode) {
      // In test mode, calibrate immediately with full baselines
      const full = [0.65, 0.65, 0.65, 0.65, 0.65, 0.65];
      const allOn = [true, true, true, true, true, true];
      setBaselines(full);
      setActiveBands(allOn);
      setCalibrated(true);
      setCalibrationWarning('');
      engineRef.current.setCalibrated(true, allOn);
      return;
    }

    setCalibrationWarning('');
    setCalibrationProgress(0);
    setCalibrating(true);
    calibStartRef.current = Date.now();
    calibSamplesRef.current = [[], [], [], [], [], []];
  };

  const handleToggleTestMode = () => {
    const next = !testMode;
    setTestMode(next);
    if (next) {
      const full = [0.65, 0.65, 0.65, 0.65, 0.65, 0.65];
      const allOn = [true, true, true, true, true, true];
      setBaselines(full);
      setActiveBands(allOn);
      setCalibrated(true);
      setSimBands(allOn);
      setCalibrationWarning('');
      engineRef.current.setCalibrated(true, allOn);
    } else {
      setCalibrated(false);
      engineRef.current.setCalibrated(false);
    }
  };

  const handleToggleSimBand = (bandIndex) => {
    setSimBands((prev) => {
      const next = [...prev];
      next[bandIndex] = !next[bandIndex];
      return next;
    });
  };

  const handleSimulateFlickerBurst = () => {
    if (!testMode) return;
    // 3 quick interruptions within 400ms (should count as 1 event!)
    setSimBands([false, true, true, true, true, true]);
    setTimeout(() => setSimBands([true, true, true, true, true, true]), 90);
    setTimeout(() => setSimBands([true, true, false, true, true, true]), 180);
    setTimeout(() => setSimBands([true, true, true, true, true, true]), 270);
    setTimeout(() => setSimBands([true, true, true, true, true, false]), 350);
    setTimeout(() => setSimBands([true, true, true, true, true, true]), 420);
  };

  const handleSelectCause = (cause) => {
    engineRef.current.selectCause(cause, Date.now());
    setEngineSnap(engineRef.current.getSnapshot(Date.now()));
  };

  const statusInfo = useMemo(() => {
    if (!calibrated) {
      return { tone: 'neutral', text: 'รอปรับเทียบแสงสีแดง' };
    }
    if (engineSnap.state === 'INTERRUPTED') {
      return { tone: 'warn', text: 'แสงถูกตัด!' };
    }
    return { tone: 'ok', text: 'รับแสงปกติ' };
  }, [calibrated, engineSnap.state]);

  return (
    <div className="scanner-grid">
      {/* Left: Camera & 6-Band Overlay */}
      <section className="card" aria-label="หน้าจอสแกนม่านแสง">
        <div className="card-header">
          <div>
            <h2 className="section-title">กล้องตรวจจับม่านแสง 6 เส้น</h2>
            <p className="section-subtitle">
              ส่องไฟ LED สีแดงเข้ากล้องหลัง แล้วกด &ldquo;ปรับเทียบ&rdquo;
            </p>
          </div>
          <span className={`status-pill ${statusInfo.tone}`}>
            <span className="status-dot" />
            {statusInfo.text}
          </span>
        </div>

        <div className="camera-stage">
          <video
            ref={videoRef}
            className="camera-video"
            playsInline
            muted
            autoPlay
          />
          <canvas
            ref={debugCanvasRef}
            width={PROCESS_WIDTH}
            height={PROCESS_HEIGHT}
            className="camera-debug-canvas"
            style={{ opacity: debugMode && !testMode ? 0.85 : 0 }}
          />

          {/* 6 Horizontal Beam Overlay (Band 6 top .. Band 1 bottom) */}
          <div className="beam-overlay">
            {BAND_DEFINITIONS.map((def) => {
              const idx = def.band - 1;
              const isActive = activeBands[idx];
              const isReceiving = bandReceiving[idx];
              const bandClass = !isActive
                ? 'disabled'
                : isReceiving
                ? 'receiving'
                : 'interrupted';

              return (
                <div key={def.band} className={`beam-band ${bandClass}`}>
                  <div className="beam-line" />
                  <span className="beam-tag">
                    แถบ {def.band} ({def.zone})
                  </span>
                  <span className="beam-tag">
                    {!isActive
                      ? 'ปิดใช้งาน'
                      : isReceiving
                      ? 'รับแสงแดง'
                      : 'แสงถูกตัด'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Camera Error / Fallback */}
          {cameraStatus === 'error' && !testMode && (
            <div className="camera-fallback">
              <CameraOff size={36} strokeWidth={1.75} />
              <div style={{ fontWeight: 600 }}>ไม่สามารถเปิดกล้องได้</div>
              <p style={{ margin: 0, fontSize: '0.875rem', maxWidth: 340, opacity: 0.9 }}>
                {cameraError}
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-secondary" onClick={startCamera}>
                  <RefreshCw size={18} strokeWidth={1.75} />
                  ลองเปิดกล้องใหม่
                </button>
                <button type="button" className="btn btn-primary" onClick={handleToggleTestMode}>
                  <FlaskConical size={18} strokeWidth={1.75} />
                  เปิดโหมดทดสอบ
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 14,
          }}
        >
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleStartCalibration}
            disabled={calibrating || (cameraStatus !== 'active' && !testMode)}
            style={{ flex: '1 1 180px' }}
          >
            <Sparkles size={18} strokeWidth={1.75} />
            {calibrating
              ? `กำลังปรับเทียบ... ${calibrationProgress}%`
              : calibrated
              ? 'ปรับเทียบใหม่ (1.5 วิ)'
              : 'ปรับเทียบ (1.5 วิ)'}
          </button>

          <button
            type="button"
            className={`btn ${debugMode ? 'btn-warning' : 'btn-secondary'}`}
            onClick={() => setDebugMode((d) => !d)}
            disabled={testMode}
          >
            <Eye size={18} strokeWidth={1.75} />
            {debugMode ? 'ปิดดีบัก' : 'โหมดดีบัก'}
          </button>

          <button
            type="button"
            className={`btn ${testMode ? 'btn-warning' : 'btn-secondary'}`}
            onClick={handleToggleTestMode}
          >
            <FlaskConical size={18} strokeWidth={1.75} />
            {testMode ? 'ออกจากโหมดทดสอบ' : 'โหมดทดสอบ'}
          </button>
        </div>

        {calibrationWarning && (
          <p
            style={{
              margin: '12px 0 0',
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--warn-soft)',
              color: 'var(--warn-text)',
              fontSize: '0.875rem',
            }}
          >
            {calibrationWarning}
          </p>
        )}

        {lastSavedNotice && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--accent-soft)',
              color: 'var(--ok-text)',
              fontSize: '0.875rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CheckCircle2 size={18} strokeWidth={1.75} />
            <span>{lastSavedNotice}</span>
          </div>
        )}
      </section>

      {/* Right: Controls, Timer, Band Meters & Test Mode */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Machine & Live Timer */}
        <section className="card">
          <div className="card-header" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Timer size={20} strokeWidth={1.75} style={{ color: 'var(--accent-primary)' }} />
              <h3 className="section-title">สถานะและตัวจับเวลา</h3>
            </div>
            <select
              aria-label="เลือกเครื่องจักร"
              className="select-field"
              style={{ width: 'auto', minWidth: 130 }}
              value={machine}
              onChange={(e) => onMachineChange(e.target.value)}
            >
              {MACHINES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              padding: '14px 16px',
              borderRadius: 14,
              background:
                engineSnap.state === 'INTERRUPTED' ? 'var(--warn-soft)' : 'var(--bg-subtle)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                ระยะเวลาตัดแสงปัจจุบัน
              </div>
              <div className="timer-display tabular-nums">
                {(engineSnap.activeElapsedMs / 1000).toFixed(2)}
                <span style={{ fontSize: '1rem', fontWeight: 500, marginLeft: 6 }}>
                  วินาที
                </span>
              </div>
            </div>
            {engineSnap.activeZones.length > 0 && (
              <span className="status-pill warn">
                โซน: {engineSnap.activeZones.join('/')}
              </span>
            )}
          </div>

          {/* Allow selecting cause WHILE beam is still interrupted */}
          {engineSnap.state === 'INTERRUPTED' && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: '0.875rem', fontWeight: 500, marginBottom: 8 }}>
                เลือกสาเหตุล่วงหน้า (ระหว่างแสงถูกตัด):
              </div>
              <div className="chip-grid" style={{ marginTop: 0 }}>
                {CAUSES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`chip-btn ${
                      engineSnap.activeCause === c ? 'selected' : ''
                    }`}
                    onClick={() => handleSelectCause(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Test Mode Simulator */}
        {testMode && (
          <section className="card" aria-label="แผงจำลองโหมดทดสอบ">
            <div className="card-header">
              <div>
                <h3 className="section-title">โหมดทดสอบ (จำลองการตัดแสง)</h3>
                <p className="section-subtitle">
                  กดเพื่อสลับบังแสงแต่ละแถบโดยไม่ต้องใช้กล้อง
                </p>
              </div>
            </div>

            <div className="chip-grid" style={{ marginTop: 0 }}>
              {BAND_DEFINITIONS.map((def) => {
                const idx = def.band - 1;
                const receiving = simBands[idx];
                return (
                  <button
                    key={def.band}
                    type="button"
                    className={`chip-btn ${!receiving ? 'selected' : ''}`}
                    style={
                      !receiving
                        ? { background: 'var(--warn-amber)', color: '#0F1B2D' }
                        : undefined
                    }
                    onClick={() => handleToggleSimBand(idx)}
                  >
                    {def.label}: {receiving ? 'รับแสง' : 'ถูกตัด'}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', marginTop: 12 }}
              onClick={handleSimulateFlickerBurst}
            >
              <Zap size={18} strokeWidth={1.75} />
              จำลองกระเพื่อม 3 ครั้งใน 0.4 วินาที (ต้องนับเป็น 1 เหตุการณ์)
            </button>
          </section>
        )}

        {/* Red Level Meters per Band */}
        <section className="card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <SlidersHorizontal
                size={18}
                strokeWidth={1.75}
                style={{ color: 'var(--accent-primary)' }}
              />
              <h3 className="section-title">ระดับแสงสีแดงรายแถบ</h3>
            </div>
            {cameraStatus === 'active' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <Camera size={14} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                ประมวลผลบนเครื่องเท่านั้น
              </span>
            )}
          </div>

          <div className="band-meters">
            {BAND_DEFINITIONS.map((def) => {
              const idx = def.band - 1;
              const ratio = bandRatios[idx] || 0;
              const base = baselines[idx] || 0;
              const active = activeBands[idx];
              const ok = bandReceiving[idx];
              const pct = Math.min(100, Math.round(ratio * 100));

              return (
                <div key={def.band} className="band-meter-row">
                  <span style={{ fontWeight: 500 }}>
                    แถบ {def.band} ({def.zone})
                  </span>
                  <div className="meter-track">
                    <div
                      className="meter-fill"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: !active
                          ? 'var(--text-muted)'
                          : ok
                          ? 'var(--accent-primary)'
                          : 'var(--warn-amber)',
                      }}
                    />
                  </div>
                  <span className="tabular-nums" style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                    {pct}%{base > 0 ? ` / ${Math.round(base * 100)}%` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Sheet for Pending Cause Selection (10s countdown) */}
      {engineSnap.hasPendingCause && (
        <div className="bottom-sheet-backdrop" role="dialog" aria-modal="true">
          <div className="bottom-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-title">เลือกสาเหตุการตัดแสง</h3>
              <span className="status-pill warn tabular-nums">
                อัตโนมัติใน {Math.ceil(engineSnap.pendingRemainingMs / 1000)} วิ
              </span>
            </div>
            <p className="section-subtitle" style={{ marginTop: 4 }}>
              โซนที่ถูกตัด: {engineSnap.pendingZones.join(', ') || '-'} · หากไม่เลือกจะบันทึกเป็น
              &ldquo;ไม่ระบุ&rdquo;
            </p>
            <div className="chip-grid">
              {CAUSES.map((cause) => (
                <button
                  key={cause}
                  type="button"
                  className="chip-btn"
                  onClick={() => handleSelectCause(cause)}
                >
                  {cause}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
