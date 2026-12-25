import * as THREE from 'three';
import {SimplexNoise} from 'three/examples/jsm/math/SimplexNoise.js';
import {FullScreenQuad, Pass} from 'three/examples/jsm/postprocessing/Pass.js';

/*
 * Ground-truth ambient occlusion for the WebGL post-processing. three.js dropped its `GTAOPass` for WebGL in r188: this
 * is that pass as of r187 (with `GTAOShader` and `PoissonDenoiseShader`), reduced to what the presentation pipeline uses:
 * a perspective camera, normals from its own geometry pass and no debug outputs.
 *
 * Copyright © 2010-2026 three.js authors, under the MIT License (https://github.com/mrdoob/three.js/blob/r187/LICENSE).
 */

/** How the occlusion is measured: the presentation's values are in `presentation.ts`. */
export interface GtaoParameters {
    /** How far (m) a surface looks for occluders. */
    readonly radius: number;
    /** Above 1, the samples crowd near the surface. */
    readonly distanceExponent: number;
    /** How thick (m) what the depth buffer shows is taken to be. */
    readonly thickness: number;
    /** The exponent of the occlusion: higher is darker. */
    readonly scale: number;
}

const OcclusionSamples = 16;
const DenoiseSamples = 16;
const DenoiseRings = 2;
const DenoiseNoiseSize = 64;
const MagicSquareSize = 5;

const VertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const OcclusionShader = /* glsl */ `
varying vec2 vUv;
uniform highp sampler2D tNormal;
uniform highp sampler2D tDepth;
uniform sampler2D tNoise;
uniform vec2 resolution;
uniform mat4 cameraProjectionMatrix;
uniform mat4 cameraProjectionMatrixInverse;
uniform float radius;
uniform float distanceExponent;
uniform float thickness;
uniform float distanceFallOff;
uniform float scale;

#include <common>
#include <packing>

vec3 getViewPosition(const vec2 screenPosition, const float depth) {
    vec4 viewSpacePosition = cameraProjectionMatrixInverse * vec4(vec3(screenPosition, depth) * 2.0 - 1.0, 1.0);
    return viewSpacePosition.xyz / viewSpacePosition.w;
}

float getDepth(const vec2 uv) {
    return textureLod(tDepth, uv.xy, 0.0).r;
}

vec3 getViewNormal(const vec2 uv) {
    return unpackRGBToNormal(textureLod(tNormal, uv, 0.).rgb);
}

vec3 getSceneUvAndDepth(vec3 sampleViewPos) {
    vec4 sampleClipPos = cameraProjectionMatrix * vec4(sampleViewPos, 1.);
    vec2 sampleUv = sampleClipPos.xy / sampleClipPos.w * 0.5 + 0.5;
    return vec3(sampleUv, getDepth(sampleUv));
}

void main() {
    float depth = getDepth(vUv.xy);

    if (depth >= 1.0) {
        discard;
        return;
    }

    vec3 viewPos = getViewPosition(vUv, depth);
    vec3 viewNormal = getViewNormal(vUv);

    vec2 noiseResolution = vec2(textureSize(tNoise, 0));
    vec2 noiseUv = vUv * resolution / noiseResolution;
    vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);
    vec3 randomVec = noiseTexel.xyz * 2.0 - 1.0;
    vec3 tangent = normalize(vec3(randomVec.xy, 0.));
    vec3 bitangent = vec3(-tangent.y, tangent.x, 0.);
    mat3 kernelMatrix = mat3(tangent, bitangent, vec3(0., 0., 1.));

    const int DIRECTIONS = SAMPLES < 30 ? 3 : 5;
    const int STEPS = (SAMPLES + DIRECTIONS - 1) / DIRECTIONS;
    float ao = 0.0;
    for (int i = 0; i < DIRECTIONS; ++i) {

        float angle = float(i) / float(DIRECTIONS) * PI;
        vec4 sampleDir = vec4(cos(angle), sin(angle), 0., 0.5 + 0.5 * noiseTexel.w);
        sampleDir.xyz = normalize(kernelMatrix * sampleDir.xyz);

        vec3 viewDir = normalize(-viewPos.xyz);
        vec3 sliceBitangent = normalize(cross(sampleDir.xyz, viewDir));
        vec3 sliceTangent = cross(sliceBitangent, viewDir);
        vec3 normalInSlice = normalize(viewNormal - sliceBitangent * dot(viewNormal, sliceBitangent));

        vec3 tangentToNormalInSlice = cross(normalInSlice, sliceBitangent);
        vec2 cosHorizons = vec2(dot(viewDir, tangentToNormalInSlice), dot(viewDir, -tangentToNormalInSlice));

        for (int j = 0; j < STEPS; ++j) {
            vec3 sampleViewOffset = sampleDir.xyz * radius * sampleDir.w * pow(float(j + 1) / float(STEPS), distanceExponent);

            vec3 sampleSceneUvDepth = getSceneUvAndDepth(viewPos + sampleViewOffset);
            vec3 sampleSceneViewPos = getViewPosition(sampleSceneUvDepth.xy, sampleSceneUvDepth.z);
            vec3 viewDelta = sampleSceneViewPos - viewPos;
            if (abs(viewDelta.z) < thickness) {
                float sampleCosHorizon = dot(viewDir, normalize(viewDelta));
                cosHorizons.x += max(0., (sampleCosHorizon - cosHorizons.x) * mix(1., 2. / float(j + 2), distanceFallOff));
            }

            sampleSceneUvDepth = getSceneUvAndDepth(viewPos - sampleViewOffset);
            sampleSceneViewPos = getViewPosition(sampleSceneUvDepth.xy, sampleSceneUvDepth.z);
            viewDelta = sampleSceneViewPos - viewPos;
            if (abs(viewDelta.z) < thickness) {
                float sampleCosHorizon = dot(viewDir, normalize(viewDelta));
                cosHorizons.y += max(0., (sampleCosHorizon - cosHorizons.y) * mix(1., 2. / float(j + 2), distanceFallOff));
            }
        }

        vec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);
        float nx = dot(normalInSlice, sliceTangent);
        float ny = dot(normalInSlice, viewDir);
        float nxb = 1. / 2. * (acos(cosHorizons.y) - acos(cosHorizons.x) + sinHorizons.x * cosHorizons.x - sinHorizons.y * cosHorizons.y);
        float nyb = 1. / 2. * (2. - cosHorizons.x * cosHorizons.x - cosHorizons.y * cosHorizons.y);
        float occlusion = nx * nxb + ny * nyb;
        ao += occlusion;
    }

    ao = clamp(ao / float(DIRECTIONS), 0., 1.);
    ao = pow(ao, scale);

    gl_FragColor = vec4(vec3(ao), 1.);
}`;

