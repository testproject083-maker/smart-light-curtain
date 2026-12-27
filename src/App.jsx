import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Database,
  ScanLine,
  ShieldAlert,
} from 'lucide-react';
import ScannerView from './components/ScannerView.jsx';
import DashboardView from './components/DashboardView.jsx';
import DataSettingsView from './components/DataSettingsView.jsx';
import {
  eventToAppsScriptPayload,
  flushSyncQueue,
  loadEvents,
  loadSettings,
  loadSyncQueue,
  postToAppsScript,
  saveEvents,
  saveSettings,
  saveSyncQueue,
} from './core/storage.js';

const TABS = [
  { id: 'scan', label: 'สแกน', icon: ScanLine },
  { id: 'dashboard', label: 'แดชบอร์ด', icon: BarChart3 },
  { id: 'data', label: 'ข้อมูลและตั้งค่า', icon: Database },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('scan');
  const [events, setEvents] = useState(() => loadEvents());
  const [settings, setSettings] = useState(() => loadSettings());
  const [queueCount, setQueueCount] = useState(() => loadSyncQueue().length);

  useEffect(() => {
    saveEvents(events);
  }, [events]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const handleRetrySync = useCallback(async () => {
    const res = await flushSyncQueue(settings.appsScriptUrl);
    setQueueCount(res.remaining);
    return res;
  }, [settings.appsScriptUrl]);

  // Auto-flush sync queue when back online
  useEffect(() => {
    const onOnline = () => {
      if (settings.appsScriptUrl?.trim()) {
        handleRetrySync();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleRetrySync, settings.appsScriptUrl]);

  const handleEventSaved = useCallback(
    async (evt) => {
      setEvents((prev) => [...prev, evt]);

      if (settings.appsScriptUrl?.trim()) {
        const payload = eventToAppsScriptPayload(evt);
        const res = await postToAppsScript(settings.appsScriptUrl, payload);
        if (!res.ok) {
          const nextQueue = [...loadSyncQueue(), payload];
          saveSyncQueue(nextQueue);
          setQueueCount(nextQueue.length);
        }
      }
    },
    [settings.appsScriptUrl]
  );

  const handleClearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <ScanLine size={20} strokeWidth={2} />
            </div>
            <div>
              <h1 className="brand-title">Smart Light Curtain Scanner</h1>
              <p className="brand-subtitle">ตัวรับแสงม่านแสง 6 เส้น · ต้นแบบเพื่อการศึกษา</p>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="เมนูหลัก">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`desktop-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={18} strokeWidth={1.75} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-content">
        <div className="disclaimer-banner" role="note">
          <ShieldAlert size={18} strokeWidth={1.75} />
          <span>
            ต้นแบบเพื่อการศึกษา ไม่ใช่อุปกรณ์ความปลอดภัย ทดสอบด้วยวัตถุ
            ไม่ใช้ร่างกายจริงกับเครื่องจักรจริง
          </span>
        </div>

        {activeTab === 'scan' && (
          <ScannerView
            machine={settings.machine}
            onMachineChange={(machine) =>
              setSettings((s) => ({ ...s, machine }))
            }
            thresholds={settings.thresholds}
            onEventSaved={handleEventSaved}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            events={events}
            onGoToScan={() => setActiveTab('scan')}
          />
        )}

        {activeTab === 'data' && (
          <DataSettingsView
            events={events}
            onClearEvents={handleClearEvents}
            thresholds={settings.thresholds}
            onThresholdsChange={(thresholds) =>
              setSettings((s) => ({ ...s, thresholds }))
            }
            appsScriptUrl={settings.appsScriptUrl}
            onAppsScriptUrlChange={(appsScriptUrl) =>
              setSettings((s) => ({ ...s, appsScriptUrl }))
            }
            queueCount={queueCount}
            onRetrySync={handleRetrySync}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav" aria-label="เมนูหลักบนมือถือ">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`bottom-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={20} strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
