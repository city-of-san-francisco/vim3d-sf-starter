/**
 * The material trees wear.
 *
 * A tree here is a trunk and a few lumpy balls, and under the plain material that is what
 * it looks like. This one makes the balls read as leaves. Their colour is broken into
 * clumps of light and shade, brighter on top than underneath. Their surface is roughened
 * so the light catches it unevenly. Crowns sway and shiver in the wind off the ocean. And
 * a crown with the sun behind it glows, because a leaf lets light through: the test is
 * whether the far side of the crown is in the sun, not whether this side is.
 *
 * Which vertices are leaves is carried by the `leaf` attribute; trunks have 0.
 */
import * as THREE from 'three';
/** How far through a crown the light is taken to come, in metres. */
const THROUGH = 4.5;
export function createFoliageMaterial(sky, time, solid) {
    // The edge of a crown is cut ragged, and the cut is smoothed by the same four samples a pixel that smooth every other edge.
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, alphaTest: 0.5, alphaToCoverage: true });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { tSolid: { value: solid }, uTime: time, uLightDir: { value: sky.lightDir } });
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 matl;
        attribute float leaf;
        attribute vec3 mass;
        uniform float uTime;
        uniform vec3 uLightDir;
        varying vec3 vMatl;
        varying float vLeaf;
        varying vec3 vLeafPos;
        varying float vLeafUp;
        varying vec3 vLump;
        varying float vDeep;
        varying vec4 vThrough;`)
            // A leaf is lit as part of its crown, not as part of the lump it was modelled in. The lump still gives the outline.
            .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        vec3 fLump = objectNormal;
        float fIn = length(mass);
        vDeep = 1.0;
        if (fIn > 0.01 && leaf > 0.75) { objectNormal = normalize(mix(objectNormal, mass / fIn, 0.72)); vDeep = fIn; }`)
            .replace('#include <defaultnormal_vertex>', /* glsl */ `#include <defaultnormal_vertex>
        #ifdef USE_INSTANCING
          fLump = mat3(instanceMatrix) * (fLump / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));
        #endif
        vLump = normalMatrix * fLump;`)
            // A tree's own colour is its season, and the season is in the leaves. Bark keeps only how light or dark the tree is.
            .replace('#include <color_vertex>', /* glsl */ `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          if (leaf < 0.25) vColor.rgb = vColor.rgb / max(instanceColor.rgb, vec3(0.001)) * min(1.2, dot(instanceColor.rgb, vec3(0.3333)));
        #endif`)
            .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vMatl = matl; vLeaf = leaf;
        #ifdef USE_INSTANCING
          vec3 fBase = instanceMatrix[3].xyz;
        #else
          vec3 fBase = vec3(0.0);
        #endif
        // The whole tree leans and recovers, more the higher up; gusts cross the city slowly; the leaves shiver on top of that.
        float fPhase = fBase.x * 0.071 + fBase.z * 0.053, fGust = 0.55 + 0.45 * sin(uTime * 0.31 + fBase.x * 0.004 + fBase.z * 0.003);
        float fBend = pow(max(transformed.y, 0.0) * 0.1, 2.0) * fGust;
        transformed.x += (sin(uTime * 1.3 + fPhase) + 0.4 * sin(uTime * 3.1 + fPhase * 1.7)) * 0.11 * fBend;
        transformed.z += (cos(uTime * 1.1 + fPhase * 1.3) + 0.4 * sin(uTime * 2.7 + fPhase)) * 0.08 * fBend;
        transformed += normal * leaf * 0.035 * sin(uTime * 4.3 + position.x * 5.1 + position.y * 3.7 + position.z * 4.3 + fPhase) * fGust;`)
            .replace('#include <shadowmap_vertex>', /* glsl */ `#include <shadowmap_vertex>
        #ifdef USE_INSTANCING
          vec4 fWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vLeafUp = normalize(mat3(instanceMatrix) * objectNormal).y;
        #else
          vec4 fWorld = modelMatrix * vec4(transformed, 1.0);
          vLeafUp = objectNormal.y;
        #endif
        vLeafPos = fWorld.xyz;
        vThrough = vec4(0.0);
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          vThrough = directionalShadowMatrix[0] * vec4(fWorld.xyz + uLightDir * ${THROUGH.toFixed(1)}, 1.0);
        #endif`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', /* glsl */ `#include <common>
        uniform highp sampler3D tSolid;
        varying vec3 vMatl;
        varying float vLeaf;
        varying vec3 vLeafPos;
        varying float vLeafUp;
        varying vec3 vLump;
        varying float vDeep;
        varying vec4 vThrough;`)
            .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // Clumps of leaves, in two sizes. The noise is solid, so it has no grain: a flat pattern laid through a crown shows as
        // streaks wherever the crown's surface runs along it. Past the distance where a clump is smaller than a pixel it
        // settles to its average.
        vec4 fClump = texture(tSolid, vLeafPos / 4.6);
        float fNear = 1.0 - smoothstep(0.1, 0.4, length(fwidth(vLeafPos)));
        float fDapple = mix(0.4, fClump.g * 0.6 + fClump.b * 0.4, fNear);
        float fTop = smoothstep(-0.7, 0.9, vLeafUp);
        diffuseColor.rgb *= mix(1.0, (0.46 + 1.0 * fDapple) * mix(0.6, 1.2, fTop), vLeaf);
        // Leaves deep in the crown are in the shade of the ones outside them.
        diffuseColor.rgb *= mix(0.4, 1.0, vDeep);
        // And each spray is its own shade of green.
        diffuseColor.rgb *= mix(1.0, 0.72 + 0.6 * texture(tSolid, vLeafPos / 0.47).g, vLeaf * (1.0 - smoothstep(0.012, 0.06, length(fwidth(vLeafPos)))));
        // Leaves in the light are yellower than the shade inside the crown.
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.2, 1.1, 0.7), vLeaf * fDapple * fTop * 0.6);`)
            // Seen edge on, a ball of leaves is mostly gaps. Where the surface turns away from the eye it is cut out along the
            // clumps, which gives a crown a broken outline and shows the lumps behind through it.
            .replace('#include <alphatest_fragment>', /* glsl */ `
        float fFace = abs(dot(normalize(vLump), normalize(vViewPosition)));
        float fGap = mix(0.4, texture(tSolid, vLeafPos / 3.1 + 0.37).g * 0.65 + texture(tSolid, vLeafPos / 1.9).b * 0.35, 1.0 - smoothstep(0.1, 0.4, length(fwidth(vLeafPos))));
        // Close to, the outline is cut again at the size of a spray of leaves.
        fGap += (texture(tSolid, vLeafPos / 0.52 + 0.19).b - 0.3) * 0.5 * (1.0 - smoothstep(0.012, 0.05, length(fwidth(vLeafPos))));
        // The outermost rim always goes: that is where the flat faces a lump is made of would show as corners.
        diffuseColor.a = vLeaf > 0.75 ? 0.5 + (fFace - 0.27 - 0.42 * fGap) * 4.0 : 1.0;
        #include <alphatest_fragment>`)
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(vMatl.x, 0.6, vLeaf * 0.6), 0.04, 1.0);')
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMatl.y;')
            .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec4 fGrain = texture(tSolid, vLeafPos / 2.7 + 0.11);
        normal = normalize(normal + (vec3(fGrain.r, fGrain.g, fGrain.b) - vec3(0.5, 0.4, 0.4)) * 1.1 * vLeaf * fNear);`)
            .replace('#include <lights_fragment_begin>', /* glsl */ `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        {
          float fLit = 1.0;
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            if (receiveShadow) fLit = getShadow(directionalShadowMap[0], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vThrough);
          #endif
          // Light through the leaves shows most looking toward the sun, and most at the thin edge of a crown.
          vec3 fL = directionalLights[0].direction;
          float fBack = pow(saturate(dot(geometryViewDir, -fL)), 2.0), fThin = 0.3 + 0.7 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 1.5);
          float fFar = saturate(dot(-geometryNormal, fL) * 0.5 + 0.5);
          reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.25, 1.2, 0.5) * (RECIPROCAL_PI * fLit * vLeaf * (fBack * fThin * 1.1 + fFar * 0.2));
        }
        #endif`);
    };
    material.customProgramCacheKey = () => 'foliage7';
    return material;
}