const DenoiseShader = /* glsl */ `
varying vec2 vUv;

uniform sampler2D tDiffuse;
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform sampler2D tNoise;
uniform vec2 resolution;
uniform mat4 cameraProjectionMatrixInverse;
uniform float lumaPhi;
uniform float depthPhi;
uniform float normalPhi;
uniform float radius;

#include <common>
#include <packing>

float getLuminance(const in vec3 a) {
    return dot(vec3(0.2125, 0.7154, 0.0721), a);
}

const vec3 poissonDisk[SAMPLES] = SAMPLE_VECTORS;

vec3 getViewPosition(const vec2 screenPosition, const float depth) {
    vec4 viewSpacePosition = cameraProjectionMatrixInverse * vec4(vec3(screenPosition, depth) * 2.0 - 1.0, 1.0);
    return viewSpacePosition.xyz / viewSpacePosition.w;
}

float getDepth(const vec2 uv) {
    return textureLod(tDepth, uv.xy, 0.0).r;
}

vec3 getViewNormal(const vec2 uv) {
    return unpackRGBToNormal(textureLod(tNormal, uv, 0.).rgb);
}

void denoiseSample(in vec3 center, in vec3 viewNormal, in vec3 viewPos, in vec2 sampleUv, inout vec3 denoised, inout float totalWeight) {
    vec4 sampleTexel = textureLod(tDiffuse, sampleUv, 0.0);
    float sampleDepth = getDepth(sampleUv);
    vec3 sampleNormal = getViewNormal(sampleUv);
    vec3 neighborColor = sampleTexel.rgb;
    vec3 viewPosSample = getViewPosition(sampleUv, sampleDepth);

    float normalDiff = dot(viewNormal, sampleNormal);
    float normalSimilarity = pow(max(normalDiff, 0.), normalPhi);
    float lumaDiff = abs(getLuminance(neighborColor) - getLuminance(center));
    float lumaSimilarity = max(1.0 - lumaDiff / lumaPhi, 0.0);
    float depthDiff = abs(dot(viewPos - viewPosSample, viewNormal));
    float depthSimilarity = max(1. - depthDiff / depthPhi, 0.);
    float w = lumaSimilarity * depthSimilarity * normalSimilarity;

    denoised += w * neighborColor;
    totalWeight += w;
}

void main() {
    float depth = getDepth(vUv.xy);
    vec3 viewNormal = getViewNormal(vUv);
    if (depth == 1. || dot(viewNormal, viewNormal) == 0.) {
        discard;
        return;
    }
    vec4 texel = textureLod(tDiffuse, vUv, 0.0);
    vec3 center = texel.rgb;
    vec3 viewPos = getViewPosition(vUv, depth);

    vec2 noiseResolution = vec2(textureSize(tNoise, 0));
    vec2 noiseUv = vUv * resolution / noiseResolution;
    vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);
    vec2 noiseVec = vec2(sin(noiseTexel.x * 2. * PI), cos(noiseTexel.x * 2. * PI));
    mat2 rotationMatrix = mat2(noiseVec.x, -noiseVec.y, noiseVec.x, noiseVec.y);

    float totalWeight = 1.0;
    vec3 denoised = texel.rgb;
    for (int i = 0; i < SAMPLES; i++) {
        vec3 sampleDir = poissonDisk[i];
        vec2 offset = rotationMatrix * (sampleDir.xy * (1. + sampleDir.z * (radius - 1.)) / resolution);
        vec2 sampleUv = vUv + offset;
        denoiseSample(center, viewNormal, viewPos, sampleUv, denoised, totalWeight);
    }

    if (totalWeight > 0.) {
        denoised /= totalWeight;
    }
    gl_FragColor = vec4(denoised, 1.);
}`;

