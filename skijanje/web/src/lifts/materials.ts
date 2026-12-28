import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial, Vector2 } from 'three';

/** Staklo kabine: dvostrano i jedva obojeno, jer igrač kroz njega gleda planinu. */
export function createGlassMaterial(): MeshLambertMaterial {
  return new MeshLambertMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide });
}

export type CableMaterial = MeshBasicMaterial & { userData: { pixel: { value: number }; size: Vector2 } };

/**
 * Uže kao traka okrenuta kameri. Tanja je od točke zaslona već na dvadesetak metara, pa se širi na jednu točku,
 * a prozirnost joj pada koliko je proširena: tako ne treperi i ne postaje deblja od stvarne.
 */
export function createCableMaterial(): CableMaterial {
  const material = Object.assign(new MeshBasicMaterial({ color: 0x24282e, transparent: true, depthWrite: false, side: DoubleSide }), {
    userData: { pixel: { value: 0.001 }, size: new Vector2() },
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPixelSize = material.userData.pixel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 along;
attribute vec2 side;
uniform float uPixelSize;
varying float vCover;`)
      .replace('#include <begin_vertex>', `vec3 toEye = cameraPosition - position;
float reach = length(toEye);
float half_ = max(side.y, reach * uPixelSize * 0.62);
vCover = clamp(side.y / half_, 0.0, 1.0);
vec3 across = cross(along, toEye);
vec3 transformed = position + across / max(length(across), 1e-4) * side.x * half_;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCover;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= mix(0.3, 1.0, vCover);');
  };
  return material;
}
