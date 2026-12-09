/**
 * Shared device state and keep-alive primitives for future vendor adapters.
 * Vendor SDKs should translate into this model instead of leaking SDK objects
 * into the renderer.
 */
export const DEVICE_STATES = Object.freeze([
  'disconnected', 'connecting', 'idle', 'moving', 'paused', 'fault', 'stopped'
]);

export function createDeviceState(overrides = {}) {
  const state = {
    status: 'disconnected',
    connected: false,
    enabled: false,
    protectiveStop: false,
    fault: null,
    sequence: 0,
    timestamp: 0,
    staleAfterMs: 1000,
    joints: null,
    targetJoints: null,
    inputs: [],
    outputs: [],
    ...overrides
  };
  return normalizeDeviceState(state);
}

export function normalizeDeviceState(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('设备状态无效');
  if (!DEVICE_STATES.includes(raw.status)) throw new Error('未知设备状态');
  if (!Number.isInteger(raw.sequence) || raw.sequence < 0) throw new Error('状态序号无效');
  if (!Number.isFinite(raw.timestamp) || raw.timestamp < 0) throw new Error('状态时间戳无效');
  if (!Number.isFinite(raw.staleAfterMs) || raw.staleAfterMs < 100) throw new Error('状态过期时间无效');
  for (const key of ['joints', 'targetJoints']) {
    if (raw[key] !== null && (!Array.isArray(raw[key]) || !raw[key].every(Number.isFinite))) {
      throw new Error(`${key} 必须是数值数组`);
    }
  }
  for (const key of ['inputs', 'outputs']) {
    if (!Array.isArray(raw[key]) || !raw[key].every(v => typeof v === 'boolean')) throw new Error(`${key} 必须是布尔数组`);
  }
  return structuredClone(raw);
}

export function isStateStale(state, now = Date.now()) {
  const normalized = normalizeDeviceState(state);
  return !normalized.connected || now - normalized.timestamp > normalized.staleAfterMs;
}

export class KeepAliveWatchdog {
  constructor({ timeoutMs = 1000, onTimeout = () => {} } = {}) {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 100) throw new Error('保活超时时间无效');
    this.timeoutMs = timeoutMs;
    this.onTimeout = onTimeout;
    this.timer = null;
    this.active = false;
  }
  beat() {
    if (!this.active) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.active = false; this.onTimeout(); }, this.timeoutMs);
  }
  start() { this.active = true; this.beat(); }
  stop() { this.active = false; clearTimeout(this.timer); this.timer = null; }
}