const BlendShader = /* glsl */ `
uniform sampler2D tDiffuse;
varying vec2 vUv;

void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
}`;

/** Darkens the frame by the ambient occlusion of the scene's meshes (points and lines cast none). */
export class GtaoPass extends Pass {
    private readonly normalTarget: THREE.WebGLRenderTarget;
    private readonly occlusionTarget: THREE.WebGLRenderTarget;
    private readonly denoisedTarget: THREE.WebGLRenderTarget;
    private readonly occlusionNoise = magicSquareNoise(MagicSquareSize);
    private readonly denoiseNoise = simplexNoise(DenoiseNoiseSize);
    private readonly normalMaterial = new THREE.MeshNormalMaterial({blending: THREE.NoBlending});
    private readonly occlusionMaterial: THREE.ShaderMaterial;
    private readonly denoiseMaterial: THREE.ShaderMaterial;
    private readonly copyMaterial: THREE.ShaderMaterial;
    private readonly blendMaterial: THREE.ShaderMaterial;
    private readonly quad = new FullScreenQuad();
    private readonly clearColor = new THREE.Color();

    public constructor(
        private readonly scene: THREE.Scene,
        private readonly camera: THREE.PerspectiveCamera,
        width: number,
        height: number,
        parameters: GtaoParameters,
    ) {
        super();
        const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedInt248Type);
        depthTexture.format = THREE.DepthStencilFormat;
        this.normalTarget = new THREE.WebGLRenderTarget(width, height, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            type: THREE.HalfFloatType,
            depthTexture,
        });
        this.occlusionTarget = new THREE.WebGLRenderTarget(width, height, {type: THREE.HalfFloatType, depthBuffer: false});
        this.denoisedTarget = this.occlusionTarget.clone();

        const geometry = {tNormal: {value: this.normalTarget.texture}, tDepth: {value: depthTexture}};
        this.occlusionMaterial = passMaterial(
            OcclusionShader,
            {
                ...geometry,
                tNoise: {value: this.occlusionNoise},
                resolution: {value: new THREE.Vector2(width, height)},
                cameraProjectionMatrix: {value: new THREE.Matrix4()},
                cameraProjectionMatrixInverse: {value: new THREE.Matrix4()},
                radius: {value: parameters.radius},
                distanceExponent: {value: parameters.distanceExponent},
                thickness: {value: parameters.thickness},
                distanceFallOff: {value: 1},
                scale: {value: parameters.scale},
            },
            {defines: {SAMPLES: OcclusionSamples}, blending: THREE.NoBlending},
        );
        this.denoiseMaterial = passMaterial(
            DenoiseShader,
            {
                ...geometry,
                tDiffuse: {value: this.occlusionTarget.texture},
                tNoise: {value: this.denoiseNoise},
                resolution: {value: new THREE.Vector2(width, height)},
                cameraProjectionMatrixInverse: {value: new THREE.Matrix4()},
                lumaPhi: {value: 10},
                depthPhi: {value: 2},
                normalPhi: {value: 3},
                radius: {value: 8},
            },
            {defines: {SAMPLES: DenoiseSamples, SAMPLE_VECTORS: poissonDisk(DenoiseSamples, DenoiseRings)}},
        );
        this.copyMaterial = passMaterial(BlendShader, {tDiffuse: {value: null}}, {blending: THREE.NoBlending});
        // Multiplies the frame already in the buffer by the occlusion.
        this.blendMaterial = passMaterial(
            BlendShader,
            {tDiffuse: {value: this.denoisedTarget.texture}},
            {
                transparent: true,
                blending: THREE.CustomBlending,
                blendSrc: THREE.DstColorFactor,
                blendDst: THREE.ZeroFactor,
                blendEquation: THREE.AddEquation,
                blendSrcAlpha: THREE.DstAlphaFactor,
                blendDstAlpha: THREE.ZeroFactor,
                blendEquationAlpha: THREE.AddEquation,
            },
        );
    }

    public override setSize(width: number, height: number): void {
        this.normalTarget.setSize(width, height);
        this.occlusionTarget.setSize(width, height);
        this.denoisedTarget.setSize(width, height);
        (this.occlusionMaterial.uniforms['resolution'].value as THREE.Vector2).set(width, height);
        (this.denoiseMaterial.uniforms['resolution'].value as THREE.Vector2).set(width, height);
    }

    public override render(
        renderer: THREE.WebGLRenderer,
        writeBuffer: THREE.WebGLRenderTarget,
        readBuffer: THREE.WebGLRenderTarget,
    ): void {
        const clearAlpha = renderer.getClearAlpha();
        const autoClear = renderer.autoClear;
        renderer.getClearColor(this.clearColor);
        renderer.autoClear = false;

        this.renderNormals(renderer);

        const {projectionMatrix, projectionMatrixInverse} = this.camera;
        (this.occlusionMaterial.uniforms['cameraProjectionMatrix'].value as THREE.Matrix4).copy(projectionMatrix);
        (this.occlusionMaterial.uniforms['cameraProjectionMatrixInverse'].value as THREE.Matrix4).copy(projectionMatrixInverse);
        (this.denoiseMaterial.uniforms['cameraProjectionMatrixInverse'].value as THREE.Matrix4).copy(projectionMatrixInverse);
        // What the shaders discard (the background) stays unoccluded.
        renderer.setClearColor(0xffffff, 1);
        this.renderQuad(renderer, this.occlusionMaterial, this.occlusionTarget, true);
        this.renderQuad(renderer, this.denoiseMaterial, this.denoisedTarget, true);

        const output = this.renderToScreen ? null : writeBuffer;
        this.copyMaterial.uniforms['tDiffuse'].value = readBuffer.texture;
        this.renderQuad(renderer, this.copyMaterial, output, false);
        this.renderQuad(renderer, this.blendMaterial, output, false);

        renderer.autoClear = autoClear;
        renderer.setClearColor(this.clearColor, clearAlpha);
    }

    public override dispose(): void {
        this.normalTarget.dispose();
        this.occlusionTarget.dispose();
        this.denoisedTarget.dispose();
        this.occlusionNoise.dispose();
        this.denoiseNoise.dispose();
        this.normalMaterial.dispose();
        this.occlusionMaterial.dispose();
        this.denoiseMaterial.dispose();
        this.copyMaterial.dispose();
        this.blendMaterial.dispose();
        this.quad.dispose();
    }

    /** The normals and depth of the scene's meshes; the points and lines are hidden for it. */
    private renderNormals(renderer: THREE.WebGLRenderer): void {
        const hidden: THREE.Object3D[] = [];
        this.scene.traverse((object) => {
            if ((object instanceof THREE.Points || object instanceof THREE.Line) && object.visible) {
                object.visible = false;
                hidden.push(object);
            }
        });
        renderer.setRenderTarget(this.normalTarget);
        renderer.setClearColor(0x7777ff, 1);
        renderer.clear();
        this.scene.overrideMaterial = this.normalMaterial;
        renderer.render(this.scene, this.camera);
        this.scene.overrideMaterial = null;
        for (const object of hidden) {
            object.visible = true;
        }
    }

    private renderQuad(
        renderer: THREE.WebGLRenderer,
        material: THREE.ShaderMaterial,
        target: THREE.WebGLRenderTarget | null,
        clear: boolean,
    ): void {
        renderer.setRenderTarget(target);
        if (clear) {
            renderer.clear();
        }
        this.quad.material = material;
        this.quad.render(renderer);
    }
}

