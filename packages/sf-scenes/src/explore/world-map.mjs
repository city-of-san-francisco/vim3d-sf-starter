/**
 * The square of the city that the sea, the swell and the fog are worked out over. Every map
 * of it (sea bed, water level, swell, the fog's reach) covers the same square, `side` metres
 * on a side and centred on `centre`, in the scene's own metres (x east, z south).
 */
import * as THREE from 'three';

export function createWorldUniform(centre = [0, 0], side = 16000) {
    return { value: new THREE.Vector3(centre[0], centre[1], side) };
}

/** Declares `uWorld` and `vec2 worldUv(vec2 xz)`: where a point of the ground falls on the city's maps, 0 to 1 across. */
export const WORLD_GLSL = /* glsl */ `
uniform vec3 uWorld;
vec2 worldUv(vec2 xz) { return (xz - uWorld.xy) / uWorld.z + 0.5; }
`;
