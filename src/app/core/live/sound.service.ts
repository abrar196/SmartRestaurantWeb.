import { Injectable, signal } from '@angular/core';

const KEY = 'srm.sound';

/**
 * Short notification chimes made with the Web Audio API (no sound files).
 * Browsers only allow sound after the user has clicked something on the page.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  readonly enabled = signal(localStorage.getItem(KEY) !== 'off');
  private ctx: AudioContext | null = null;

  toggle(): void {
    this.enabled.update((v) => !v);
    localStorage.setItem(KEY, this.enabled() ? 'on' : 'off');
    if (this.enabled()) this.chime('ok');
  }

  /** 'new' = two rising notes (new ticket), 'ok' = bright double (order ready), 'warn' = low note (late/alert). */
  chime(kind: 'new' | 'ok' | 'warn' = 'new'): void {
    if (!this.enabled()) return;
    try {
      this.ctx ??= new AudioContext();
      const notes = kind === 'new' ? [660, 880] : kind === 'ok' ? [880, 1175] : [330, 262];
      notes.forEach((freq, i) => this.tone(freq, this.ctx!.currentTime + i * 0.16));
    } catch {
      /* audio not available: ignore */
    }
  }

  private tone(freq: number, at: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.4);
  }
}
