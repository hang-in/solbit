import { io } from 'socket.io-client';

type OnTime = (syncedTime: number, latencyMs: number) => void;

export class SolarSync {
  private url: string;
  private onTime: OnTime;
  private socket: any;
  private offset = 0;
  private targetOffset = 0;
  private initialized = false;
  private latency = 0;
  private offsetAlpha = 0.2;
  private latencyAlpha = 0.2;
  private maxSlewMsPerSecond = 180;
  private lastStepMs = Date.now();
  private pingTimer: any;

  constructor(url: string, onTime: OnTime) {
    this.url = url;
    this.onTime = onTime;
  }

  start() {
    this.socket = io(this.url, { transports: ['websocket'] });
    this.socket.on('solar-pulse', (data: { t: number }) => {
      const now = Date.now();
      const sampleOffset = data.t + this.latency - now;
      if (!this.initialized) {
        this.offset = sampleOffset;
        this.targetOffset = sampleOffset;
        this.initialized = true;
      } else {
        this.targetOffset = this.targetOffset + this.offsetAlpha * (sampleOffset - this.targetOffset);
      }
      this.onTime(this.getSyncedTime(), this.latency);
    });
    this.socket.on('client-pong', (data: { st: number; ct: number }) => {
      const now = Date.now();
      const rtt = now - data.ct;
      const sampleLatency = rtt / 2;
      this.latency = this.latency + this.latencyAlpha * (sampleLatency - this.latency);
    });
    this.pingTimer = setInterval(() => {
      const ct = Date.now();
      this.socket.emit('client-ping', { ct });
    }, 1000);
  }

  getSyncedTime() {
    const now = Date.now();
    const dtSec = Math.max(0, now - this.lastStepMs) / 1000;
    this.lastStepMs = now;

    if (this.initialized) {
      const delta = this.targetOffset - this.offset;
      const maxStep = this.maxSlewMsPerSecond * dtSec;
      if (Math.abs(delta) <= maxStep) {
        this.offset = this.targetOffset;
      } else {
        this.offset += Math.sign(delta) * maxStep;
      }
      return now + this.offset;
    }
    return now;
  }

  stop() {
    clearInterval(this.pingTimer);
    if (this.socket) this.socket.close();
  }
}
