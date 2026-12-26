import { PALETTE, type ItemDef, type ToolStats } from '../../shared';

type Ctx = CanvasRenderingContext2D;

/** Miješa dvije #rrggbb boje; t = 0 daje prvu. */
function mix(a: string, b: string, t: number): string {
  const channel = (i: number): string => {
    const x = parseInt(a.slice(i, i + 2), 16);
    const y = parseInt(b.slice(i, i + 2), 16);
    return Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const dark = (c: string, t = 0.45): string => mix(c, PALETTE.ink, t);
const light = (c: string, t = 0.45): string => mix(c, '#fff6e2', t);

function shape(g: Ctx, d: string, color: string, outline = dark(color, 0.6)): void {
  const p = new Path2D(d);
  g.fillStyle = color;
  g.fill(p);
  g.strokeStyle = outline;
  g.lineWidth = 2.4;
  g.stroke(p);
}

function line(g: Ctx, d: string, color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke(new Path2D(d));
}

function dot(g: Ctx, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function glow(g: Ctx, x: number, y: number, r: number, color: string): void {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, `${color}cc`);
  grad.addColorStop(1, `${color}00`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function haft(g: Ctx, from: string, to: string): void {
  const wood = '#b07f57';
  line(g, `M${from}L${to}`, dark(wood, 0.65), 8);
  line(g, `M${from}L${to}`, wood, 4.6);
}

const TOOL_HEADS: Readonly<Record<ToolStats['kind'], (g: Ctx, c: string) => void>> = {
  // Kljun ptice: jedan dugi kljun i kratak protuuteg.
  pick(g, c) {
    haft(g, '15 53', '42 21');
    shape(g, 'M30 12Q50 8 60 34Q48 26 41 27L36 31L26 22Q24 15 30 12Z', c);
    line(g, 'M32 16Q46 14 54 25', light(c), 2.6);
  },
  // Srp okrenut prema van.
  axe(g, c) {
    haft(g, '17 55', '40 14');
    shape(g, 'M34 13L45 19Q41 28 46 38Q56 34 60 22Q62 48 40 48Q30 42 29 24Z', c);
    line(g, 'M42 44Q54 44 58 31', light(c), 2.6);
  },
  // Oblik lista.
  shovel(g, c) {
    haft(g, '12 54', '36 28');
    shape(g, 'M30 26Q32 10 54 9Q55 31 39 35Z', c);
    line(g, 'M36 29Q42 20 50 14', light(c), 2.4);
  },
  spear(g, c) {
    haft(g, '9 57', '42 22');
    shape(g, 'M36 21Q44 10 58 6Q55 20 44 29L42 23Z', c);
    line(g, 'M44 21L53 11', light(c), 2.4);
    shape(g, 'M35 26L39 30Q35 40 29 42Q33 35 31 30Z', PALETTE.coral);
  },
};

function drawTool(g: Ctx, d: ItemDef, tool: ToolStats): void {
  if (tool.tier === 3) glow(g, 45, 20, 18, d.color);
  TOOL_HEADS[tool.kind](g, d.color);
}

/** Crteži tvari i hrane po ključu predmeta, na mreži 64x64. */
const DRAWINGS: Readonly<Record<string, (g: Ctx, c: string) => void>> = {
  fiber(g, c) {
    line(g, 'M14 50Q22 24 48 12M20 54Q30 32 54 24M12 40Q20 20 36 10', dark(c, 0.5), 7);
    line(g, 'M14 50Q22 24 48 12M20 54Q30 32 54 24M12 40Q20 20 36 10', c, 4);
    line(g, 'M20 36Q30 36 34 45', PALETTE.amber, 5);
  },
  handle(g) {
    haft(g, '14 52', '50 14');
    line(g, 'M22 38L28 45M28 32L34 39M34 26L40 33', PALETTE.cream, 3.4);
  },
  ember(g, c) {
    glow(g, 32, 34, 30, c);
    shape(g, 'M12 42Q10 26 24 18Q36 10 48 22Q58 34 50 46Q38 56 22 52Z', '#4a2c38');
    line(g, 'M20 40L30 30L28 22M30 30L42 36L46 28M34 46L42 36', '#ffcf6b', 3.4);
  },
  raw_thunder(g, c) {
    shape(g, 'M10 40L20 20L38 12L54 26L50 46L30 54Z', dark(c, 0.35));
    shape(g, 'M20 20L38 12L36 28L24 34Z', c);
    shape(g, 'M36 28L54 26L50 46L40 42Z', light(c, 0.3));
  },
  thunder_bar(g, c) {
    shape(g, 'M8 40L18 24L48 18L56 28L48 44L16 50Z', dark(c, 0.3));
    shape(g, 'M18 24L48 18L56 28L24 35Z', light(c, 0.35));
    line(g, 'M34 24L30 28L38 28L33 32', PALETTE.ink, 2.4);
  },
  spark(g, c) {
    glow(g, 32, 32, 30, c);
    shape(g, 'M36 6L16 34L29 35L24 58L48 27L34 26Z', c);
    line(g, 'M34 14L23 31', '#ffffff', 2.4);
  },
  beacon_core(g, c) {
    glow(g, 32, 32, 32, c);
    shape(g, 'M32 6Q42 18 56 24Q50 44 32 58Q14 44 8 24Q22 18 32 6Z', PALETTE.violet);
    shape(g, 'M32 16Q38 25 46 28Q42 40 32 48Q22 40 18 28Q26 25 32 16Z', c);
    dot(g, 32, 31, 5, '#fffbe8');
  },
  down(g, c) {
    shape(g, 'M12 46Q6 34 18 28Q20 14 34 18Q48 12 50 26Q60 34 50 44Q42 54 32 48Q20 56 12 46Z', c, '#a99fc0');
    line(g, 'M22 36Q30 30 34 38M36 28Q44 26 46 34', '#c9bfe0', 2.8);
  },
  fog_silk(g, c) {
    line(g, 'M10 18Q32 6 54 18M10 30Q32 18 54 30M10 42Q32 30 54 42M10 54Q32 42 54 54', dark(c, 0.45), 7);
    line(g, 'M10 18Q32 6 54 18M10 30Q32 18 54 30M10 42Q32 30 54 42M10 54Q32 42 54 54', light(c, 0.25), 3.6);
  },
  berries(g, c) {
    line(g, 'M34 24Q36 12 48 8', '#3fa384', 4);
    shape(g, 'M36 18Q46 10 56 18Q48 26 36 18Z', '#3fc9a6');
    for (const [x, y] of [[22, 30], [40, 32], [30, 46]] as const) {
      dot(g, x, y, 11.5, dark(c, 0.55));
      dot(g, x, y, 9.8, c);
      dot(g, x - 3.5, y - 3.5, 2.8, light(c, 0.7));
    }
  },
  tuber(g, c) {
    line(g, 'M40 20Q44 10 54 8M42 22Q52 18 58 20', '#3fa384', 4);
    shape(g, 'M12 50Q4 38 18 28Q30 16 44 18Q50 32 38 42Q26 56 12 50Z', c);
    line(g, 'M20 38L25 42M30 28L34 33', dark(c, 0.4), 2.6);
  },
  roast_tuber(g, c) {
    line(g, 'M22 14Q18 9 22 4M34 12Q30 7 34 2', PALETTE.mist, 2.6);
    shape(g, 'M10 48Q4 34 20 26Q34 14 50 22Q60 36 46 46Q28 58 10 48Z', c);
    shape(g, 'M22 36Q32 28 44 30Q38 42 24 44Z', '#ffe0a0', '#8a4a20');
  },
  stew(g, c) {
    line(g, 'M24 18Q20 12 24 6M38 18Q34 12 38 6', PALETTE.mist, 2.8);
    shape(g, 'M8 28H56Q54 54 32 54Q10 54 8 28Z', PALETTE.slate);
    shape(g, 'M8 28Q32 18 56 28Q32 38 8 28Z', c);
    dot(g, 24, 28, 3, PALETTE.coral);
    dot(g, 37, 27, 3.4, '#3fc9a6');
  },
};

/** Crta predmet koji nije blok; nepoznat ključ dobiva brušeni kamenčić u svojoj boji. */
export function drawItem(g: Ctx, d: ItemDef): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (d.tool) drawTool(g, d, d.tool);
  else if (DRAWINGS[d.key]) DRAWINGS[d.key]!(g, d.color);
  else shape(g, 'M12 36L24 14L46 16L54 34L38 52L20 50Z', d.color);
}
