import {
  BoxGeometry, Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, MeshLambertMaterial,
  PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { B, PALETTE, blockDef, hash3 } from './shared';

// Faza 0: jedan otok iz registra blokova dokazuje da se alatni lanac pokreće.
const canvas = document.querySelector<HTMLCanvasElement>('#scena')!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
const scene = new Scene();
scene.background = new Color(PALETTE.storm);
scene.add(new HemisphereLight(PALETTE.frost, PALETTE.ink, 2));
const sun = new DirectionalLight(PALETTE.cream, 2);
sun.position.set(3, 6, 2);
scene.add(sun);

const cells: [number, number, number, number][] = [];
for (let x = -9; x <= 9; x++)
  for (let z = -9; z <= 9; z++) {
    const r = Math.hypot(x, z) + (hash3(5, x, 0, z) % 100) / 80;
    if (r > 9) continue;
    const depth = Math.ceil((9 - r) * 0.8) + 1;
    for (let y = 0; y < depth; y++)
      cells.push([x, -y, z, y === 0 ? B.MOSS_TEAL : y < 3 ? B.LOAM : B.STORMSTONE]);
  }
const island = new InstancedMesh(new BoxGeometry(), new MeshLambertMaterial(), cells.length);
cells.forEach(([x, y, z, id], i) => {
  island.setMatrixAt(i, new Matrix4().makeTranslation(x, y, z));
  island.setColorAt(i, new Color(blockDef(id).color));
});
scene.add(island);

const camera = new PerspectiveCamera(50, 1, 0.1, 200);
function resize(): void {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop((t) => {
  camera.position.set(Math.sin(t / 5000) * 26, 12, Math.cos(t / 5000) * 26);
  camera.lookAt(0, -2, 0);
  renderer.render(scene, camera);
  document.documentElement.dataset.ready = '1';
});
