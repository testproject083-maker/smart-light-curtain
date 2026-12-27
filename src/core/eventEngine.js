import {
  CAUSE_TIMEOUT_MS,
  DEBOUNCE_CLEAR_MS,
  UNKNOWN_CAUSE,
  bandToZone,
} from './constants.js';
import { formatIsoBangkok, getShiftBangkok, sortZones } from './formatters.js';

function createEventId(ms) {
  const rand = Math.random().toString(36).slice(2, 7);
  return `evt_${ms}_${rand}`;
}

/**
 * Stateful light curtain event engine matching ESP32 logic:
 * - Requires calibration before recording events.
 * - Starts an event when any active band is interrupted.
 * - Accumulates all zones (L/M/H) interrupted during the event.
 * - Ends an event when all active bands receive light continuously >= 300ms.
 * - Duration = startTime to lastInterruptedTime (in seconds).
 * - Prompts for cause with 10s timeout -> defaults to "ไม่ระบุ".
 * - If a new event starts while previous event is awaiting cause, saves previous as "ไม่ระบุ".
 * - Allows selecting cause while still interrupted.
 */
export class LightCurtainEventEngine {
  constructor({
    machine = 'PACK-01',
    debounceClearMs = DEBOUNCE_CLEAR_MS,
    causeTimeoutMs = CAUSE_TIMEOUT_MS,
    onEventSaved = null,
    onPendingCause = null,
  } = {}) {
    this.machine = machine;
    this.debounceClearMs = debounceClearMs;
    this.causeTimeoutMs = causeTimeoutMs;
    this.onEventSaved = onEventSaved;
    this.onPendingCause = onPendingCause;

    this.calibrated = false;
    // Array of 6 booleans (index 0 = band 1 .. index 5 = band 6)
    this.activeBands = [true, true, true, true, true, true];

    this.state = 'IDLE'; // 'IDLE' | 'INTERRUPTED'
    this.activeEvent = null;
    this.clearSinceMs = null;
    this.pendingEvent = null;
  }

  setMachine(machine) {
    this.machine = machine;
  }

  setCalibrated(calibrated, activeBands = [true, true, true, true, true, true]) {
    this.calibrated = calibrated;
    this.activeBands = [...activeBands];
    if (!calibrated) {
      this.reset();
    }
  }

  reset() {
    this.state = 'IDLE';
    this.activeEvent = null;
    this.clearSinceMs = null;
    this.pendingEvent = null;
  }

  _finalizeEvent(rawEvent, cause) {
    const durationSec = Math.max(
      0.01,
      Number(((rawEvent.lastInterruptedMs - rawEvent.startTimeMs) / 1000).toFixed(2))
    );
    const finalized = {
      id: rawEvent.id,
      timestamp: formatIsoBangkok(rawEvent.startTimeMs),
      startTimeMs: rawEvent.startTimeMs,
      shift: getShiftBangkok(rawEvent.startTimeMs),
      machine: rawEvent.machine,
      duration: durationSec,
      zones: sortZones(rawEvent.zones),
      cause: cause || UNKNOWN_CAUSE,
    };
    if (this.onEventSaved) {
      this.onEventSaved(finalized);
    }
    return finalized;
  }

  /**
   * Process current band receiving states (array of 6 booleans: true = receiving red light, false = interrupted).
   * @param {boolean[]} bandReceiving
   * @param {number} nowMs
   */
  processBands(bandReceiving, nowMs) {
    this.tick(nowMs);

    if (!this.calibrated) {
      return this.getSnapshot(nowMs);
    }

    const hasAnyActiveBand = this.activeBands.some(Boolean);
    if (!hasAnyActiveBand) {
      return this.getSnapshot(nowMs);
    }

    const interruptedZones = [];
    let anyInterrupted = false;

    for (let i = 0; i < 6; i++) {
      if (!this.activeBands[i]) continue;
      if (!bandReceiving[i]) {
        anyInterrupted = true;
        interruptedZones.push(bandToZone(i + 1));
      }
    }

    if (this.state === 'IDLE') {
      if (anyInterrupted) {
        // If previous event is still waiting for cause, save it immediately as "ไม่ระบุ"
        if (this.pendingEvent) {
          const pending = this.pendingEvent;
          this.pendingEvent = null;
          this._finalizeEvent(pending, UNKNOWN_CAUSE);
        }

        this.state = 'INTERRUPTED';
        this.clearSinceMs = null;
        this.activeEvent = {
          id: createEventId(nowMs),
          startTimeMs: nowMs,
          lastInterruptedMs: nowMs,
          machine: this.machine,
          zones: new Set(interruptedZones),
          cause: null,
        };
      }
    } else if (this.state === 'INTERRUPTED') {
      if (anyInterrupted) {
        interruptedZones.forEach((z) => this.activeEvent.zones.add(z));
        this.activeEvent.lastInterruptedMs = nowMs;
        this.clearSinceMs = null;
      } else {
        if (this.clearSinceMs === null) {
          this.clearSinceMs = nowMs;
        }
        if (nowMs - this.clearSinceMs >= this.debounceClearMs) {
          const completed = this.activeEvent;
          this.state = 'IDLE';
          this.activeEvent = null;
          this.clearSinceMs = null;

          if (completed.cause) {
            // Cause was already selected while interrupted
            this._finalizeEvent(completed, completed.cause);
          } else {
            this.pendingEvent = {
              ...completed,
              expiresAtMs: nowMs + this.causeTimeoutMs,
            };
            if (this.onPendingCause) {
              this.onPendingCause(this.pendingEvent);
            }
          }
        }
      }
    }

    return this.getSnapshot(nowMs);
  }

  /**
   * Advances timers (e.g. 10-second cause selection timeout).
   */
  tick(nowMs) {
    if (this.pendingEvent && nowMs >= this.pendingEvent.expiresAtMs) {
      const expired = this.pendingEvent;
      this.pendingEvent = null;
      this._finalizeEvent(expired, UNKNOWN_CAUSE);
    }
  }

  /**
   * User selects a cause either while interrupted or during the 10s pending window.
   */
  selectCause(cause, nowMs = Date.now()) {
    if (this.state === 'INTERRUPTED' && this.activeEvent) {
      this.activeEvent.cause = cause;
      return { status: 'assigned_active', cause };
    }
    if (this.pendingEvent) {
      const pending = this.pendingEvent;
      this.pendingEvent = null;
      const saved = this._finalizeEvent(pending, cause);
      return { status: 'saved_pending', event: saved };
    }
    this.tick(nowMs);
    return { status: 'none' };
  }

  getSnapshot(nowMs = Date.now()) {
    const activeElapsedMs =
      this.state === 'INTERRUPTED' && this.activeEvent
        ? Math.max(0, nowMs - this.activeEvent.startTimeMs)
        : 0;
    const pendingRemainingMs = this.pendingEvent
      ? Math.max(0, this.pendingEvent.expiresAtMs - nowMs)
      : 0;

    return {
      calibrated: this.calibrated,
      state: this.state,
      activeElapsedMs,
      activeCause: this.activeEvent?.cause || null,
      activeZones: this.activeEvent ? sortZones(this.activeEvent.zones) : [],
      hasPendingCause: Boolean(this.pendingEvent),
      pendingRemainingMs,
      pendingZones: this.pendingEvent ? sortZones(this.pendingEvent.zones) : [],
    };
  }
}