function passMaterial(
    fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>,
    options: THREE.ShaderMaterialParameters,
): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({vertexShader: VertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...options});
}

/** The denoiser's sample points (x, y on the unit circle, z the distance from the centre) as a GLSL array. */
export function poissonDisk(samples: number, rings: number): string {
    const points = Array.from({length: samples}, (_, i) => {
        const angle = (2 * Math.PI * rings * i) / samples;
        return `vec3(${Math.cos(angle)}, ${Math.sin(angle)}, ${i / (samples - 1)})`;
    });
    return `vec3[SAMPLES](${points.join(',')})`;
}

/** A magic square of an odd size, row by row: the numbers 1 to size², spread so that neighbours differ. */
export function magicSquare(size: number): number[] {
    const square = new Array<number>(size * size).fill(0);
    let i = Math.floor(size / 2);
    let j = size - 1;
    for (let num = 1; num <= square.length; ) {
        if (i === -1 && j === size) {
            j = size - 2;
            i = 0;
        } else {
            j = j === size ? 0 : j;
            i = i < 0 ? size - 1 : i;
        }
        if (square[i * size + j] !== 0) {
            j -= 2;
            i++;
            continue;
        }
        square[i * size + j] = num++;
        j++;
        i--;
    }
    return square;
}

/** The rotation of the occlusion's sample directions per pixel, tiled over the screen. */
function magicSquareNoise(size: number): THREE.DataTexture {
    const square = magicSquare(size);
    const data = new Uint8Array(square.length * 4);
    square.forEach((num, i) => {
        const angle = (2 * Math.PI * num) / square.length;
        data.set([(Math.cos(angle) * 0.5 + 0.5) * 255, (Math.sin(angle) * 0.5 + 0.5) * 255, 127, 255], i * 4);
    });
    return noiseTexture(data, size);
}

/** The rotation of the denoiser's samples per pixel. */
function simplexNoise(size: number): THREE.DataTexture {
    const simplex = new SimplexNoise();
    const value = (x: number, y: number): number => (simplex.noise(x, y) * 0.5 + 0.5) * 255;
    const data = new Uint8Array(size * size * 4);
    for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
            data.set([value(x, y), value(x + size, y), value(x, y + size), value(x + size, y + size)], (x * size + y) * 4);
        }
    }
    return noiseTexture(data, size);
}

function noiseTexture(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataTexture {
    const texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
}
