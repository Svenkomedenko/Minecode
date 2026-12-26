import { blockDef, itemDef, type BlockDef, type IIconProvider, type ITextureSource, type ItemId, type TextureKey } from '../../shared';
import { drawItem } from './items';

const SIZE = 96;
type Ctx = CanvasRenderingContext2D;

/** Kocka u izometriji: vrh, lijeva i desna stranica unutar zaobljenog šesterokuta. */
const HALF = 37;
const RISE = 19;
const TOP = 7;
const DROP = 43;
const CORNER = 9;

function context(size: number): Ctx | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/** Bez 2D platna ikona je obojeni list, da ranac ostane čitljiv. */
function plainIcon(color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M10 54Q6 12 54 10Q58 52 10 54Z" fill="${color}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

class IconProvider implements IIconProvider {
  private readonly icons = new Map<ItemId, string>();
  private readonly tiles = new Map<TextureKey, HTMLCanvasElement>();

  constructor(private readonly textures: ITextureSource) {}

  icon(item: ItemId): string {
    let url = this.icons.get(item);
    if (url === undefined) this.icons.set(item, (url = this.draw(item)));
    return url;
  }

  private draw(item: ItemId): string {
    const def = itemDef(item);
    const g = context(SIZE);
    if (!g) return plainIcon(def.color);
    const block = def.block === undefined ? null : blockDef(def.block);
    if (block?.textures) {
      if (block.shape === 'cross') this.drawPlant(g, block.textures.side);
      else this.drawCube(g, block, block.textures);
    } else {
      g.scale(SIZE / 64, SIZE / 64);
      drawItem(g, def);
    }
    return g.canvas.toDataURL();
  }

  private tile(key: TextureKey): HTMLCanvasElement {
    let canvas = this.tiles.get(key);
    if (!canvas) {
      const size = this.textures.size;
      const g = context(size)!;
      const image = g.createImageData(size, size);
      image.data.set(this.textures.pixels(key));
      g.putImageData(image, 0, 0);
      this.tiles.set(key, (canvas = g.canvas));
    }
    return canvas;
  }

  private drawPlant(g: Ctx, key: TextureKey): void {
    g.imageSmoothingEnabled = false;
    g.drawImage(this.tile(key), 6, 4, 84, 84);
  }

  private drawCube(g: Ctx, block: BlockDef, tex: NonNullable<BlockDef['textures']>): void {
    const mid = SIZE / 2;
    const left = mid - HALF;
    const right = mid + HALF;
    const shoulder = TOP + RISE;
    const outline: [number, number][] = [
      [mid, TOP], [right, shoulder], [right, shoulder + DROP], [mid, shoulder + RISE + DROP], [left, shoulder + DROP], [left, shoulder],
    ];
    g.save();
    const edge = new Path2D();
    outline.forEach(([x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length]!;
      if (i === 0) edge.moveTo((outline[5]![0] + x) / 2, (outline[5]![1] + y) / 2);
      edge.arcTo(x, y, nx, ny, CORNER);
    });
    edge.closePath();
    g.clip(edge);
    g.imageSmoothingEnabled = false;
    const s = this.textures.size;
    this.face(g, tex.side, [HALF / s, RISE / s, 0, DROP / s, left, shoulder], 'rgba(27,33,56,.22)');
    this.face(g, tex.side, [HALF / s, -RISE / s, 0, DROP / s, mid, shoulder + RISE], 'rgba(27,33,56,.48)');
    this.face(g, tex.top, [HALF / s, -RISE / s, HALF / s, RISE / s, left, shoulder], block.light > 0 ? 'rgba(255,246,226,.12)' : 'rgba(0,0,0,0)');
    g.strokeStyle = 'rgba(255,246,226,.4)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(left, shoulder);
    g.lineTo(mid, shoulder + RISE);
    g.lineTo(right, shoulder);
    g.moveTo(mid, shoulder + RISE);
    g.lineTo(mid, shoulder + RISE + DROP);
    g.stroke();
    g.strokeStyle = 'rgba(255,246,226,.28)';
    g.lineWidth = 3;
    g.stroke(edge);
    g.restore();
  }

  private face(g: Ctx, key: TextureKey, m: [number, number, number, number, number, number], shade: string): void {
    const s = this.textures.size;
    g.save();
    g.transform(...m);
    g.drawImage(this.tile(key), 0, 0);
    g.fillStyle = shade;
    g.fillRect(0, 0, s, s);
    g.restore();
  }
}

export const createIconProvider = (textures: ITextureSource): IIconProvider => new IconProvider(textures);
