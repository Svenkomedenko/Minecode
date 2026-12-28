import type { Sound, SoundBank } from './bank';
import { PLAYLISTS, type Playlist } from './mix';

interface Voice { name: string; source: AudioBufferSourceNode; gain: GainNode; startedAt: number; length: number }

const FADE = 2.4;
/** Nakon toliko ponavljanja iste skladbe na red dolazi sljedeća s popisa. */
const REPEATS = 3;

/** Jedna skladba svira, druga se pretapa; dekodirana glazba zauzima oko 35 MB pa se ne čuva dulje nego što treba. */
export class MusicPlayer {
  private voice: Voice | null = null;
  private list: Playlist | null = null;
  private index = 0;
  private wanted: string | null = null;
  private loading: string | null = null;
  private retryAt = 0;
  private disposed = false;

  constructor(private readonly ctx: AudioContext, private readonly bank: SoundBank, private readonly out: AudioNode) {}

  play(list: Playlist | null): void {
    if (list === this.list) return;
    this.list = list;
    this.index = 0;
    this.wanted = list ? PLAYLISTS[list][0] ?? null : null;
  }

  update(): void {
    const now = this.ctx.currentTime;
    const v = this.voice;
    if (v && this.list && v.name === this.wanted && PLAYLISTS[this.list].length > 1 && now - v.startedAt > v.length * REPEATS - FADE) {
      const names = PLAYLISTS[this.list];
      this.index = (this.index + 1) % names.length;
      this.wanted = names[this.index] ?? null;
    }
    if (v && this.wanted === null) this.stop(v);
    if (this.wanted && this.wanted !== this.voice?.name && this.loading === null && now >= this.retryAt) void this.start(this.wanted);
  }

  dispose(): void {
    this.disposed = true;
    if (this.voice) { this.voice.source.stop(); this.voice.source.disconnect(); this.voice.gain.disconnect(); this.voice = null; }
  }

  private async start(name: string): Promise<void> {
    this.loading = name;
    try {
      const s = await this.bank.load(name);
      // Dok se skladba učitavala igrač je možda već otišao drugamo.
      if (!this.disposed && this.wanted === name) this.swap(name, s);
    } catch {
      this.retryAt = this.ctx.currentTime + 20;
    } finally {
      this.loading = null;
    }
  }

  private swap(name: string, s: Sound): void {
    if (this.voice) this.stop(this.voice);
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = s.buffer;
    source.loop = true; source.loopStart = s.start; source.loopEnd = s.end;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(s.info.jacina, now + FADE);
    source.connect(gain).connect(this.out);
    source.start(now, s.start);
    this.voice = { name, source, gain, startedAt: now, length: s.end - s.start };
  }

  private stop(v: Voice): void {
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, FADE / 4);
    v.source.onended = () => { v.source.disconnect(); v.gain.disconnect(); };
    v.source.stop(now + FADE * 1.6);
    if (this.voice === v) this.voice = null;
  }
}
