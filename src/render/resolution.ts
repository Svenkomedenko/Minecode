/** Okvir dulji od ovoga (oko 47 FPS) znači da uređaj ne stiže crtati u ritmu zaslona. */
const SLOW_FRAME = 0.021;
const WINDOW = 90;
const SLOW_SHARE = 0.6;
/** Jedan spor niz može biti učitavanje; tek dva uzastopna znače da je slika prevelika. */
const PATIENCE = 2;
const STEP = 0.8;

/**
 * Smanjuje razlučivost kad je crtanje trajno presporo. Nikad je ne vraća sam, jer bi slika tada
 * stalno skakala između dviju oštrina; vraća je promjena kvalitete u postavkama.
 */
export class ResolutionGovernor {
  private scale = 1;
  private frames = 0;
  private slow = 0;
  private strikes = 0;

  reset(): void {
    this.scale = 1;
    this.frames = this.slow = this.strikes = 0;
  }

  /** Omjer za crtanje; ne ide ispod 1 jer bi sitni tekst i ikone u prizoru postali nečitki. */
  ratio(wanted: number): number {
    return wanted <= 1 ? wanted : Math.max(1, wanted * this.scale);
  }

  /** Bilježi okvir i javlja treba li ponovno postaviti veličinu platna. */
  sample(dt: number, wanted: number): boolean {
    if (this.ratio(wanted) <= 1) return false;
    this.frames++;
    if (dt > SLOW_FRAME) this.slow++;
    if (this.frames < WINDOW) return false;
    this.strikes = this.slow > WINDOW * SLOW_SHARE ? this.strikes + 1 : 0;
    this.frames = this.slow = 0;
    if (this.strikes < PATIENCE) return false;
    this.strikes = 0;
    this.scale *= STEP;
    return true;
  }
}
