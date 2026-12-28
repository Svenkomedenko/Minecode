/** Učitavanje zvukova: popis, izbor formata i dekodiranje. */

export interface SoundInfo {
  vrsta: 'petlja' | 'jednokratno' | 'glazba';
  /** Točno trajanje u sekundama; kod petlje je to i njezina duljina. */
  trajanje: number;
  /** Predložena jačina 0..1. */
  jacina: number;
}

interface Manifest { rubPricuve: number; zvukovi: Record<string, SoundInfo> }

export interface Sound {
  buffer: AudioBuffer;
  info: SoundInfo;
  /** Dio spremnika koji se svira odnosno ponavlja. */
  start: number;
  end: number;
}

export class SoundBank {
  private manifest: Manifest | null = null;
  /** Safari prije 18.4 ne zna Ogg Vorbis; tada se prelazi na manje datoteke MP3. */
  private fallback = false;
  private opening: Promise<void> | null = null;
  private readonly abort = new AbortController();

  constructor(private readonly ctx: BaseAudioContext, private readonly base: string) {}

  open(): Promise<void> {
    this.opening ??= this.readManifest().catch((e: unknown) => { this.opening = null; throw e; });
    return this.opening;
  }

  private async readManifest(): Promise<void> {
    this.fallback = typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') === '';
    const r = await fetch(`${this.base}zvukovi.json`, { signal: this.abort.signal });
    if (!r.ok) throw new Error(`Popis zvukova: ${r.status}`);
    this.manifest = await r.json() as Manifest;
  }

  names(kind: SoundInfo['vrsta']): string[] {
    const z = this.manifest?.zvukovi ?? {};
    return Object.keys(z).filter((k) => z[k]?.vrsta === kind);
  }

  async load(name: string): Promise<Sound> {
    await this.open();
    const info = this.manifest?.zvukovi[name];
    if (!info) throw new Error(`Nepoznat zvuk: ${name}`);
    const mp3 = this.fallback;
    try {
      return await this.fetchAs(name, info, mp3);
    } catch (e) {
      if (mp3 || this.abort.signal.aborted) throw e;
      // canPlayType ponegdje obeća Ogg koji decodeAudioData potom odbije.
      const s = await this.fetchAs(name, info, true);
      this.fallback = true;
      return s;
    }
  }

  dispose(): void { this.abort.abort(); }

  private async fetchAs(name: string, info: SoundInfo, mp3: boolean): Promise<Sound> {
    const r = await fetch(`${this.base}${mp3 ? `pricuva/${name}.mp3` : `${name}.ogg`}`, { signal: this.abort.signal });
    if (!r.ok) throw new Error(`Zvuk ${name}: ${r.status}`);
    const buffer = await this.ctx.decodeAudioData(await r.arrayBuffer());
    const start = mp3 && info.vrsta !== 'jednokratno' ? this.manifest?.rubPricuve ?? 0 : 0;
    return { buffer, info, start, end: Math.min(buffer.duration, start + info.trajanje) };
  }
}
