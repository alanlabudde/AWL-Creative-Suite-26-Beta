import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { insiderUnlocked } from '@/lib/insiderAccess';
import { normalizeJpegBlob } from '@/lib/exact-frame-export';
import { HeisenbergVectorProvider, HeisenbergConwayExport } from '@/components/heisenberg-conway-export';
import { HeisenbergControlWindow } from '@/components/heisenberg-control-window';
import { CameraKeyboardHud, CameraOrbitPad, type CameraKeyboardAction } from '@/components/camera-orbit-pad';
import { HomeButton } from '@/components/home-button';
import { VertexRingControls } from '@/components/vertex-ring-controls';
import { DEFAULT_VERTEX_RING_STYLE } from '@/vertex-rings';
import { PlasticHierarchyControls } from '@/components/plastic-hierarchy-controls';
import { DEFAULT_PLASTIC_HIERARCHY, plasticHierarchyColor } from '@/plastic-rho-palette';
import {
  DEFAULT_PLASTIC_RHO_FACE_STYLE,
  plasticRhoDiagonal,
  plasticRhoFaceColor,
} from '@/plastic-rho-face-treatment';
import { SpectreInspector } from '@/components/spectre-inspector';
import { AperiodicPairsInspector } from '@/components/aperiodic-pairs-inspector';
import { APERIODIC_PAIR_SYSTEMS, type AperiodicPairSystem } from '@/aperiodic-pairs/aperiodic-pairs-geometry';
import { KrinkleInspector } from '@/components/krinkle-inspector';
import { PenroseInspector } from '@/components/penrose-inspector';
import { DiskPackingInspector, type DiskPackingBlendMode } from '@/components/disk-packing-inspector';
import {
  PolygonInspector,
  buildDanzerNestedFourColorMap,
  type DanzerNestedColor,
  type PolygonImageSource,
} from '@/components/polygon-inspector';
import {
  createHeisenbergContourSeed,
  type HeisenbergContourSeed,
} from '@/pages/contour-helper/danzer-source-adapter';
import type { ContourOverlay, HeisenbergContourSource } from '@/pages/contour-helper/contour-overlay';
import {
  PLASTIC_RHO_SUBSTITUTION_LEVELS,
  PLASTIC_RHO_VIEW_BOUNDS,
  plasticRhoTileCount,
  plasticRhoQuad,
  validatePlasticRhoReplacement,
} from '@/plastic-rho-geometry';
import {
  SQRT_CHI_SUBSTITUTION_STEPS,
  SQRT_CHI_VIEW_BOUNDS,
  sqrtChiTileCount,
  sqrtChiTriangle,
  validateSqrtChiSubstitution,
} from '@/sqrt-chi-triangle-geometry';
import {
  MIKI_SUPERGOLDEN_TRIANGLE_VIEW_BOUNDS,
  mikiSupergoldenTriangle,
  validateMikiSupergoldenTriangleSplit,
} from '@/miki-supergolden-triangle';
import {
  SQRT_CHI_COLOR_MODES,
  SQRT_CHI_PALETTE_PRESETS,
  sqrtChiTileColor,
  type SqrtChiColorMode,
  type SqrtChiPaletteName,
} from '@/sqrt-chi-palette';
import {
  CENTER_CURVE_MAX_LEVEL,
  centerCurveCellCount,
  centerCurveFamily,
  type CenterCurveShape,
} from '@/center-hilbert-geometry';
import { SphinxPathFillControls } from '@/components/sphinx-path-fill-controls';
import {
  KRINKLE_COLOR_STRUCTURES,
  type KrinkleColorStructure,
  type KrinkleSpiralDirection,
  type KrinkleSpiralSource,
} from '@/krinkle/krinkle-coloring';
import { KRINKLE_PRESETS, validateKrinkleOptions, type KrinkleOptions } from '@/krinkle/krinkle-tiling-core';
import {
  DEFAULT_SPHINX_PATH_FILLS,
  sphinxCurveRegions,
  sphinxPathFills,
  type SphinxPathFillSettings,
} from '@/sphinx-path-fills';
import type { DiskPackingSizingMode } from '@/disk-packing-sizing';
import {
  createDanzerDiskPackingSnapshot,
  createPenroseDiskPackingSnapshot,
  DISK_PACKING_STANDARD_CAP,
  DISK_PACKING_EXTREME_CAP,
  type DiskPackingSnapshot,
} from '@/disk-packing-types';
import { useDelayware } from '@/hooks/useDelayware';
import {
  getDragQuaternion,
  IDENTITY_QUAT,
  quatFromAxisAngle,
  quatFromEulerDegrees,
  quatMul,
  quatNormalize,
  quatRotateVector,
  quatToEulerDegrees,
  quatToMat3ColumnMajor,
  type Quat,
} from '@/lib/quaternion';
import {
  SPECTRE_PATCH_DEFAULT_ZOOM,
  SPECTRE_PATCH_MAX_ITERATIONS,
  SPECTRE_PATCH_MAX_ZOOM,
  SPECTRE_PATCH_MIN_ZOOM,
  SPECTRE_PATCH_TILE_COUNTS,
} from '@/spectre-geometry';
import {
  PENROSE_GENERATION_MAX,
  PENROSE_GENERATION_TILE_COUNTS,
  createPenroseRhombusPatch,
} from '@/penrose-geometry';
import {
  DANZER_GENERATION_MAX,
  DANZER_GENERATION_TILE_COUNTS,
  danzerSevenfold,
} from '@/danzer-geometry';
import {
  SPHINX_GENERATION_MAX,
  SPHINX_GENERATION_TILE_COUNTS,
  sphinxRep4,
} from '@/sphinx-geometry';
import {
  SILVER_CHAIR_GENERATION_MAX,
  SILVER_CHAIR_GENERATION_TILE_COUNTS,
  getSilverChairFocusBounds,
  silverChairA,
  silverChairB,
} from '@/silver-chair-geometry';
import {
  TWIN_PEAKS_GENERATION_MAX,
  TWIN_PEAKS_GENERATION_TILE_COUNTS,
  TWIN_PEAKS_PARALLELOGRAM_BOUNDS,
  TWIN_PEAKS_PARALLELOGRAM_DEFAULT_GENERATION,
  twinPeaksIrrep5,
  twinPeaksParallelogram,
  twinPeaksPentagon,
} from '@/twin-peaks-geometry';
import {
  buildTwinPeaksFiveColorIndices,
  buildTwinPeaksPalette,
  TWIN_PEAKS_PALETTE_DEFAULTS,
  TWIN_PEAKS_PALETTE_OPTIONS,
  type TwinPeaksPaletteName,
} from '@/twin-peaks-palette';
import type { PolygonTile, PolygonTilingFamily } from '@/tiling-family';
import type {
  TwinPeaksSearchChild,
  TwinPeaksSearchResult,
  TwinPeaksSearchVisualFrame,
} from '@/twin-peaks-lattice-search';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  PERLIN_COLORWAY_LABELS,
  PERLIN_COLORWAY_PRESETS,
  SPECTRE_BLEND_LABELS,
  SPECTRE_BLEND_MODES,
  SPECTRE_PALETTE_DEFAULTS,
  SPECTRE_PALETTE_LABELS,
  SPECTRE_PALETTE_MODES,
  type SpectreBlendMode,
  type PerlinNoiseSettings,
  type PerlinColorway,
  type SpectrePaletteMode,
} from '@/spectre-palette';
import {
  SCD_BIPRISM_DEFAULT,
  SCD_BIPRISM_VALIDATION,
  createSCDWaffleStack,
  validateSCDWaffleStack,
} from '@/biprism-geometry';
import {
  createSpaceFillingScene,
  RHOMBIC_DODECAHEDRON_VALIDATION,
} from '@/space-filling-solids';
import {
  cloneSpectreKeyframe,
  interpolateSpectreCameraPath,
  interpolateSpectreKeyframes,
  type SpectreGeometryMode,
  type SpectreInteractionMode,
  type SpectreKeyframe,
} from '@/spectre-timeline';

const ContourHelperChild = lazy(() => import('@/pages/contour-helper/contour-helper')
  .then(module => ({ default: module.ContourHelperChild })));

const DISK_PACKING_XRAY_LIKE_MODES: Array<{
  value: DiskPackingBlendMode;
  label: string;
  description: string;
}> = [
  { value: 'x-ray', label: 'X-Ray', description: '50% sequential interaction' },
  { value: 'difference', label: 'Difference', description: 'strong negative/inversion' },
  { value: 'exclusion', label: 'Exclusion', description: 'softer negative/inversion' },
  { value: 'invert', label: 'Invert', description: 'invert the underlying image at the drawn geometry' },
  { value: 'xor', label: 'XOR', description: 'transparent cutout edges' },
];

function createTwinPeaksSearchTiles(children: readonly TwinPeaksSearchChild[]): readonly PolygonTile[] {
  return children.map((child, index) => {
    const vertices = child.vertices.map(point => ({ x: point.x, y: point.y }));
    const center = vertices.reduce(
      (sum, point) => ({ x: sum.x + point.x / vertices.length, y: sum.y + point.y / vertices.length }),
      { x: 0, y: 0 },
    );
    return {
      id: `twin-peaks-search-${index + 1}`,
      kind: `twin-peaks-child-${index + 1}`,
      vertices,
      center,
      orientation: child.rotationSteps * Math.PI / 3,
      hand: child.mirrored ? 1 : 0,
      generation: 1,
      parentId: 'twin-peaks-root',
    };
  });
}

// ---------------------------------------------------------------------------
// BLOCK B — MODIFIED FRAGMENT SHADER
// ---------------------------------------------------------------------------
const SPHINX_CENTER_FRAME = {
  minX: -0.5, maxX: 0.5, minY: -Math.sqrt(3) / 6, maxY: Math.sqrt(3) / 6,
};

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2      u_res;
uniform float     u_time, u_blend, u_chaos, u_fog, u_temperature;
uniform float     u_lineWidthPx, u_solidity, u_cornerSolidity, u_randomSolidity;
uniform float     u_coherence, u_opacity, u_cellInches, u_camYaw, u_camPitch, u_camZoom;
uniform vec2      u_camPan;
uniform vec3      u_wireColor, u_skyColor;
uniform int       u_shapeType, u_tileMode, u_camMode, u_latticeMode;
uniform int       u_showMicro;
uniform int       u_microPaletteMode;
uniform vec3      u_microWireColor;
uniform float     u_latticeIntensity;
uniform float     u_gridExtent;
uniform float     u_microSubdiv;
uniform vec3      u_macroAltColor;
uniform int       u_macroAltMode;
uniform float     u_camPanZ;
uniform float     u_microLineRatio;
uniform float     u_wireOpacity;
uniform sampler2D u_spin, u_photo;
uniform vec2      u_jitter;
uniform mat3      u_camQuatMat;
uniform vec2      u_tileOffset, u_totalRes;
uniform float     u_normMinDim;

#define PHI 1.61803398875
float g_rayDist = 1.0;
int g_isMicroLine = 0;
vec3 g_camPos = vec3(0.0);

vec3 getHeisenbergDisplacement(vec3 p, float temperature, float time) {
    if (u_chaos < 0.001 && temperature < 0.01) return vec3(0.0);
    vec3 coordFreq = p * 1.5 + vec3(sin(time*0.2), cos(time*0.15), sin(time*0.3));
    vec3 spin = normalize(vec3(sin(coordFreq.y*2.1 + coordFreq.z), cos(coordFreq.z*1.9 - coordFreq.x), sin(coordFreq.x*2.3 + coordFreq.y)));
    float phaseFactor = min(temperature/100.0, 1.0) * (1.0 + 0.5*sin(p.x*p.y*p.z));
    return spin * phaseFactor * (u_chaos * 0.5);
}

vec3 getAperiodicLattice(vec3 p, float chaos, int latticeMode, float intensity) {
    vec3 lp = p;
    float inten = max(intensity, 0.0);
    if (latticeMode == 1) {
        lp = mat3(1.0, 0.4 * inten, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0) * p;
    } else if (latticeMode == 2) {
        lp = mat3(1.0, 0.577 * inten, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0) * p;
    } else if (latticeMode == 3) {
        lp = p * mix(vec3(1.0), vec3(1.0, PHI, 1.0/PHI), inten);
    } else if (latticeMode == 4) {
        lp = p + vec3(sin(p.y * 2.0), sin(p.z * 2.0), sin(p.x * 2.0)) * (0.2 * inten);
    } else if (latticeMode == 5) {
        lp = p + vec3(cos(p.y * 2.5), sin(p.z * 2.5), cos(p.x * 2.5)) * (0.2 * inten);
    } else if (latticeMode == 6) {
        lp = p + vec3(tanh(p.x * 1.5), tanh(p.y * 1.5), tanh(p.z * 1.5)) * (0.25 * inten);
    } else if (latticeMode == 7) {
        lp = p + vec3(sin(p.y*1.5)*sin(p.z*1.5), cos(p.z*1.5)*cos(p.x*1.5), sin(p.x*1.5)*sin(p.y*1.5)) * (0.25 * inten);
    } else if (latticeMode == 8) {
        float phiSkew = (1.0 / PHI) * inten;
        mat3 phiShear = mat3(1.0, phiSkew, 0.0, phiSkew, 1.0, phiSkew * 0.5, 0.0, phiSkew, 1.0);
        lp = phiShear * p;
    } else if (latticeMode == 9) {
        float goldenAngle = (3.14159265 / PHI) * inten;
        mat3 phiRot = mat3(cos(goldenAngle), -sin(goldenAngle), 0.0, sin(goldenAngle), cos(goldenAngle), 0.0, 0.0, 0.0, 1.0);
        lp = phiRot * p;
    }
    if (chaos > 0.001) {
        float thetaChaos = length(lp) * 0.3 * chaos * PHI;
        mat3 chaosRot = mat3(cos(thetaChaos), sin(thetaChaos), 0.0, -sin(thetaChaos), cos(thetaChaos), 0.0, 0.0, 0.0, 1.0);
        lp = chaosRot * lp;
    }
    return lp;
}

vec3 hashCellColor(vec3 id) {
    vec3 p = fract(id * vec3(443.897,441.423,437.195));
    p += dot(p, p.yzx + 19.19);
    return fract(vec3(p.x*p.y, p.y*p.z, p.z*p.x));
}

float hash13(vec3 p3) {
    p3 = fract(p3 * .1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
}

struct CellData { float f1; float f2; float f3; float f4; vec3 cellId; };

CellData getCellularMetrics(vec3 p, int shapeType, float chaos) {
    vec3 p_i = floor(p); vec3 p_f = fract(p) - 0.5;
    float minDist1=10.0, minDist2=10.0, minDist3=10.0, minDist4=10.0;
    vec3 targetId = vec3(0.0);
    float perturbAmount = min(chaos * 0.3, 0.15);
    for (int x=-1;x<=1;x++) { for (int y=-1;y<=1;y++) { for (int z=-1;z<=1;z++) {
        vec3 neighbor = vec3(float(x),float(y),float(z));
        vec3 seed = neighbor + sin(p_i+neighbor)*perturbAmount;
        vec3 r = seed - p_f; float d = 0.0;
        if (shapeType==1) { vec3 q=abs(r); d=max(max(q.x,q.y),q.z)*0.5+max(max(abs(q.x+q.y+q.z),abs(q.x+q.y-q.z)),max(abs(q.x-q.y+q.z),abs(-q.x+q.y+q.z)))*0.288; }
        else if (shapeType==2) { vec3 q=abs(r); float octa=(q.x+q.y+q.z)*0.57735; float cube=max(max(q.x,q.y),q.z); d=max(cube,octa*0.85); }
        else if (shapeType==3) { vec3 q=abs(r); d=max(max(q.x,q.y),q.z)*0.8+dot(q,normalize(vec3(1.0,1.0,-0.5)))*0.2; }
        else if (shapeType==4) { float parity=mod(p_i.x+p_i.y+p_i.z,2.0); vec3 pr=r; if(parity>0.5) pr.y=-pr.y; d=max(abs(pr.x),abs(pr.z))*0.7071-(0.5-pr.y)*0.7071; d=max(d,-pr.y-0.5); }
        else if (shapeType==5) { vec3 q=abs(r); float cube=max(max(q.x,q.y),q.z); float octa=(q.x+q.y+q.z)*0.57735; d=max(cube,octa*0.866); }
        else { d=max(max(abs(r.x),abs(r.y)),abs(r.z)); }
        if (d<minDist1) { minDist4=minDist3; minDist3=minDist2; minDist2=minDist1; minDist1=d; targetId=p_i+neighbor; }
        else if (d<minDist2) { minDist4=minDist3; minDist3=minDist2; minDist2=d; }
        else if (d<minDist3) { minDist4=minDist3; minDist3=d; }
        else if (d<minDist4) { minDist4=d; }
    }}}
    return CellData(minDist1, minDist2, minDist3, minDist4, targetId);
}

float opSharpUnion(float d1, float d2, float k) {
    float realK = max(k, 0.0001);
    float h = clamp(0.5 + 0.5*(d2-d1)/realK, 0.0, 1.0);
    return mix(d2, d1, h) - realK*h*(1.0-h);
}

float map(vec3 p) {
    vec3 thermodynamicP = p + getHeisenbergDisplacement(p, u_temperature, u_time);
    vec3 lp = getAperiodicLattice(thermodynamicP, u_chaos, u_latticeMode, u_latticeIntensity);
    float frequency = 1.0 / max(u_cellInches, 0.05);

    vec3 scaledMacroP = lp * frequency;
    CellData macroCell = getCellularMetrics(scaledMacroP, u_shapeType, u_chaos);

    // Fixed world-space threshold — no depth compensation. Thin threshold = steep SDF gradient = crisp edges.
    // Lines naturally thin at distance like real 3D geometry; depth comp caused fuzz by fattening the SDF.
    float macroPxThick = (u_lineWidthPx / max(u_normMinDim, 1.0)) * frequency * 0.8;
    float macroWire = max(macroCell.f2 - macroCell.f1, macroCell.f3 - macroCell.f2) - macroPxThick;

    float combined = macroWire;
    g_isMicroLine = 0;

    if (u_showMicro > 0) {
        float subdiv = max(u_microSubdiv, 0.05);
        vec3 scaledMicroP = lp * frequency * subdiv;
        CellData microCell = getCellularMetrics(scaledMicroP, u_shapeType, u_chaos);
        float microWire = (max(microCell.f2 - microCell.f1, microCell.f3 - microCell.f2) - macroPxThick * u_microLineRatio) / subdiv;
        combined = opSharpUnion(macroWire, microWire, 0.002);
        g_isMicroLine = (microWire < macroWire) ? 1 : 0;
    }

    if (u_solidity > 0.001) {
        float coreNode = macroCell.f1 - (u_solidity * 0.35);
        combined = opSharpUnion(combined, coreNode, 0.005);
    }
    if (u_cornerSolidity > 0.001) {
        CellData cornerCell = getCellularMetrics(scaledMacroP + vec3(0.5), u_shapeType, u_chaos);
        float cornerNode = cornerCell.f1 - (u_cornerSolidity * 0.35);
        combined = opSharpUnion(combined, cornerNode, 0.005);
    }
    if (u_randomSolidity > 0.001) {
        float randVal = hash13(macroCell.cellId);
        float randomNode = macroCell.f1 - (u_randomSolidity * 0.15 * randVal);
        combined = opSharpUnion(combined, randomNode, 0.005);
    }

    float baseDist = combined / max(frequency, 0.25);
    float extentLimit = (u_gridExtent > 0.0) ? u_gridExtent : 15.0;
    float shellBound = length(p - g_camPos) - extentLimit;
    return max(baseDist, shellBound);
}

vec3 calcNormal(vec3 p) {
    float e=0.001; vec2 h=vec2(1.0,-1.0)*0.5773;
    return normalize(h.xyy*map(p+h.xyy*e)+h.yyx*map(p+h.yyx*e)+h.yxy*map(p+h.yxy*e)+h.xxx*map(p+h.xxx*e));
}

vec3 renderScene(vec2 pCoord, vec2 resolution) {
    vec2 p = (pCoord*2.0 - resolution) / min(resolution.x, resolution.y);
    p += u_jitter * 2.0;
    vec3 ro, rd;
    vec3 panOffset = vec3(u_camPan, 0.0);
    if (u_camMode==1) {
        float angle=0.523599;
        ro=vec3(p.x-p.y*cos(angle)*0.4, p.y-p.y*sin(angle)*0.4, -3.5)+panOffset;
        rd=vec3(0.0,0.0,1.0);
    } else if (u_camMode==2) {
        mat3 isoRot=mat3(0.7071,-0.4082,0.5774, 0.0000,0.8165,0.5774, -0.7071,-0.4082,0.5774);
        rd=isoRot*vec3(0.0,0.0,1.0);
        ro=isoRot*vec3(p*u_camZoom*0.4,-u_camZoom)+panOffset;
    } else if (u_camMode==3) {
        ro=u_camQuatMat*vec3(0.0,0.0,-u_camZoom)+panOffset;
        rd=u_camQuatMat*normalize(vec3(p,1.2));
    } else {
        float cy=cos(u_camYaw),sy=sin(u_camYaw),cp=cos(u_camPitch),sp=sin(u_camPitch);
        mat3 yawRot=mat3(cy,0.0,sy, 0.0,1.0,0.0, -sy,0.0,cy);
        mat3 pitchRot=mat3(1.0,0.0,0.0, 0.0,cp,-sp, 0.0,sp,cp);
        mat3 camRot=yawRot*pitchRot;
        ro=camRot*vec3(0.0,0.0,-u_camZoom)+panOffset;
        rd=camRot*normalize(vec3(p,1.2));
    }
    // Z-pan: translate camera along its own look direction (fly into/out of lattice)
    vec3 camForward;
    if (u_camMode == 1) { camForward = vec3(0.0, 0.0, 1.0); }
    else if (u_camMode == 2) { camForward = normalize(vec3(1.0, 1.0, 1.0)); }
    else if (u_camMode == 3) { camForward = u_camQuatMat * vec3(0.0, 0.0, 1.0); }
    else {
        float cy=cos(u_camYaw), sy=sin(u_camYaw), cp=cos(u_camPitch), sp=sin(u_camPitch);
        camForward = vec3(sy*cp, -sp, cy*cp);
    }
    ro += camForward * u_camPanZ;
    g_camPos = ro;
    float t=max(0.02, u_camZoom*0.05); bool hit=false; vec3 hitPos=vec3(0.0);
    for (int i=0;i<100;i++) {
        vec3 pos=ro+rd*t;
        g_rayDist = t;
        float d=map(pos);
        if (d<0.0005) { hit=true; hitPos=pos; break; }
        float _stepMult = mix(1.0, 0.25, u_coherence*(1.0-smoothstep(0.0,0.5,d)));
        t += min(d * _stepMult, clamp(d * 0.7, 0.001, 1.5));
        if (t>30.0) break;
    }
    vec3 col=u_skyColor;
    if (hit) {
        int hitIsMicro = g_isMicroLine;
        vec3 normal=calcNormal(hitPos);
        float frequency=1.0/max(u_cellInches,0.05);
        float subdiv = max(u_microSubdiv, 0.05);
        vec3 scaledHitP=getAperiodicLattice(hitPos+getHeisenbergDisplacement(hitPos,u_temperature,u_time),u_chaos,u_latticeMode,u_latticeIntensity)*frequency;
        CellData cellHit=getCellularMetrics(scaledHitP,u_shapeType,u_chaos);
        CellData microHit=getCellularMetrics(scaledHitP*subdiv,u_shapeType,u_chaos);
        vec3 macroTint=hashCellColor(cellHit.cellId);
        vec3 microTintRaw=hashCellColor(microHit.cellId);
        // Macro parity alternation — checkerboard of two wire colours
        vec3 effectiveMacroColor = u_wireColor;
        if (u_macroAltMode > 0) {
            float parity = mod(floor(cellHit.cellId.x) + floor(cellHit.cellId.y) + floor(cellHit.cellId.z), 2.0);
            effectiveMacroColor = (parity > 0.5) ? u_macroAltColor : u_wireColor;
        }
        vec3 microBaseColor = u_microWireColor;
        if (u_microPaletteMode == 1) {
            microBaseColor = vec3(0.0, 0.45, 0.85);
        } else if (u_microPaletteMode == 2) {
            float stripe = sin(hitPos.x*20.0 + hitPos.y*20.0 + hitPos.z*20.0)*0.5 + 0.5;
            microBaseColor = mix(u_microWireColor, vec3(1.0), stripe * 0.35);
        } else if (u_microPaletteMode == 4) {
            microBaseColor = mix(macroTint, u_microWireColor, 0.5);
        }
        float microAtmoFade = 1.0 - smoothstep(6.0 / subdiv, 30.0 / subdiv, t);
        vec3 macroLook = mix(macroTint, effectiveMacroColor, 0.3);
        vec3 microLook = mix(microBaseColor, (u_microPaletteMode == 3) ? microTintRaw : mix(microBaseColor, microTintRaw, 0.3), 0.4);
        vec3 graphPaperTint = (hitIsMicro == 1) ? mix(macroLook, microLook, microAtmoFade) : macroLook;
        vec2 uv=abs(normal.x)>0.5?hitPos.yz:(abs(normal.y)>0.5?hitPos.xz:hitPos.xy);
        vec3 photoCol=texture(u_photo,fract(uv)).rgb;
        float photoLuma=dot(photoCol,vec3(0.299,0.587,0.114));
        float lighting=photoLuma<0.05?1.0:max(dot(normal,normalize(vec3(1.0,1.5,-1.0))),0.2);
        float proximityFade=smoothstep(0.01,0.2,t);
        float fogFactor=1.0-exp(-t*u_fog);
        vec3 wireBase=photoLuma<0.05?mix(u_wireColor,graphPaperTint,0.6):mix(photoCol,graphPaperTint,0.5);
        vec3 cellFill=wireBase*lighting*(photoLuma<0.05?1.0:1.2);
        float _wAlpha = (hitIsMicro==1) ? u_wireOpacity*0.85 : u_wireOpacity;
        vec3 surface=mix(u_skyColor,cellFill,_wAlpha*u_opacity*proximityFade);
        col=mix(surface,u_skyColor,fogFactor);
    }
    return col;
}

void main() {
    vec2 effectiveRes=(u_totalRes.x>0.5)?u_totalRes:u_res;
    vec2 effectiveCoord=gl_FragCoord.xy+u_tileOffset;
    vec3 col=vec3(0.0);
    if (u_tileMode==1) {
        vec2 subRes=effectiveRes/3.0; vec2 scaledCoord=mod(effectiveCoord,subRes);
        col=renderScene(scaledCoord,subRes);
        vec2 gridLine=step(subRes-2.0,scaledCoord);
        if (gridLine.x>0.0||gridLine.y>0.0) col=mix(col,vec3(0.3,0.5,0.9),0.7);
    } else { col=renderScene(effectiveCoord,effectiveRes); }
    fragColor=vec4(col,1.0);
}`;

const VERTEX_SHADER = `#version 300 es\nin vec2 position;\nvoid main() { gl_Position = vec4(position, 0.0, 1.0); }`;

// ---------------------------------------------------------------------------
// BLOCK B2 — CRYSTAL FRAGMENT SHADER (runs alongside Classic, never replaces it)
// ---------------------------------------------------------------------------
const FRAGMENT_SHADER_CRYSTAL = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform mat3 u_camQuatMat;
uniform vec2 u_camPan;
uniform float u_camPanZ;
uniform float u_camZoom;
uniform vec2 u_res;
uniform float u_time;
uniform float u_normMinDim;
uniform float u_lineWidthPx;
uniform vec3 u_wireColor;
uniform vec3 u_skyColor;
uniform float u_fog;

uniform sampler2D u_spin;
uniform sampler2D u_photo;

uniform int   u_shapeType;
uniform float u_recursion;
uniform int   u_palette;
uniform float u_temperature;
uniform float u_chaos;
uniform float u_gridExtent;
uniform float u_wireOpacity;
uniform float u_cellInches;
uniform int   u_latticeMode;

#define PHI 1.618033988749895

vec3 hash33(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yxz + 19.19);
    return fract(vec3((p.x + p.y) * p.z, (p.x + p.z) * p.y, (p.y + p.z) * p.x));
}

vec3 applyDomainWarp(vec3 p, float temp, float chaos) {
    vec3 spinSample = texture(u_spin, fract(p.xy * 0.08)).xyz;
    return p + (sin(p.yzx * 1.5 + u_time * temp) + spinSample * 0.4) * 0.08 * chaos;
}

float getClassicMalteseCross(vec3 p) {
    vec3 n = floor(p); vec3 f = fract(p);
    float f1 = 8.0, f2 = 8.0;
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = hash33(n + g); vec3 r = g - f + o; float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
    }
    return sqrt(f2) - sqrt(f1);
}

float getCuredVoronoiFoam(vec3 p, float recursion) {
    vec3 n = floor(p); vec3 f = fract(p); float minDist = 8.0;
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 r = g - f + hash33(n + g); minDist = min(minDist, dot(r, r));
    }
    float cellDist = sqrt(minDist);
    if (recursion > 0.0) {
        vec3 subF = fract(p * (2.0 + recursion)) - 0.5;
        float subDist = length(subF) * (0.12 * recursion);
        cellDist = abs(cellDist - subDist);
    }
    return abs(cellDist - 0.45);
}

// Unified shape SDF — latticeMode 0=single object, 1=cubic grid, 2+=FCC RD grid
float getSolidDistance(vec3 p, int shapeType, int latticeMode) {
    float scale = (u_cellInches <= 0.001) ? 1.0 : u_cellInches;
    if (latticeMode == 0) {
        // Single isolated object for debugging
        if (shapeType == 2) {
            vec3 ap = abs(p / scale);
            return (max(ap.x, max(ap.y, ap.z)) - 0.40) * scale;
        } else {
            vec3 ap = abs(p / scale);
            float rawSdf = (max(ap.x + ap.y, max(ap.x + ap.z, ap.y + ap.z)) / 1.41421356) - 0.65;
            return rawSdf * scale;
        }
    } else if (latticeMode == 1) {
        // Standard cubic tiled grid
        vec3 sp = p / scale;
        vec3 q = fract(sp) - 0.5;
        vec3 ap = abs(q);
        return (max(ap.x, max(ap.y, ap.z)) - 0.42) * scale;
    } else {
        // FCC Rhombic Dodecahedron tiled grid (latticeMode 2+)
        vec3 sp = p / scale;
        vec3 fccP = vec3(sp.x + sp.y, sp.y + sp.z, sp.x + sp.z) * 0.5;
        vec3 latticeQ = fract(fccP) - 0.5;
        vec3 ap = abs(latticeQ);
        float rawSdf = max(ap.x + ap.y, max(ap.x + ap.z, ap.y + ap.z)) / 1.41421356 - 0.32;
        return rawSdf * 0.70710678 * scale;
    }
}

// Unified edge distance — same latticeMode routing as getSolidDistance
float getEdgeDistance(vec3 p, int shapeType, int latticeMode) {
    float scale = (u_cellInches <= 0.001) ? 1.0 : u_cellInches;
    if (latticeMode == 0) {
        if (shapeType == 2) {
            vec3 ap = abs(p / scale);
            vec3 d = abs(ap - 0.40);
            return min(max(d.x, d.y), min(max(d.y, d.z), max(d.z, d.x))) * scale;
        } else {
            vec3 ap = abs(p / scale);
            float f1 = ap.x + ap.y, f2 = ap.x + ap.z, f3 = ap.y + ap.z;
            float hi = max(f1, max(f2, f3)), lo = min(f1, min(f2, f3));
            float mid = f1 + f2 + f3 - hi - lo;
            return ((hi - mid) / 1.41421356) * scale;
        }
    } else if (latticeMode == 1) {
        vec3 sp = p / scale;
        vec3 q = fract(sp) - 0.5;
        vec3 ap = abs(q);
        vec3 d = abs(ap - 0.42);
        return min(max(d.x, d.y), min(max(d.y, d.z), max(d.z, d.x))) * scale;
    } else {
        vec3 sp = p / scale;
        vec3 fccP = vec3(sp.x + sp.y, sp.y + sp.z, sp.x + sp.z) * 0.5;
        vec3 latticeQ = fract(fccP) - 0.5;
        vec3 ap = abs(latticeQ);
        float f1 = ap.x + ap.y, f2 = ap.x + ap.z, f3 = ap.y + ap.z;
        float hi = max(f1, max(f2, f3)), lo = min(f1, min(f2, f3));
        float mid = f1 + f2 + f3 - hi - lo;
        return ((hi - mid) / 1.41421356) * scale;
    }
}

float getLibraryShape(vec3 p, int mode) {
    vec3 q;
    vec3 ap;
    float cell = 0.0;
    if (mode == 2) {
        q = fract(p) - 0.5; ap = abs(q);
        vec3 b = ap - 0.40;
        cell = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0);
        return abs(cell);
    }
    else if (mode == 3) {
        q = fract(p) - 0.5; ap = abs(q);
        float d1 = ap.x+ap.y+ap.z-0.88; float d2 = max(max(ap.x,ap.y),ap.z)-0.58;
        cell = max(d1*0.577, d2);
        return abs(cell);
    }
    else if (mode == 4) {
        q = fract(p) - 0.5; ap = abs(q);
        float d1 = ap.x+ap.y+ap.z-1.08; float d2 = max(max(ap.x,ap.y),ap.z)-0.68;
        float d3 = max(max(ap.x+ap.y,ap.y+ap.z),ap.z+ap.x)-0.88;
        cell = max(max(d1*0.577,d2),d3);
        return abs(cell);
    }
    else if (mode == 5) {
        q = fract(p) - 0.5; ap = abs(q);
        float py = 0.5-ap.y; float baseDist = max(ap.x,ap.z)-0.42;
        cell = max(baseDist, py-(0.42-max(ap.x,ap.z)));
        return abs(cell);
    }
    else if (mode == 6) {
        return getSolidDistance(p, 6, u_latticeMode);
    }
    else {
        q = fract(p) - 0.5; ap = abs(q);
        vec3 gq = q*PHI;
        float gr1 = abs(gq.x+gq.y+gq.z)-0.78; float gr2 = max(max(abs(gq.x),abs(gq.y)),abs(gq.z))-0.48;
        cell = max(gr1*0.5, gr2);
        return abs(cell);
    }
}

float getTrueAperiodicPolyhedra(vec3 p, float temp) {
    p *= 1.1;
    vec3 v0=normalize(vec3(1.0,PHI,0.0)); vec3 v1=normalize(vec3(-1.0,PHI,0.0));
    vec3 v2=normalize(vec3(0.0,1.0,PHI)); vec3 v3=normalize(vec3(0.0,-1.0,PHI));
    vec3 v4=normalize(vec3(PHI,0.0,1.0)); vec3 v5=normalize(vec3(PHI,0.0,-1.0));
    float d0=abs(dot(p,v0)); float d1=abs(dot(p,v1)); float d2=abs(dot(p,v2));
    float d3=abs(dot(p,v3)); float d4=abs(dot(p,v4)); float d5=abs(dot(p,v5));
    float maxP=max(max(max(d0,d1),max(d2,d3)),max(d4,d5));
    float minP=min(min(min(d0,d1),min(d2,d3)),min(d4,d5));
    return abs((maxP - minP*PHI - (0.45+temp*0.03))*0.75);
}

float mapSceneProduction(vec3 p, float distAlongRay, out float isSubGrid) {
    vec3 warpedP = applyDomainWarp(p, u_temperature, u_chaos);
    float rawCell = 0.0;
    if (u_shapeType == 0) rawCell = getClassicMalteseCross(warpedP);
    else if (u_shapeType == 1) rawCell = getCuredVoronoiFoam(warpedP, u_recursion);
    else if (u_shapeType >= 2 && u_shapeType <= 6) rawCell = getLibraryShape(warpedP, u_shapeType);
    else rawCell = getTrueAperiodicPolyhedra(warpedP, u_temperature);
    vec3 gridP = fract(warpedP * 4.0) - 0.5;
    float subGridDist = min(min(abs(gridP.x), abs(gridP.y)), abs(gridP.z));
    isSubGrid = step(subGridDist, 0.04);
    float perspectiveFactor = max(0.15, 1.0 / (1.0 + distAlongRay * 0.1));
    float strokeWidth = (max(u_lineWidthPx, 1.0) / u_normMinDim) * perspectiveFactor;
    return abs(rawCell) - strokeWidth;
}

vec3 estimateNormal(vec3 p, float distAlongRay) {
    float dummy; float eps = 0.001; vec2 h = vec2(eps, 0.0);
    return normalize(vec3(
        mapSceneProduction(p+h.xyy,distAlongRay,dummy)-mapSceneProduction(p-h.xyy,distAlongRay,dummy),
        mapSceneProduction(p+h.yxy,distAlongRay,dummy)-mapSceneProduction(p-h.yxy,distAlongRay,dummy),
        mapSceneProduction(p+h.yyx,distAlongRay,dummy)-mapSceneProduction(p-h.yyx,distAlongRay,dummy)
    ));
}

vec3 getCrystalColor(float t, int paletteId, vec3 p, float isSubGrid) {
    vec3 baseCol = u_wireColor;
    if (paletteId == 1) baseCol = 0.5 + 0.5*cos(6.28318*(t+vec3(0.0,0.33,0.67)));
    else if (paletteId == 2) baseCol = vec3(0.4,0.5,0.3)+vec3(0.2,0.1,-0.1)*cos(6.28318*t);
    else if (paletteId == 3) { float stripe = step(0.5, fract(dot(p,vec3(2.0,3.0,4.0)))); baseCol = mix(u_wireColor, vec3(0.1,0.1,0.2), stripe); }
    if (isSubGrid > 0.5) baseCol = mix(u_skyColor, baseCol, 0.35);
    return baseCol;
}

void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_normMinDim;
    vec3 ro = u_camQuatMat * vec3(0.0, 0.0, -u_camZoom) + vec3(u_camPan, u_camPanZ);
    vec3 rd = u_camQuatMat * normalize(vec3(uv, 1.5));
    float t = 0.0; // hoisted — used in both branches

    if (u_shapeType == 2 || u_shapeType == 6) {
        float scale = (u_cellInches <= 0.001) ? 1.0 : u_cellInches;
        bool isSingle = (u_latticeMode == 0);
        float t = max(0.001, 0.02 * scale);
        vec3 accumulatedColor = vec3(0.0);
        float accumulatedAlpha = 0.0;
        bool foundFirstEdge = false;
        float extentMult = isSingle ? 4.0 : 8.0;

        for (int hitStep = 0; hitStep < 4; hitStep++) {
            bool hitSurface = false;
            float tHit = 0.0;

            for (int i = 0; i < 50; i++) {
                vec3 currentP = ro + rd * t;
                if (u_gridExtent > 0.0 && t > u_gridExtent * extentMult) break;
                float distVal = getSolidDistance(currentP, u_shapeType, u_latticeMode);
                if (distVal < 0.0) { hitSurface = true; tHit = t; break; }
                float minStep = 0.0001 * scale;
                t += clamp(abs(distVal) * (isSingle ? 0.9 : 0.70710678), minStep, 0.3 * scale);
                if (t > 40.0) break;
            }

            if (!hitSurface) break;

            // Binary bisection — land precisely on surface before edge test
            {
                float stepBack = clamp(
                    abs(getSolidDistance(ro + rd * tHit, u_shapeType, u_latticeMode))
                    * (isSingle ? 0.9 : 0.70710678),
                    0.0001 * scale, 0.3 * scale
                );
                float tLo = tHit - stepBack;
                float tHi = tHit;
                for (int b = 0; b < 6; b++) {
                    float tMid = (tLo + tHi) * 0.5;
                    float dMid = getSolidDistance(ro + rd * tMid, u_shapeType, u_latticeMode);
                    if (dMid < 0.0) tHi = tMid; else tLo = tMid;
                }
                tHit = tLo;
            }

            vec3 hitP = ro + rd * tHit;
            float eDist = getEdgeDistance(hitP, u_shapeType, u_latticeMode);
            float thick = max(u_lineWidthPx, 1.0) * tHit * 1.2 / u_normMinDim;

            if (eDist < thick) {
                float edgeAlpha = (!foundFirstEdge) ? 1.0 : 0.38;
                foundFirstEdge = true;
                vec3 edgeCol = u_wireColor * edgeAlpha;
                float fogFactor = 1.0 - exp(-tHit * u_fog);
                edgeCol = mix(edgeCol, u_skyColor, fogFactor);
                accumulatedColor += edgeCol * (1.0 - accumulatedAlpha);
                accumulatedAlpha += edgeAlpha * (1.0 - accumulatedAlpha);
                if (accumulatedAlpha > 0.95) break;
                t = tHit + (0.04 * scale);
            } else {
                // Exit cell interior — larger step for single objects, tight for tiled
                float exitT = tHit;
                float exitStep = isSingle ? (0.06 * scale) : (0.01 * scale);
                int maxExits = isSingle ? 40 : 50;
                for (int ex = 0; ex < 50; ex++) {
                    if (ex >= maxExits) break;
                    exitT += exitStep;
                    if (getSolidDistance(ro + rd * exitT, u_shapeType, u_latticeMode) > 0.0) break;
                }
                t = exitT;
            }
        }

        // Composite wire over sky — no premultiplied-alpha black holes
        vec3 finalColor = accumulatedColor + u_skyColor * (1.0 - accumulatedAlpha);
        fragColor = vec4(finalColor, 1.0);
        return;
    }

    // --- All other shapeTypes: existing single-pass march unchanged ---
    float d = 0.0; int steps = 0; float isSubGrid = 0.0;
    for (int i = 0; i < 96; i++) {
        vec3 p = ro + rd*t;
        d = mapSceneProduction(p, t, isSubGrid);
        if (abs(d) < 0.001 || t > 35.0) break;
        t += d; steps = i;
    }
    vec3 col = u_skyColor;
    if (abs(d) < 0.001) {
        vec3 p = ro + rd*t;
        vec3 normal = estimateNormal(p, t);
        vec3 lightDir = normalize(vec3(0.5, 0.8, -0.6));
        float diff = max(dot(normal, lightDir), 0.0);
        float rim  = pow(1.0 - max(dot(-rd, normal), 0.0), 3.0);
        vec3 baseColor = getCrystalColor(float(steps)/50.0 + length(p)*0.03, u_palette, p, isSubGrid);
        vec3 photoSample = texture(u_photo, fract(p.xz*0.2)).rgb;
        baseColor = mix(baseColor, photoSample, 0.15);
        col = baseColor*(diff*0.85+0.15) + u_wireColor*rim*0.2;
        float fogFactor = 1.0 - exp(-t*u_fog);
        col = mix(col, u_skyColor, fogFactor);
    }
    fragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------------------
// BLOCK B3 — DODEC FRAGMENT SHADER (single rhombic dodecahedron wireframe)
// Uses the same surface-shell technique as Classic/Crystal — proven formula.
// ---------------------------------------------------------------------------
const FRAGMENT_SHADER_DODEC = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform mat3  u_camQuatMat;
uniform vec2  u_camPan;
uniform float u_camPanZ;
uniform float u_camZoom;
uniform float u_camYaw;
uniform float u_camPitch;
uniform int   u_camMode;
uniform vec2  u_res;
uniform float u_time;
uniform float u_normMinDim;
uniform float u_lineWidthPx;
uniform vec3  u_wireColor;
uniform vec3  u_skyColor;
uniform float u_fog;

// TRUE Rhombic Dodecahedron SDF — FCC Voronoi cell.
// 12 rhombic faces. Edge = where two face planes are equally largest.
#define RD_R 0.65

float dodecSolid(vec3 p) {
    vec3 ap = abs(p);
    return max(ap.x+ap.y, max(ap.x+ap.z, ap.y+ap.z)) / 1.41421356 - RD_R;
}

// Distance to nearest edge on the dodec surface (0 = right on an edge)
float dodecEdgeDist(vec3 p) {
    vec3 ap = abs(p);
    float f1 = ap.x + ap.y;
    float f2 = ap.x + ap.z;
    float f3 = ap.y + ap.z;
    float hi  = max(f1, max(f2, f3));
    float lo  = min(f1, min(f2, f3));
    float mid = f1 + f2 + f3 - hi - lo;
    return (hi - mid) / 1.41421356; // 0 at edge between two faces
}

vec3 normalDodec(vec3 p) {
    float eps = 0.002; vec2 h = vec2(eps, 0.0);
    return normalize(vec3(
        dodecSolid(p+h.xyy) - dodecSolid(p-h.xyy),
        dodecSolid(p+h.yxy) - dodecSolid(p-h.yxy),
        dodecSolid(p+h.yyx) - dodecSolid(p-h.yyx)
    ));
}

void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5*u_res) / u_normMinDim;
    vec3 panOffset = vec3(u_camPan, 0.0);
    vec3 ro, rd;
    float effectiveZoom = u_camZoom + 4.0;
    if (u_camMode == 3) {
        ro = u_camQuatMat * vec3(0.0, 0.0, -effectiveZoom) + panOffset;
        rd = u_camQuatMat * normalize(vec3(uv, 1.2));
    } else {
        float cy = cos(u_camYaw), sy = sin(u_camYaw);
        float cp = cos(u_camPitch), sp = sin(u_camPitch);
        mat3 yawRot   = mat3(cy,0.0,sy,  0.0,1.0,0.0,  -sy,0.0,cy);
        mat3 pitchRot = mat3(1.0,0.0,0.0,  0.0,cp,-sp,  0.0,sp,cp);
        mat3 camRot   = yawRot * pitchRot;
        ro = camRot * vec3(0.0, 0.0, -effectiveZoom) + panOffset;
        rd = camRot * normalize(vec3(uv, 1.2));
    }

    // --- PASS 1: march to front surface ---
    float t = 0.1;
    float dFront = 1.0;
    bool hitFront = false;
    float tFront  = 0.0;
    for (int i = 0; i < 100; i++) {
        dFront = dodecSolid(ro + rd * t);
        if (dFront < 0.0005 || t > 20.0) break;
        t += clamp(dFront, 0.002, 0.4);
    }
    if (dFront < 0.0005 && t < 20.0) { hitFront = true; tFront = t; }

    // --- PASS 2: march through interior to find back surface ---
    bool  hitBack = false;
    float tBack   = 0.0;
    if (hitFront) {
        t = tFront + 0.008;           // step just inside front surface
        for (int i = 0; i < 220; i++) {
            float db = dodecSolid(ro + rd * t);
            if (db > -0.0002) { hitBack = true; tBack = t; break; }
            t += 0.008;               // 220 × 0.008 = 1.76 units — covers full dodec diameter
        }
    }

    // --- COMPOSITE: back edges (dim alpha) then front edges (full alpha) ---
    // True transparency: face pixels → alpha 0, edge pixels → alpha 1 (or 0.4 for back)
    vec3  edgeCol = u_wireColor;
    float edgeAlpha = 0.0; // default: fully transparent (no edge hit)

    if (hitBack) {
        vec3  pb     = ro + rd * tBack;
        float eDistB = dodecEdgeDist(pb);
        float thickB = max(u_lineWidthPx, 1.0) * tBack * 1.2 / u_normMinDim;
        if (eDistB < thickB) {
            edgeAlpha = 0.38; // back edges: dim
        }
    }

    if (hitFront) {
        vec3  pf     = ro + rd * tFront;
        vec3  nf     = normalDodec(pf);
        float eDistF = dodecEdgeDist(pf);
        float thickF = max(u_lineWidthPx, 1.0) * tFront * 1.2 / u_normMinDim;
        if (eDistF < thickF) {
            float light = 0.4 + 0.6 * max(dot(nf, normalize(vec3(0.8,1.2,-0.6))), 0.0);
            edgeCol  = u_wireColor * light;
            edgeAlpha = 1.0; // front edges: fully opaque
        }
        // face with no edge hit → edgeAlpha stays 0 (transparent — shows canvas background)
    }

    // Fog only dims edge alpha, doesn't affect face transparency
    if (edgeAlpha > 0.0) {
        float refT   = hitFront ? tFront : tBack;
        float fogAmt = 1.0 - exp(-refT * u_fog * 0.12);
        edgeAlpha   *= (1.0 - fogAmt * 0.6);
    }

    fragColor = vec4(edgeCol * edgeAlpha, edgeAlpha); // premultiplied-safe
}`;

// ---------------------------------------------------------------------------
// BLOCK C — COMPOSITE SHADER
// ---------------------------------------------------------------------------
const COMPOSITE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D u_prevAccum;
uniform sampler2D u_newFrame;
uniform float u_accumWeight;
out vec4 fragColor;
void main() {
    ivec2 texSize = textureSize(u_prevAccum, 0);
    vec2 uv = gl_FragCoord.xy / vec2(texSize);
    fragColor = mix(texture(u_prevAccum, uv), texture(u_newFrame, uv), u_accumWeight);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) { console.error('AWL: createShader returned null — context lost or limit hit'); return null; }
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error('AWL Heisenberg — Shader Compile Error:', gl.getShaderInfoLog(s));
  }
  return s;
}

// Near-black: luma < 0.05 triggers u_wireColor path in shader (no-photo mode)
const DEFAULT_TEX_COLOR = [10, 10, 12] as const;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function createDummyTex(gl: WebGL2RenderingContext, r: number, g: number, b: number): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

function uploadImageTex(gl: WebGL2RenderingContext, img: HTMLImageElement): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

// ---------------------------------------------------------------------------
// BLOCK A — TS UTILITIES
// ---------------------------------------------------------------------------
function getLogarithmicTemperature(sliderValue: number, min = 0.001, max = 100.0): number {
  return min * Math.pow(max / min, sliderValue);
}

function getHaltonJitter(index: number, width: number, height: number): [number, number] {
  let result = 0, f = 1, i = index;
  while (i > 0) { f /= 2; result += f * (i % 2); i = Math.floor(i / 2); }
  const hx = (result - 0.5) / width;
  let resultY = 0, fY = 1, j = index;
  while (j > 0) { fY /= 3; resultY += fY * (j % 3); j = Math.floor(j / 3); }
  const hy = (resultY - 0.5) / height;
  return [hx, hy];
}

function calculateExportLineWidth(baseLineWidth: number, physicalCanvasWidth: number, targetWidth = 4096): number {
  return baseLineWidth * (targetWidth / physicalCanvasWidth);
}

function flipPixelsY(pixels: Uint8Array, width: number, height: number): Uint8Array {
  const rowSize = width * 4;
  const temp = new Uint8Array(rowSize);
  for (let y = 0; y < Math.floor(height / 2); y++) {
    const topRow = y * rowSize;
    const bottomRow = (height - 1 - y) * rowSize;
    temp.set(pixels.subarray(topRow, topRow + rowSize));
    pixels.copyWithin(topRow, bottomRow, bottomRow + rowSize);
    pixels.set(temp, bottomRow);
  }
  return pixels;
}

function createRGBA32FBO(gl: WebGL2RenderingContext, width: number, height: number): { fbo: WebGLFramebuffer; tex: WebGLTexture } {
  const fbo = gl.createFramebuffer()!;
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex };
}

// ---------------------------------------------------------------------------
// UNIFORM BINDER — single source of truth for all uniform binding
// ---------------------------------------------------------------------------
type BindOpts = {
  uniforms: ReturnType<typeof buildUniformsSnap>;
  tempSliderRaw: number;
  camQuatMat: number[] | Float32Array;
  time: number;
  jitter: [number, number];
  overrideRes?: [number, number];
  tileOffset?: [number, number];
  totalRes?: [number, number];
  overrideLineWidthPx?: number;
  overrideTileMode?: number;
  normMinDim?: number;
  coherence?: number;
};

// Dummy type helper — real shape comes from uniformsRef
function buildUniformsSnap(s: {
  blend: number; chaos: number; fog: number; lineWidthPx: number;
  solidity: number; cornerSolidity: number; randomSolidity: number; opacity: number;
  cellInches: number; camYaw: number; camPitch: number; camZoom: number;
  shapeType: number; tileMode: number; camMode: number; latticeMode: number;
  showMicro: number; microWireColor: string; latticeIntensity: number;
  microPaletteMode: number; gridExtent: number;
  microSubdiv: number; macroAltColor: string; macroAltMode: number; camPanZ: number; microLineRatio: number;
  wireColor: string; skyColor: string; camPanX: number; camPanY: number;
  coherence: number; wireOpacity: number;
  recursion: number; palette: number;
}) { return s; }

function buildUniformBinder(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  spinTex: WebGLTexture,
  photoTexRef: React.MutableRefObject<WebGLTexture | null>,
  defaultPhotoTex: WebGLTexture
): (opts: BindOpts) => void {
  const locs = {
    uRes:           gl.getUniformLocation(prog, 'u_res'),
    uTime:          gl.getUniformLocation(prog, 'u_time'),
    uBlend:         gl.getUniformLocation(prog, 'u_blend'),
    uChaos:         gl.getUniformLocation(prog, 'u_chaos'),
    uFog:           gl.getUniformLocation(prog, 'u_fog'),
    uTemperature:   gl.getUniformLocation(prog, 'u_temperature'),
    uLineWidthPx:   gl.getUniformLocation(prog, 'u_lineWidthPx'),
    uSolidity:      gl.getUniformLocation(prog, 'u_solidity'),
    uCornerSolidity:gl.getUniformLocation(prog, 'u_cornerSolidity'),
    uRandomSolidity:gl.getUniformLocation(prog, 'u_randomSolidity'),
    uCoherence:     gl.getUniformLocation(prog, 'u_coherence'),
    uOpacity:       gl.getUniformLocation(prog, 'u_opacity'),
    uCellInches:    gl.getUniformLocation(prog, 'u_cellInches'),
    uCamYaw:        gl.getUniformLocation(prog, 'u_camYaw'),
    uCamPitch:      gl.getUniformLocation(prog, 'u_camPitch'),
    uCamZoom:       gl.getUniformLocation(prog, 'u_camZoom'),
    uCamPan:        gl.getUniformLocation(prog, 'u_camPan'),
    uWireColor:     gl.getUniformLocation(prog, 'u_wireColor'),
    uSkyColor:      gl.getUniformLocation(prog, 'u_skyColor'),
    uShapeType:       gl.getUniformLocation(prog, 'u_shapeType'),
    uTileMode:        gl.getUniformLocation(prog, 'u_tileMode'),
    uCamMode:         gl.getUniformLocation(prog, 'u_camMode'),
    uLatticeMode:     gl.getUniformLocation(prog, 'u_latticeMode'),
    uShowMicro:       gl.getUniformLocation(prog, 'u_showMicro'),
    uMicroWireColor:  gl.getUniformLocation(prog, 'u_microWireColor'),
    uLatticeIntensity:gl.getUniformLocation(prog, 'u_latticeIntensity'),
    uMicroPaletteMode:gl.getUniformLocation(prog, 'u_microPaletteMode'),
    uGridExtent:      gl.getUniformLocation(prog, 'u_gridExtent'),
    uMicroSubdiv:     gl.getUniformLocation(prog, 'u_microSubdiv'),
    uMacroAltColor:   gl.getUniformLocation(prog, 'u_macroAltColor'),
    uMacroAltMode:    gl.getUniformLocation(prog, 'u_macroAltMode'),
    uCamPanZ:         gl.getUniformLocation(prog, 'u_camPanZ'),
    uMicroLineRatio:  gl.getUniformLocation(prog, 'u_microLineRatio'),
    uWireOpacity:     gl.getUniformLocation(prog, 'u_wireOpacity'),
    uJitter:        gl.getUniformLocation(prog, 'u_jitter'),
    uCamQuatMat:    gl.getUniformLocation(prog, 'u_camQuatMat'),
    uTileOffset:    gl.getUniformLocation(prog, 'u_tileOffset'),
    uTotalRes:      gl.getUniformLocation(prog, 'u_totalRes'),
    uNormMinDim:    gl.getUniformLocation(prog, 'u_normMinDim'),
    uSpin:          gl.getUniformLocation(prog, 'u_spin'),
    uPhoto:         gl.getUniformLocation(prog, 'u_photo'),
  };
  return function bindAllUniforms(opts: BindOpts) {
    const { uniforms, tempSliderRaw, camQuatMat, time, jitter,
      overrideRes, tileOffset = [0, 0], totalRes = [0, 0],
      overrideLineWidthPx, overrideTileMode, normMinDim, coherence = 0 } = opts;
    const canvasW    = overrideRes ? overrideRes[0] : gl.canvas.width;
    const canvasH    = overrideRes ? overrideRes[1] : gl.canvas.height;
    const lineWidth  = overrideLineWidthPx !== undefined ? overrideLineWidthPx : uniforms.lineWidthPx;
    const normDim    = normMinDim ?? Math.min(canvasW, canvasH);
    const tileMode   = overrideTileMode !== undefined ? overrideTileMode : uniforms.tileMode;
    const logTemp    = getLogarithmicTemperature(tempSliderRaw);
    const wireRgb    = hexToRgb(uniforms.wireColor);
    const skyRgb     = hexToRgb(uniforms.skyColor);
    gl.uniform2f(locs.uRes,           canvasW, canvasH);
    gl.uniform1f(locs.uTime,          time);
    gl.uniform1f(locs.uBlend,         uniforms.blend);
    gl.uniform1f(locs.uChaos,         uniforms.chaos);
    gl.uniform1f(locs.uFog,           uniforms.fog);
    gl.uniform1f(locs.uTemperature,   logTemp);
    gl.uniform1f(locs.uLineWidthPx,   lineWidth);
    gl.uniform1f(locs.uSolidity,      uniforms.solidity);
    gl.uniform1f(locs.uCornerSolidity,uniforms.cornerSolidity);
    gl.uniform1f(locs.uRandomSolidity,uniforms.randomSolidity);
    gl.uniform1f(locs.uCoherence,     coherence);
    gl.uniform1f(locs.uOpacity,       uniforms.opacity);
    gl.uniform1f(locs.uCellInches,    uniforms.cellInches);
    gl.uniform1f(locs.uCamYaw,        uniforms.camYaw);
    gl.uniform1f(locs.uCamPitch,      uniforms.camPitch);
    gl.uniform1f(locs.uCamZoom,       uniforms.camZoom);
    gl.uniform2f(locs.uCamPan,        uniforms.camPanX, uniforms.camPanY);
    gl.uniform3f(locs.uWireColor,     wireRgb[0], wireRgb[1], wireRgb[2]);
    gl.uniform3f(locs.uSkyColor,      skyRgb[0],  skyRgb[1],  skyRgb[2]);
    gl.uniform1i(locs.uShapeType,       uniforms.shapeType);
    gl.uniform1i(locs.uTileMode,        tileMode);
    gl.uniform1i(locs.uCamMode,         uniforms.camMode);
    gl.uniform1i(locs.uLatticeMode,     uniforms.latticeMode);
    gl.uniform1i(locs.uShowMicro,       uniforms.showMicro);
    const mwRgb = hexToRgb(uniforms.microWireColor);
    gl.uniform3f(locs.uMicroWireColor,  mwRgb[0], mwRgb[1], mwRgb[2]);
    gl.uniform1f(locs.uLatticeIntensity,uniforms.latticeIntensity);
    gl.uniform1i(locs.uMicroPaletteMode, uniforms.microPaletteMode);
    gl.uniform1f(locs.uGridExtent,       uniforms.gridExtent);
    gl.uniform1f(locs.uMicroSubdiv,      uniforms.microSubdiv);
    const maRgb = hexToRgb(uniforms.macroAltColor);
    gl.uniform3f(locs.uMacroAltColor,    maRgb[0], maRgb[1], maRgb[2]);
    gl.uniform1i(locs.uMacroAltMode,     uniforms.macroAltMode);
    gl.uniform1f(locs.uCamPanZ,          uniforms.camPanZ);
    gl.uniform1f(locs.uMicroLineRatio,   uniforms.microLineRatio);
    gl.uniform1f(locs.uWireOpacity,      uniforms.wireOpacity);
    gl.uniform2f(locs.uJitter,        jitter[0], jitter[1]);
    gl.uniformMatrix3fv(locs.uCamQuatMat, false, camQuatMat);
    gl.uniform2f(locs.uTileOffset,    tileOffset[0], tileOffset[1]);
    gl.uniform2f(locs.uTotalRes,      totalRes[0],   totalRes[1]);
    gl.uniform1f(locs.uNormMinDim,    normDim);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, spinTex);
    gl.uniform1i(locs.uSpin, 5);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, photoTexRef.current ?? defaultPhotoTex);
    gl.uniform1i(locs.uPhoto, 7);
  };
}

// ---------------------------------------------------------------------------
// CRYSTAL UNIFORM BINDER — mirrors buildUniformBinder for FRAGMENT_SHADER_CRYSTAL
// ---------------------------------------------------------------------------
function buildCrystalUniformBinder(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  spinTex: WebGLTexture,
  photoTexRef: React.MutableRefObject<WebGLTexture | null>,
  defaultPhotoTex: WebGLTexture
): (opts: BindOpts) => void {
  const locs = {
    u_camQuatMat:  gl.getUniformLocation(prog, 'u_camQuatMat'),
    u_camPan:      gl.getUniformLocation(prog, 'u_camPan'),
    u_camPanZ:     gl.getUniformLocation(prog, 'u_camPanZ'),
    u_camZoom:     gl.getUniformLocation(prog, 'u_camZoom'),
    u_res:         gl.getUniformLocation(prog, 'u_res'),
    u_time:        gl.getUniformLocation(prog, 'u_time'),
    u_normMinDim:  gl.getUniformLocation(prog, 'u_normMinDim'),
    u_lineWidthPx: gl.getUniformLocation(prog, 'u_lineWidthPx'),
    u_wireColor:   gl.getUniformLocation(prog, 'u_wireColor'),
    u_skyColor:    gl.getUniformLocation(prog, 'u_skyColor'),
    u_fog:         gl.getUniformLocation(prog, 'u_fog'),
    u_spin:        gl.getUniformLocation(prog, 'u_spin'),
    u_photo:       gl.getUniformLocation(prog, 'u_photo'),
    u_shapeType:   gl.getUniformLocation(prog, 'u_shapeType'),
    u_recursion:   gl.getUniformLocation(prog, 'u_recursion'),
    u_palette:     gl.getUniformLocation(prog, 'u_palette'),
    u_temperature: gl.getUniformLocation(prog, 'u_temperature'),
    u_chaos:       gl.getUniformLocation(prog, 'u_chaos'),
    u_gridExtent:  gl.getUniformLocation(prog, 'u_gridExtent'),
    u_wireOpacity: gl.getUniformLocation(prog, 'u_wireOpacity'),
    u_cellInches:   gl.getUniformLocation(prog, 'u_cellInches'),
    u_latticeMode:  gl.getUniformLocation(prog, 'u_latticeMode'),
  };
  return (opts: BindOpts) => {
    const { uniforms, tempSliderRaw, camQuatMat, time,
      overrideRes, overrideLineWidthPx, normMinDim } = opts;
    const canvasW  = overrideRes ? overrideRes[0] : gl.canvas.width;
    const canvasH  = overrideRes ? overrideRes[1] : gl.canvas.height;
    const normDim  = normMinDim ?? Math.min(canvasW, canvasH);
    const lineWidth = overrideLineWidthPx ?? uniforms.lineWidthPx;
    const wireRgb  = hexToRgb(uniforms.wireColor);
    const skyRgb   = hexToRgb(uniforms.skyColor);
    if (locs.u_camQuatMat) gl.uniformMatrix3fv(locs.u_camQuatMat, false, camQuatMat);
    if (locs.u_camPan)     gl.uniform2f(locs.u_camPan, uniforms.camPanX, uniforms.camPanY);
    if (locs.u_camPanZ)    gl.uniform1f(locs.u_camPanZ, uniforms.camPanZ);
    if (locs.u_camZoom)    gl.uniform1f(locs.u_camZoom, uniforms.camZoom);
    if (locs.u_res)        gl.uniform2f(locs.u_res, canvasW, canvasH);
    if (locs.u_time)       gl.uniform1f(locs.u_time, time);
    if (locs.u_normMinDim) gl.uniform1f(locs.u_normMinDim, normDim);
    if (locs.u_lineWidthPx)gl.uniform1f(locs.u_lineWidthPx, lineWidth);
    if (locs.u_wireColor)  gl.uniform3f(locs.u_wireColor, wireRgb[0], wireRgb[1], wireRgb[2]);
    if (locs.u_skyColor)   gl.uniform3f(locs.u_skyColor,  skyRgb[0],  skyRgb[1],  skyRgb[2]);
    if (locs.u_fog)        gl.uniform1f(locs.u_fog, uniforms.fog);
    if (locs.u_spin) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, spinTex);
      gl.uniform1i(locs.u_spin, 5);
    }
    if (locs.u_photo) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, photoTexRef.current ?? defaultPhotoTex);
      gl.uniform1i(locs.u_photo, 7);
    }
    if (locs.u_shapeType)   gl.uniform1i(locs.u_shapeType, uniforms.shapeType);
    if (locs.u_recursion)   gl.uniform1f(locs.u_recursion,  uniforms.recursion  ?? 0);
    if (locs.u_palette)     gl.uniform1i(locs.u_palette,    uniforms.palette    ?? 0);
    if (locs.u_temperature) gl.uniform1f(locs.u_temperature, getLogarithmicTemperature(tempSliderRaw));
    if (locs.u_chaos)       gl.uniform1f(locs.u_chaos,       uniforms.chaos);
    if (locs.u_gridExtent)  gl.uniform1f(locs.u_gridExtent,  uniforms.gridExtent);
    if (locs.u_wireOpacity) gl.uniform1f(locs.u_wireOpacity, uniforms.wireOpacity);
    if (locs.u_cellInches)   gl.uniform1f(locs.u_cellInches,   uniforms.cellInches);
    if (locs.u_latticeMode)  gl.uniform1i(locs.u_latticeMode,  uniforms.latticeMode);
  };
}

// DODEC UNIFORM BINDER — minimal camera-only binder for FRAGMENT_SHADER_DODEC
// ---------------------------------------------------------------------------
function buildDodecUniformBinder(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
): (opts: BindOpts) => void {
  const locs = {
    u_camQuatMat:  gl.getUniformLocation(prog, 'u_camQuatMat'),
    u_camPan:      gl.getUniformLocation(prog, 'u_camPan'),
    u_camPanZ:     gl.getUniformLocation(prog, 'u_camPanZ'),
    u_camZoom:     gl.getUniformLocation(prog, 'u_camZoom'),
    u_camYaw:      gl.getUniformLocation(prog, 'u_camYaw'),
    u_camPitch:    gl.getUniformLocation(prog, 'u_camPitch'),
    u_camMode:     gl.getUniformLocation(prog, 'u_camMode'),
    u_res:         gl.getUniformLocation(prog, 'u_res'),
    u_time:        gl.getUniformLocation(prog, 'u_time'),
    u_normMinDim:  gl.getUniformLocation(prog, 'u_normMinDim'),
    u_lineWidthPx: gl.getUniformLocation(prog, 'u_lineWidthPx'),
    u_wireColor:   gl.getUniformLocation(prog, 'u_wireColor'),
    u_skyColor:    gl.getUniformLocation(prog, 'u_skyColor'),
    u_fog:         gl.getUniformLocation(prog, 'u_fog'),
  };
  return (opts: BindOpts) => {
    const { uniforms, camQuatMat, time, overrideRes, overrideLineWidthPx, normMinDim } = opts;
    const canvasW  = overrideRes ? overrideRes[0] : gl.canvas.width;
    const canvasH  = overrideRes ? overrideRes[1] : gl.canvas.height;
    const normDim  = normMinDim ?? Math.min(canvasW, canvasH);
    const lineWidth = overrideLineWidthPx ?? uniforms.lineWidthPx;
    const wireRgb  = hexToRgb(uniforms.wireColor);
    const skyRgb   = hexToRgb(uniforms.skyColor);
    if (locs.u_camQuatMat)  gl.uniformMatrix3fv(locs.u_camQuatMat, false, camQuatMat);
    if (locs.u_camPan)      gl.uniform2f(locs.u_camPan, uniforms.camPanX, uniforms.camPanY);
    if (locs.u_camPanZ)     gl.uniform1f(locs.u_camPanZ, uniforms.camPanZ);
    if (locs.u_camZoom)     gl.uniform1f(locs.u_camZoom, uniforms.camZoom);
    if (locs.u_camYaw)      gl.uniform1f(locs.u_camYaw,   uniforms.camYaw);
    if (locs.u_camPitch)    gl.uniform1f(locs.u_camPitch, uniforms.camPitch);
    if (locs.u_camMode)     gl.uniform1i(locs.u_camMode,  uniforms.camMode);
    if (locs.u_res)         gl.uniform2f(locs.u_res, canvasW, canvasH);
    if (locs.u_time)        gl.uniform1f(locs.u_time, time);
    if (locs.u_normMinDim)  gl.uniform1f(locs.u_normMinDim, normDim);
    if (locs.u_lineWidthPx) gl.uniform1f(locs.u_lineWidthPx, lineWidth);
    if (locs.u_wireColor)   gl.uniform3f(locs.u_wireColor, wireRgb[0], wireRgb[1], wireRgb[2]);
    if (locs.u_skyColor)    gl.uniform3f(locs.u_skyColor,  skyRgb[0],  skyRgb[1],  skyRgb[2]);
    if (locs.u_fog)         gl.uniform1f(locs.u_fog, uniforms.fog);
  };
}

// ---------------------------------------------------------------------------
// WEBGL ENGINE MANAGER — viewport scaling + chunked tile export
// ---------------------------------------------------------------------------
class WebGLEngineManager {
  static updateLiveViewport(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, isDraftMode: boolean): boolean {
    const scaleFactor  = isDraftMode ? 0.5 : (window.devicePixelRatio || 1);
    const displayWidth  = Math.round(canvas.clientWidth  * scaleFactor);
    const displayHeight = Math.round(canvas.clientHeight * scaleFactor);
    if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
      canvas.width  = displayWidth;
      canvas.height = displayHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      return true;
    }
    return false;
  }

  static async exportStandardPhoto(
    gl: WebGL2RenderingContext,
    setStatus: React.Dispatch<React.SetStateAction<'idle'|'running'|'done'|'error'>>
  ): Promise<void> {
    setStatus('running');
    try {
      const width = gl.canvas.width; const height = gl.canvas.height;

      // The context was created with preserveDrawingBuffer:true, so the last
      // composited accumulation frame is already sitting in the default
      // framebuffer — exactly what the user sees.  Just read it; no re-render,
      // no screen disturbance, no jitter/time mismatch.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

      flipPixelsY(pixels, width, height);
      const saveCanvas = document.createElement('canvas');
      saveCanvas.width = width; saveCanvas.height = height;
      const ctx = saveCanvas.getContext('2d')!;
      const imgData = ctx.createImageData(width, height);
      imgData.data.set(pixels); ctx.putImageData(imgData, 0, 0);
      const fontSize = Math.max(28, Math.round(width * 0.018));
      ctx.font = `bold ${fontSize}px Inter, Arial, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.30)'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      if (!insiderUnlocked()) ctx.fillText('AWL Creative Suite', width - Math.round(width * 0.012), height - Math.round(height * 0.012));
      const filename = `AWL-Heisenberg-${Date.now()}.jpg`;
      saveCanvas.toBlob(async (blob) => {
        if (!blob) { setStatus('error'); setTimeout(() => setStatus('idle'), 3000); return; }
        try {
          const file = new File([blob], filename, { type: 'image/jpeg' });
          if (navigator.share && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'AWL Heisenberg Lattice' });
          } else {
           const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }
          setStatus('done');
        } catch { setStatus('error'); }
        setTimeout(() => setStatus('idle'), 3000);
      }, 'image/jpeg', 0.95);
    } catch (err) { console.error('AWL export:', err); setStatus('error'); setTimeout(() => setStatus('idle'), 3000); }
  }

  private static async renderProportionalChunkedMaster(
    gl: WebGL2RenderingContext, prog: WebGLProgram, posBuffer: WebGLBuffer,
    bindAllUniforms: (opts: BindOpts) => void, uniformsSnap: ReturnType<typeof buildUniformsSnap>,
    tempSliderRaw: number, camQuatMat: number[] | Float32Array, physicalCanvasW: number,
    maxDimensionTier: number, filenameLabel: string,
    setStatus: React.Dispatch<React.SetStateAction<'idle'|'running'|'done'|'error'>>,
    onProgress?: (p: number) => void
  ): Promise<void> {
    // Derive proportional dimensions from live canvas shape — eliminates widescreen stretch
    const liveAspect = gl.canvas.width / gl.canvas.height;
    let targetWidth: number, targetHeight: number;
    if (liveAspect >= 1.0) {
      targetWidth  = maxDimensionTier;
      targetHeight = Math.round(maxDimensionTier / liveAspect);
    } else {
      targetHeight = maxDimensionTier;
      targetWidth  = Math.round(maxDimensionTier * liveAspect);
    }
    setStatus('running');
    try {
      const tileSize = 2048;
      const cols = Math.ceil(targetWidth / tileSize);
      const rows = Math.ceil(targetHeight / tileSize);
      const totalTiles = cols * rows;
      let completedTiles = 0;
      const masterCanvas = document.createElement('canvas');
      masterCanvas.width = targetWidth; masterCanvas.height = targetHeight;
      const masterCtx = masterCanvas.getContext('2d')!;
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      const posAttr = gl.getAttribLocation(prog, 'position');
      gl.enableVertexAttribArray(posAttr);
      gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);
      const exportLineW = calculateExportLineWidth(uniformsSnap.lineWidthPx, physicalCanvasW, targetWidth);
      const currentTime = performance.now() * 0.001;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * tileSize; const y = r * tileSize;
          const tileW = Math.min(tileSize, targetWidth - x);
          const tileH = Math.min(tileSize, targetHeight - y);
          const tileFBO = gl.createFramebuffer()!;
          const tileTex = gl.createTexture()!;
          gl.bindTexture(gl.TEXTURE_2D, tileTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tileW, tileH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.bindFramebuffer(gl.FRAMEBUFFER, tileFBO);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tileTex, 0);
          gl.viewport(0, 0, tileW, tileH);
          bindAllUniforms({ uniforms: uniformsSnap, tempSliderRaw, camQuatMat,
            time: currentTime, jitter: [0, 0],
            overrideRes: [tileW, tileH], tileOffset: [x, y],
            totalRes: [targetWidth, targetHeight],
            overrideLineWidthPx: exportLineW, overrideTileMode: 0,
            normMinDim: Math.min(targetWidth, targetHeight) });
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          const pixels = new Uint8Array(tileW * tileH * 4);
          gl.readPixels(0, 0, tileW, tileH, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.deleteFramebuffer(tileFBO); gl.deleteTexture(tileTex);
          flipPixelsY(pixels, tileW, tileH);
          const tileCanvas = document.createElement('canvas');
          tileCanvas.width = tileW; tileCanvas.height = tileH;
          const tileCtx = tileCanvas.getContext('2d')!;
          const imgData = tileCtx.createImageData(tileW, tileH);
          imgData.data.set(pixels); tileCtx.putImageData(imgData, 0, 0);
          masterCtx.drawImage(tileCanvas, x, targetHeight - y - tileH);
          completedTiles++;
          if (onProgress) onProgress(completedTiles / totalTiles);
        }
      }
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const fontSize = Math.max(28, Math.round(targetWidth * 0.018));
      masterCtx.font = `bold ${fontSize}px Inter, Arial, sans-serif`;
      masterCtx.fillStyle = 'rgba(255,255,255,0.30)'; masterCtx.textAlign = 'right'; masterCtx.textBaseline = 'bottom';
      if (!insiderUnlocked()) masterCtx.fillText('AWL Creative Suite', targetWidth - Math.round(targetWidth * 0.012), targetHeight - Math.round(targetHeight * 0.012));
      const filename = `AWL-Heisenberg-${filenameLabel}-${targetWidth}x${targetHeight}-${Date.now()}.jpg`;
      masterCanvas.toBlob(async (blob) => {
        if (!blob) { setStatus('error'); setTimeout(() => setStatus('idle'), 3000); return; }
        try {
          const file = new File([blob], filename, { type: 'image/jpeg' });
          if (navigator.share && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'AWL Heisenberg Lattice' });
          } else {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }
          setStatus('done');
        } catch { setStatus('error'); }
        setTimeout(() => setStatus('idle'), 3000);
      }, 'image/jpeg', 1.0);
    } catch (err) { console.error('AWL chunked export:', err); setStatus('error'); setTimeout(() => setStatus('idle'), 3000); }
  }

  static async export4KMaster(
    gl: WebGL2RenderingContext, prog: WebGLProgram, posBuffer: WebGLBuffer,
    bindAllUniforms: (opts: BindOpts) => void, uniformsSnap: ReturnType<typeof buildUniformsSnap>,
    tempSliderRaw: number, camQuatMat: number[] | Float32Array, physicalCanvasW: number,
    setStatus: React.Dispatch<React.SetStateAction<'idle'|'running'|'done'|'error'>>
  ): Promise<void> {
    return this.renderProportionalChunkedMaster(gl, prog, posBuffer, bindAllUniforms, uniformsSnap, tempSliderRaw, camQuatMat, physicalCanvasW, 3840, '4k', setStatus);
  }

  static async export8KMaster(
    gl: WebGL2RenderingContext, prog: WebGLProgram, posBuffer: WebGLBuffer,
    bindAllUniforms: (opts: BindOpts) => void, uniformsSnap: ReturnType<typeof buildUniformsSnap>,
    tempSliderRaw: number, camQuatMat: number[] | Float32Array, physicalCanvasW: number,
    setStatus: React.Dispatch<React.SetStateAction<'idle'|'running'|'done'|'error'>>
  ): Promise<void> {
    return this.renderProportionalChunkedMaster(gl, prog, posBuffer, bindAllUniforms, uniformsSnap, tempSliderRaw, camQuatMat, physicalCanvasW, 7680, '8k', setStatus);
  }
}

export default function App39() {
  const { registerInteraction } = useDelayware();

  const canvasRef         = useRef<HTMLCanvasElement | null>(null);
  const glRef             = useRef<WebGL2RenderingContext | null>(null);
  const photoTexRef       = useRef<WebGLTexture | null>(null);
  const rawImageRef       = useRef<HTMLImageElement | null>(null);
  const tileDimsRef       = useRef({ w: 2048, h: 2048 });
  // Capture last-frame uniforms so export reads exactly what was on screen
  const lastFrameTimeRef    = useRef<number>(0);
  const lastFrameNormDimRef = useRef<number>(1);

  // Gesture state
  const gestureRef = useRef({
    active: false, fingers: 0,
    lastX: 0, lastY: 0,
    lastPinchDist: 0,
    lastMidX: 0, lastMidY: 0,
  });

  const [exportStatus,   setExportStatus]   = useState<'idle'|'running'|'done'|'error'>('idle');
  const [export4KStatus, setExport4KStatus] = useState<'idle'|'running'|'done'|'error'>('idle');
  const [export8KStatus, setExport8KStatus] = useState<'idle'|'running'|'done'|'error'>('idle');
  const [isDraftMode,    setIsDraftMode]    = useState(false);

  const [blend,           setBlend]           = useState(0.1);
  const [chaos,           setChaos]           = useState(0.0);
  const [fog,             setFog]             = useState(0.15);
  const [lineWidthPx,     setLineWidthPx]     = useState(3.0);
  const [solidity,        setSolidity]        = useState(0.0);
  const [cornerSolidity,  setCornerSolidity]  = useState(0.0);
  const [randomSolidity,  setRandomSolidity]  = useState(0.0);
  const [coherence,       setCoherence]       = useState(0.0);
  const [opacity,         setOpacity]         = useState(1.0);
  const [cellInches,  setCellInches]  = useState(1.0);
  const [camYaw,      setCamYaw]      = useState(0.0);
  const [camPitch,    setCamPitch]    = useState(0.0);
  const [camZoom,     setCamZoom]     = useState(2.2);
  const [shapeType,   setShapeType]   = useState(0);
  const [tileMode,    setTileMode]    = useState(0);
  const [camMode,     setCamMode]     = useState(0);
  const [latticeMode,      setLatticeMode]      = useState(0);
  const [showMicro,        setShowMicro]        = useState(1);
  const [microWireColor,   setMicroWireColor]   = useState('#4488ff');
  const [latticeIntensity, setLatticeIntensity] = useState(1.0);
  const [microPaletteMode, setMicroPaletteMode] = useState(0);
  const [gridExtent,       setGridExtent]       = useState(0.0);
  const [wireColor,        setWireColor]        = useState('#000000');
  const [skyColor,    setSkyColor]    = useState('#ffffff');
  const [camPanX,     setCamPanX]     = useState(0.0);
  const [camPanY,     setCamPanY]     = useState(0.0);
  const [camPanZ,     setCamPanZ]     = useState(0.0);
  const [microSubdiv,   setMicroSubdiv]   = useState(3.0);
  const [macroAltColor, setMacroAltColor] = useState('#ff4400');
  const [macroAltMode,  setMacroAltMode]  = useState(0);
  const [microLineRatio, setMicroLineRatio] = useState(0.5);
  const [wireOpacity,    setWireOpacity]    = useState(1.0);
  const [recursion,      setRecursion]      = useState(0.0);
  const [palette,        setPalette]        = useState(0);
  const [shaderMode,     setShaderMode]     = useState(0); // 0=Classic, 1=Crystal
  const [spectreMode,    setSpectreMode]    = useState(true);
  const [aperiodicPairsMode, setAperiodicPairsMode] = useState(false);
  const [aperiodicPairSystem, setAperiodicPairSystem] = useState<AperiodicPairSystem>('kites-darts');
  const [aperiodicPairShowChairs, setAperiodicPairShowChairs] = useState(false);
  const [aperiodicSpectreStretch, setAperiodicSpectreStretch] = useState(31);
  const [penroseMode,    setPenroseMode]    = useState(false);
  const [diskPackingMode, setDiskPackingMode] = useState(false);
  const [diskPackingSnapshot, setDiskPackingSnapshot] = useState<DiskPackingSnapshot | null>(null);
  const [diskPackingSource, setDiskPackingSource] = useState<'penrose' | 'danzer'>('penrose');
  const [diskPackingCap, setDiskPackingCap] = useState(DISK_PACKING_STANDARD_CAP);
  const [diskPackingIncludeVertices, setDiskPackingIncludeVertices] = useState(true);
  const [diskPackingIncludeCenters, setDiskPackingIncludeCenters] = useState(true);
  const diskPackingBuildIdRef = useRef(0);
  const diskPackingCapDraftRef = useRef(DISK_PACKING_STANDARD_CAP);
  const diskPackingCapCommittedRef = useRef(DISK_PACKING_STANDARD_CAP);
  const diskPackingCapCommitTimerRef = useRef<number | null>(null);
  const [diskPackingForceDisplay, setDiskPackingForceDisplay] = useState(false);
  const [diskPackingCalculating, setDiskPackingCalculating] = useState(false);
  const [diskPackingError, setDiskPackingError] = useState<string | null>(null);
  const [diskPackingShowSourceGeometry, setDiskPackingShowSourceGeometry] = useState(true);
  const [diskPackingShowSourceUnderlay, setDiskPackingShowSourceUnderlay] = useState(false);
  const [diskPackingShowHierarchy, setDiskPackingShowHierarchy] = useState(false);
  const [diskPackingShowLabels, setDiskPackingShowLabels] = useState(false);
  const [diskPackingVertexDiameter, setDiskPackingVertexDiameter] = useState(1);
  const [diskPackingCenterDiameter, setDiskPackingCenterDiameter] = useState(1);
  const [diskPackingOverallSize, setDiskPackingOverallSize] = useState(1);
  const [diskPackingHierarchyCurve, setDiskPackingHierarchyCurve] = useState(0.42);
  const [diskPackingHierarchyFloor, setDiskPackingHierarchyFloor] = useState(0.08);
  const [diskPackingVertexOutlineWidth, setDiskPackingVertexOutlineWidth] = useState(1);
  const [diskPackingCenterOutlineWidth, setDiskPackingCenterOutlineWidth] = useState(1);
  const [diskPackingSourceRingWidth, setDiskPackingSourceRingWidth] = useState(1);
  const [diskPackingSourceRingDiameter, setDiskPackingSourceRingDiameter] = useState(1);
  const [diskPackingSourceRingColor, setDiskPackingSourceRingColor] = useState('#38bdf8');
  const [diskPackingBringSourceRingsForward, setDiskPackingBringSourceRingsForward] = useState(false);
  const [diskPackingRecursiveSizing, setDiskPackingRecursiveSizing] = useState(true);
  const [diskPackingHierarchySizingMode, setDiskPackingHierarchySizingMode] = useState<DiskPackingSizingMode>('edge-fit');
  const [diskPackingBoundaryWidth, setDiskPackingBoundaryWidth] = useState(1);
  const [diskPackingBlendMode, setDiskPackingBlendMode] = useState<DiskPackingBlendMode>('x-ray');
  const [diskPackingCapacityOpacity, setDiskPackingCapacityOpacity] = useState(1);
  const [danzerMode,     setDanzerMode]     = useState(false);
  const [sphinxMode,     setSphinxMode]     = useState(false);
  const [penroseGeneration, setPenroseGeneration] = useState(4);
  const [danzerGeneration, setDanzerGeneration] = useState(3);
  const [contourPanelOpen, setContourPanelOpen] = useState(false);
  const [contourPanelPosition, setContourPanelPosition] = useState(() => {
    const width = Math.min(380, Math.max(0, window.innerWidth - 20));
    return { left: Math.min(264, Math.max(0, window.innerWidth - width)), top: 52 };
  });
  const [contourChildSeed, setContourChildSeed] = useState<HeisenbergContourSeed | null>(null);
  const contourSourceRef = useRef<HeisenbergContourSource | null>(null);
  const emptyContourSeed = useMemo(() => createHeisenbergContourSeed([], "Current Heisenberg tile view"), []);
  const [contourOverlay, setContourOverlay] = useState<ContourOverlay | null>(null);
  const [sphinxGeneration, setSphinxGeneration] = useState(4);
  const [danzerScaleDepth, setDanzerScaleDepth] = useState(2);
  const [danzerNestedDepth, setDanzerNestedDepth] = useState(3);
  const [danzerParentColorStrength, setDanzerParentColorStrength] = useState(0.65);
  const [sphinxColorInheritance, setSphinxColorInheritance] = useState(0.65);
  const [sphinxOutlineColorsInherited, setSphinxOutlineColorsInherited] = useState(true);
  const [sphinxUseComplementaryOutlines, setSphinxUseComplementaryOutlines] = useState(false);
  const [danzerImageSource, setDanzerImageSource] = useState<PolygonImageSource | null>(null);
  const [danzerImageInfo, setDanzerImageInfo] = useState<{ name: string; width: number; height: number } | null>(null);
  const [danzerImageWarpAmount, setDanzerImageWarpAmount] = useState(0.72);
  const [danzerImagePaletteOverlay, setDanzerImagePaletteOverlay] = useState(false);
  const [danzerImagePaletteOverlayOpacity, setDanzerImagePaletteOverlayOpacity] = useState(0.35);
  const [danzerImageLoading, setDanzerImageLoading] = useState(false);
  const [danzerImageError, setDanzerImageError] = useState<string | null>(null);
  const danzerImageSourceRef = useRef<PolygonImageSource | null>(null);
  const danzerImageInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => {
    const current = danzerImageSourceRef.current;
    if (current && 'close' in current && typeof current.close === 'function') current.close();
  }, []);
  const [spectreGeometryMode, setSpectreGeometryMode] = useState<SpectreGeometryMode>('spectre');
  const contourSourceSupported = spectreMode && (
    aperiodicPairsMode || penroseMode || danzerMode || sphinxMode
    || spectreGeometryMode === 'spectre'
    || spectreGeometryMode === 'silver-chair-a'
    || spectreGeometryMode === 'silver-chair-b'
    || spectreGeometryMode === 'twin-peaks'
    || spectreGeometryMode === 'hilbert'
    || spectreGeometryMode === 'plastic'
    || spectreGeometryMode === 'sqrt-chi'
    || spectreGeometryMode === 'miki-supergolden'
  );
  const handleContourSourceChange = useCallback((source: HeisenbergContourSource | null) => {
    contourSourceRef.current = source;
    setContourChildSeed(source ? createHeisenbergContourSeed([], source.sourceLabel) : null);
    setContourOverlay(null);
  }, []);
  const applyVisibleContours = useCallback((): string | null => {
    const visible = contourSourceRef.current?.captureVisible?.();
    if (!visible) return "The tile view is not ready. Wait for the artwork to draw, then press Apply.";
    const unique = new Set<string>();
    for (const polygon of visible.polygons) for (const point of polygon.vertices) {
      unique.add(`${Math.round(point.x * 1e8)},${Math.round(point.y * 1e8)}`);
    }
    if (!unique.size) return "No tile vertices are inside the artwork view. Pan or zoom to include some, then apply.";
    if (unique.size > 2000) return `Too heavy: ${unique.size.toLocaleString()} visible vertices. Nothing was calculated. Zoom in until fewer than 2,001 vertices are visible, then apply again.`;
    setContourChildSeed(createHeisenbergContourSeed(visible.polygons, visible.sourceLabel));
    return null;
  }, []);
  const closeContourHelper = useCallback(() => {
    setContourPanelOpen(false);
    setContourChildSeed(null);
    setContourOverlay(null);
  }, []);
  useEffect(() => {
    if (!contourPanelOpen || contourSourceSupported) return;
    setContourChildSeed(null);
    setContourOverlay(null);
  }, [contourPanelOpen, contourSourceSupported]);
  useEffect(() => {
    if (!contourPanelOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeContourHelper();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [closeContourHelper, contourPanelOpen]);
  useEffect(() => {
    if (!spectreMode || penroseMode || danzerMode || sphinxMode || diskPackingMode
      || (spectreGeometryMode !== 'spectre' && aperiodicPairsMode)) {
      setAperiodicPairsMode(false);
    }
  }, [aperiodicPairsMode, danzerMode, diskPackingMode, penroseMode, spectreGeometryMode, spectreMode, sphinxMode]);
  const [krinkleOptions, setKrinkleOptions] = useState<KrinkleOptions>({
    m: 3, k: 7, t: 2, offset: false, arrangement: 'fan',
  });
  const [krinklePresetLabel, setKrinklePresetLabel] = useState('(3, 7, 14) · 2025 Fig. 1a');
  const [krinkleColorStructure, setKrinkleColorStructure] = useState<KrinkleColorStructure>('spiralGradient');
  const [krinkleSpiralTightness, setKrinkleSpiralTightness] = useState(0.62);
  const [krinkleSpiralSource, setKrinkleSpiralSource] = useState<KrinkleSpiralSource>('publishedCount');
  const [krinkleSpiralDirection, setKrinkleSpiralDirection] = useState<KrinkleSpiralDirection>('counterclockwise');
  const [krinkleSpiralArmCount, setKrinkleSpiralArmCount] = useState(8);
  const [plasticGeneration, setPlasticGeneration] = useState(28);
  const [plasticHierarchy, setPlasticHierarchy] = useState(DEFAULT_PLASTIC_HIERARCHY);
  const [plasticFaceStyle, setPlasticFaceStyle] = useState(DEFAULT_PLASTIC_RHO_FACE_STYLE);
  const [sqrtChiGeneration, setSqrtChiGeneration] = useState(36);
  const [silverChairGeneration, setSilverChairGeneration] = useState(4);
  const [twinPeaksGeneration, setTwinPeaksGeneration] = useState(3);
  const [twinPeaksParallelogramMode, setTwinPeaksParallelogramMode] = useState(false);
  const [twinPeaksSearchChildCount, setTwinPeaksSearchChildCount] = useState(5);
  const [twinPeaksSearchAllowMirroring, setTwinPeaksSearchAllowMirroring] = useState(false);
  const [twinPeaksSearchGridResolution, setTwinPeaksSearchGridResolution] = useState<'coarse' | 'medium' | 'fine'>('medium');
  const [twinPeaksSearchStatus, setTwinPeaksSearchStatus] = useState<'idle' | 'searching' | 'found' | 'not-found' | 'limit' | 'error'>('idle');
  const [twinPeaksSearchProgress, setTwinPeaksSearchProgress] = useState({ placementsTried: 0, candidateCount: 0 });
  const [twinPeaksSearchResult, setTwinPeaksSearchResult] = useState<Extract<TwinPeaksSearchResult, { status: 'found' }> | null>(null);
  const [twinPeaksSearchSolutionIndex, setTwinPeaksSearchSolutionIndex] = useState(0);
  const [twinPeaksSearchVisualFrame, setTwinPeaksSearchVisualFrame] = useState<TwinPeaksSearchVisualFrame | null>(null);
  const [twinPeaksSearchVisible, setTwinPeaksSearchVisible] = useState(false);
  const [twinPeaksSearchPairAsParallelogram, setTwinPeaksSearchPairAsParallelogram] = useState(false);
  const [twinPeaksSearchError, setTwinPeaksSearchError] = useState<string | null>(null);
  const twinPeaksSearchLastVisualUpdateRef = useRef(0);
  const twinPeaksSearchWorkerRef = useRef<Worker | null>(null);
  const twinPeaksSearchJobRef = useRef(0);
  useEffect(() => () => {
    twinPeaksSearchWorkerRef.current?.terminate();
  }, []);
  const [twinPeaksPaletteName, setTwinPeaksPaletteName] = useState<TwinPeaksPaletteName>('fiveColor');
  const [twinPeaksPaletteColors, setTwinPeaksPaletteColors] = useState<Record<TwinPeaksPaletteName, string[]>>(
    () => ({
      fiveColor: [...TWIN_PEAKS_PALETTE_DEFAULTS.fiveColor],
      ancestry: [...TWIN_PEAKS_PALETTE_DEFAULTS.ancestry],
      peakValley: [...TWIN_PEAKS_PALETTE_DEFAULTS.peakValley],
    }),
  );
  const twinPeaksPaletteTiles = useMemo(
    () => twinPeaksParallelogramMode
      ? twinPeaksParallelogram.createPatch(twinPeaksGeneration)
      : twinPeaksPentagon(twinPeaksGeneration),
    [twinPeaksGeneration, twinPeaksParallelogramMode],
  );
  const twinPeaksSearchTiles = useMemo(
    () => {
      if (!twinPeaksSearchResult) return [];
      const solution = twinPeaksSearchResult.solutions[
        Math.min(twinPeaksSearchSolutionIndex, twinPeaksSearchResult.solutions.length - 1)
      ] ?? twinPeaksSearchResult.children;
      const single = createTwinPeaksSearchTiles(solution);
      if (!twinPeaksSearchPairAsParallelogram) return single;
      const second = single.map((tile, index) => ({
        ...tile,
        id: `twin-peaks-search-rot180-${index + 1}`,
        parentId: 'twin-peaks-search-parallelogram',
        vertices: tile.vertices.map(point => ({ x: 24 - point.x, y: 6 * Math.sqrt(3) - point.y })),
        center: { x: 24 - tile.center.x, y: 6 * Math.sqrt(3) - tile.center.y },
        orientation: tile.orientation + Math.PI,
      }));
      return [...single, ...second];
    },
    [twinPeaksSearchPairAsParallelogram, twinPeaksSearchResult, twinPeaksSearchSolutionIndex],
  );
  const twinPeaksSearchFamily = useMemo<PolygonTilingFamily>(() => ({
    id: 'twin-peaks-grid-search-result',
    name: twinPeaksSearchPairAsParallelogram
      ? 'Twin Peaks search result paired as parallelogram'
      : 'Twin Peaks exact grid-search result',
    symmetryOrder: 1,
    kindLabels: Object.fromEntries(twinPeaksSearchTiles.map((tile, index) => [tile.kind, `search child ${index + 1}`])),
    createPatch: () => twinPeaksSearchTiles,
  }), [twinPeaksSearchPairAsParallelogram, twinPeaksSearchTiles]);
  const twinPeaksSearchCanvasFrame = useMemo<TwinPeaksSearchVisualFrame | null>(() => {
    if (!twinPeaksSearchVisible) return null;
    if (twinPeaksSearchStatus === 'found' && twinPeaksSearchResult) {
      const solution = twinPeaksSearchResult.solutions[
        Math.min(twinPeaksSearchSolutionIndex, twinPeaksSearchResult.solutions.length - 1)
      ] ?? twinPeaksSearchResult.children;
      return {
        phase: 'found',
        selected: solution.map(child => child.vertices),
        outcome: 'complete',
        placementsTried: twinPeaksSearchResult.placementsTried,
      };
    }
    return twinPeaksSearchVisualFrame ?? {
      phase: 'scan',
      selected: [],
      outcome: 'testing',
      placementsTried: 0,
    };
  }, [
    twinPeaksSearchResult,
    twinPeaksSearchSolutionIndex,
    twinPeaksSearchStatus,
    twinPeaksSearchVisible,
    twinPeaksSearchVisualFrame,
  ]);
  const stopTwinPeaksGridSearch = () => {
    twinPeaksSearchWorkerRef.current?.terminate();
    twinPeaksSearchWorkerRef.current = null;
    twinPeaksSearchJobRef.current += 1;
    setTwinPeaksSearchStatus(status => status === 'searching' ? 'idle' : status);
    registerInteraction();
  };
  const runTwinPeaksGridSearch = () => {
    twinPeaksSearchWorkerRef.current?.terminate();
    const jobId = twinPeaksSearchJobRef.current + 1;
    twinPeaksSearchJobRef.current = jobId;
    setTwinPeaksSearchStatus('searching');
    setTwinPeaksSearchProgress({ placementsTried: 0, candidateCount: 0 });
    setTwinPeaksSearchError(null);
    setTwinPeaksSearchResult(null);
    setTwinPeaksSearchSolutionIndex(0);
    setTwinPeaksSearchVisible(true);
    setTwinPeaksSearchPairAsParallelogram(false);
    setTwinPeaksSearchVisualFrame(null);
    twinPeaksSearchLastVisualUpdateRef.current = 0;

    try {
      const worker = new Worker(new URL('./app39/twinPeaksSearchWorker.ts', import.meta.url), { type: 'module' });
      twinPeaksSearchWorkerRef.current = worker;
      worker.onmessage = (event: MessageEvent<{
        type: 'progress' | 'visual' | 'result' | 'error';
        jobId: number;
        placementsTried?: number;
        candidateCount?: number;
        frame?: TwinPeaksSearchVisualFrame;
        result?: TwinPeaksSearchResult;
        message?: string;
      }>) => {
        const message = event.data;
        if (message.jobId !== twinPeaksSearchJobRef.current) return;
        if (message.type === 'visual' && message.frame) {
          const now = performance.now();
          if (
            message.frame.phase === 'found'
            || now - twinPeaksSearchLastVisualUpdateRef.current >= 40
          ) {
            twinPeaksSearchLastVisualUpdateRef.current = now;
            setTwinPeaksSearchVisualFrame(message.frame);
          }
          return;
        }
        if (message.type === 'progress') {
          setTwinPeaksSearchProgress({
            placementsTried: message.placementsTried ?? 0,
            candidateCount: message.candidateCount ?? 0,
          });
          return;
        }
        worker.terminate();
        if (twinPeaksSearchWorkerRef.current === worker) twinPeaksSearchWorkerRef.current = null;
        if (message.type === 'error' || !message.result) {
          setTwinPeaksSearchStatus('error');
          setTwinPeaksSearchError(message.message ?? 'The grid search could not finish.');
          return;
        }
        setTwinPeaksSearchStatus(message.result.status);
        if (message.result.status === 'found') {
          setTwinPeaksSearchResult(message.result);
          setTwinPeaksSearchVisible(true);
          setTwinPeaksSearchSolutionIndex(0);
          const firstSolution = message.result.solutions[0];
          if (firstSolution) {
            setTwinPeaksSearchVisualFrame({
              phase: 'found',
              selected: firstSolution.map(child => child.vertices),
              outcome: 'complete',
              placementsTried: message.result.placementsTried,
            });
          }
          setTwinPeaksGeneration(0);
          setTwinPeaksParallelogramMode(false);
          setTwinPeaksSearchPairAsParallelogram(false);
          resetSpectreView();
        }
      };
      worker.onerror = event => {
        worker.terminate();
        if (twinPeaksSearchWorkerRef.current === worker) twinPeaksSearchWorkerRef.current = null;
        setTwinPeaksSearchStatus('error');
        setTwinPeaksSearchError(event.message || 'The grid-search worker stopped unexpectedly.');
      };
      worker.postMessage({
        type: 'search',
        jobId,
        childCount: twinPeaksSearchChildCount,
        allowMirroring: twinPeaksSearchAllowMirroring,
        gridResolution: twinPeaksSearchGridResolution,
      });
      registerInteraction();
    } catch (error) {
      setTwinPeaksSearchStatus('error');
      setTwinPeaksSearchError(error instanceof Error ? error.message : String(error));
    }
  };
  const twinPeaksFiveColorIndices = useMemo(
    () => twinPeaksPaletteName === 'fiveColor'
      ? buildTwinPeaksFiveColorIndices(twinPeaksPaletteTiles)
      : null,
    [twinPeaksPaletteName, twinPeaksPaletteTiles],
  );
  const twinPeaksColorMap = useMemo(
    () => twinPeaksPaletteName === 'fiveColor' && twinPeaksFiveColorIndices
      ? new Map(
        Array.from(twinPeaksFiveColorIndices, ([id, colorIndex]) => [
          id,
          twinPeaksPaletteColors.fiveColor[colorIndex] ?? '#94a3b8',
        ]),
      )
      : buildTwinPeaksPalette(
        twinPeaksPaletteTiles,
        twinPeaksPaletteName,
        twinPeaksPaletteColors[twinPeaksPaletteName],
      ),
    [twinPeaksFiveColorIndices, twinPeaksPaletteColors, twinPeaksPaletteName, twinPeaksPaletteTiles],
  );
  const twinPeaksTileColorOverride = useMemo(
    () => (tile: PolygonTile) => twinPeaksColorMap.get(tile.id) ?? '#94a3b8',
    [twinPeaksColorMap],
  );
  const [centerCurveShape, setCenterCurveShape] = useState<CenterCurveShape>('square');
  const [centerCurveBezier, setCenterCurveBezier] = useState(false);
  const [sphinxNoOverlap, setSphinxNoOverlap] = useState(false);
  const centerCurveStyleInitializedRef = useRef(false);
  const [centerCurveGeneration, setCenterCurveGeneration] = useState(3);
  const [sphinxFillSettings, setSphinxFillSettings] = useState<SphinxPathFillSettings>(() => ({
    ...DEFAULT_SPHINX_PATH_FILLS,
    regions: { ...DEFAULT_SPHINX_PATH_FILLS.regions },
    tiles: { ...DEFAULT_SPHINX_PATH_FILLS.tiles },
  }));
  const sphinxFillPreviewInitializedRef = useRef(false);
  useEffect(() => {
    if (centerCurveShape !== 'sphinx' || spectreGeometryMode !== 'hilbert' || sphinxFillPreviewInitializedRef.current) return;
    sphinxFillPreviewInitializedRef.current = true;
    // L0–L3 have no genuine closed pockets. Start the first fill preview at L4.
    setCenterCurveGeneration(level => Math.max(4, level));
  }, [centerCurveShape, spectreGeometryMode]);
  const sphinxCenterFills = useMemo(
    () => centerCurveShape === 'sphinx' ? sphinxPathFills(centerCurveGeneration,
      sphinxNoOverlap
        ? { ...sphinxFillSettings, regions: { ...sphinxFillSettings.regions, enabled: false } }
        : sphinxFillSettings) : undefined,
    [centerCurveShape, centerCurveGeneration, sphinxFillSettings, sphinxNoOverlap],
  );
  const sphinxCurveRegionCount = useMemo(
    () => centerCurveShape === 'sphinx' ? sphinxCurveRegions(centerCurveGeneration).cells.length : 0,
    [centerCurveShape, centerCurveGeneration],
  );
  const centerCurveTilingFamily = useMemo(
    () => centerCurveFamily(centerCurveShape, sphinxNoOverlap, centerCurveBezier),
    [centerCurveShape, sphinxNoOverlap, centerCurveBezier],
  );
  const [silverChairTriangulation, setSilverChairTriangulation] = useState(false);
  const [silverChairOverlapDiagonals, setSilverChairOverlapDiagonals] = useState(false);
  const [silverChairDiagonalsOnly, setSilverChairDiagonalsOnly] = useState(false);
  const [silverChairRecursiveDepthWidth, setSilverChairRecursiveDepthWidth] = useState(false);
  const [silverChairRecursiveLighten, setSilverChairRecursiveLighten] = useState(false);
  const [silverChairFocusPath, setSilverChairFocusPath] = useState<number[]>([]);
  const silverChairFocusBounds = useMemo(() => {
    if (spectreGeometryMode !== 'silver-chair-a' && spectreGeometryMode !== 'silver-chair-b') {
      return undefined;
    }
    return getSilverChairFocusBounds(spectreGeometryMode, silverChairFocusPath);
  }, [silverChairFocusPath, spectreGeometryMode]);
  const [sqrtChiColorMode, setSqrtChiColorMode] = useState<SqrtChiColorMode | 'shared'>('shared');
  const [sqrtChiPaletteName, setSqrtChiPaletteName] = useState<SqrtChiPaletteName | 'Custom'>('Mosaic');
  const [sqrtChiPaletteColors, setSqrtChiPaletteColors] = useState<string[]>([
    ...SQRT_CHI_PALETTE_PRESETS.Mosaic,
  ]);
  const [sqrtChiHierarchyDepth, setSqrtChiHierarchyDepth] = useState(0);
  const [sqrtChiColorInheritance, setSqrtChiColorInheritance] = useState(0.55);
  const sqrtChiColorOverride = useMemo(
    () => sqrtChiColorMode === 'shared'
      ? undefined
      : (tile: Parameters<typeof sqrtChiTileColor>[0]) => sqrtChiTileColor(tile, {
        mode: sqrtChiColorMode,
        colors: sqrtChiPaletteColors,
        anchorDepth: sqrtChiHierarchyDepth,
        inheritance: sqrtChiColorInheritance,
      }),
    [sqrtChiColorInheritance, sqrtChiColorMode, sqrtChiHierarchyDepth, sqrtChiPaletteColors],
  );
  const plasticHierarchyColorOverride = useMemo(
    () => plasticHierarchy.enabled
      ? (tile: { id: string }) => plasticHierarchyColor(tile.id, {
        ...plasticHierarchy,
        step: Math.min(plasticGeneration, plasticHierarchy.step),
      })
      : undefined,
    [plasticGeneration, plasticHierarchy],
  );
  const plasticFaceTreatment = useMemo(
    () => ({
      enabled: plasticFaceStyle.enabled,
      lineWidth: plasticFaceStyle.lineWidth,
      lineColor: plasticFaceStyle.lineColor,
      diagonalForTile: (tile: { id: string }) => plasticRhoDiagonal(tile.id),
      colorForFace: (tile: { id: string }, faceIndex: number, baseColor: string) =>
        plasticRhoFaceColor(
          tile.id,
          faceIndex,
          baseColor,
          plasticHierarchy.colors,
          plasticFaceStyle.variation,
        ),
    }),
    [plasticFaceStyle, plasticHierarchy.colors],
  );
  const [biprismRadius, setBiprismRadius] = useState(2);
  const [biprismLayerCount, setBiprismLayerCount] = useState(3);
  const [biprismColorMode, setBiprismColorMode] = useState<'surface' | 'tile'>('tile');
  const [visibleBiprismCount, setVisibleBiprismCount] = useState(343);
  const [visibleRhombicCellCount, setVisibleRhombicCellCount] = useState(13);
  const [rhombicClusterLayers, setRhombicClusterLayers] = useState(4);
  const [showRhombicLattice, setShowRhombicLattice] = useState(true);
  const [showRhombicVoronoiGrid, setShowRhombicVoronoiGrid] = useState(true);
  const [rhombicVoronoiColor, setRhombicVoronoiColor] = useState('#f59e0b');
  const [rhombicVoronoiOpacity, setRhombicVoronoiOpacity] = useState(0.78);
  const [rhombicVoronoiNodeSize, setRhombicVoronoiNodeSize] = useState(0.55);
  const [rhombicVoronoiStrutWidth, setRhombicVoronoiStrutWidth] = useState(0.62);
  const [rhombicFaceOpacity, setRhombicFaceOpacity] = useState(1);
  const [rhombicStrutsOnly, setRhombicStrutsOnly] = useState(false);
  const [assemblyPlaying, setAssemblyPlaying] = useState(false);
  const [assemblyIntervalMs, setAssemblyIntervalMs] = useState(80);
  const [spectreRotationDeg, setSpectreRotationDeg] = useState(0);
  const [spectrePatchLevel, setSpectrePatchLevel] = useState(3);
  const [spectreZoom, setSpectreZoom] = useState(SPECTRE_PATCH_DEFAULT_ZOOM);
  const [spectreCameraTravel, setSpectreCameraTravel] = useState(0);
  const [spectreCameraPosition, setSpectreCameraPosition] = useState<[number, number, number]>([0, 0, 18]);
  const [spectreCameraMode, setSpectreCameraMode] = useState<'orbit' | 'fly'>('orbit');
  const [spectreInteractionMode, setSpectreInteractionMode] = useState<SpectreInteractionMode>('camera');
  const [spectreClusterOrientation, setSpectreClusterOrientation] = useState<Quat>(() => ({ ...IDENTITY_QUAT }));
  const [spectreClusterPosition, setSpectreClusterPosition] = useState<[number, number, number]>([0, 0, 0]);
  const [spectreCenterViewToken, setSpectreCenterViewToken] = useState(0);
  const [spectreTelephotoOptical, setSpectreTelephotoOptical] = useState(0);
  const [spectrePanX, setSpectrePanX] = useState(0);
  const [spectrePanY, setSpectrePanY] = useState(0);
  const [spectreCameraOrientation, setSpectreCameraOrientation] = useState<Quat>(() => ({ ...IDENTITY_QUAT }));
  const [spectreProjection, setSpectreProjection] = useState(2);
  const [spectreLineWidth, setSpectreLineWidth] = useState(0.1);
   const [spectreKnockoutOutline, setSpectreKnockoutOutline] = useState(0);
   const [spectreKnockoutOutlineColor, setSpectreKnockoutOutlineColor] = useState('#ffffff');
  const [spectreShowVertices, setSpectreShowVertices] = useState(false);
  const [vertexRingStyle, setVertexRingStyle] = useState(DEFAULT_VERTEX_RING_STYLE);
  const [spectreShowLabels, setSpectreShowLabels] = useState(false);
  const [spectreShowHudText, setSpectreShowHudText] = useState(false);
  const [spectreShowCrosshair, setSpectreShowCrosshair] = useState(false);
  const [spectreShowAxes, setSpectreShowAxes] = useState(false);
  const [spectreMotionTrailAmount, setSpectreMotionTrailAmount] = useState(0);
  const [spectreFrameFormat, setSpectreFrameFormat] = useState<'square' | 'hdtv'>('square');
  const [spectrePaletteMode, setSpectrePaletteMode] = useState<SpectrePaletteMode>('angle');
  const [spectrePaletteColors, setSpectrePaletteColors] = useState<string[]>([
    ...SPECTRE_PALETTE_DEFAULTS.angle,
  ]);
  const [perlinNoiseSettings, setPerlinNoiseSettings] = useState<PerlinNoiseSettings>(
    () => ({ ...DEFAULT_PERLIN_NOISE_SETTINGS }),
  );
  const [perlinColorway, setPerlinColorway] = useState<PerlinColorway>('organic');
  const [perlinCustomColors, setPerlinCustomColors] = useState<string[]>(
    () => [...PERLIN_COLORWAY_PRESETS.organic],
  );
   const [spectrePaletteOpacity, setSpectrePaletteOpacity] = useState(1);
  const [spectrePaletteVividness, setSpectrePaletteVividness] = useState(1);
  const [spectreBackgroundColor, setSpectreBackgroundColor] = useState('#ffffff');
  const [spectreLineColor, setSpectreLineColor] = useState('#334155');
  const [spectreBlendMode, setSpectreBlendMode] = useState<SpectreBlendMode>('source-over');
  const [spectreLineOpacity, setSpectreLineOpacity] = useState(0.9);
  const [spectreAtmosphere, setSpectreAtmosphere] = useState(0.5);
  const [spectreFocusDepth, setSpectreFocusDepth] = useState(0.5);
  const [spectreFocusWidth, setSpectreFocusWidth] = useState(0.2);
  const [spectreFocusEffect, setSpectreFocusEffect] = useState(0);
  const [spectreExtruded, setSpectreExtruded] = useState(false);
  const [spectreExtrusionDepth, setSpectreExtrusionDepth] = useState(3);
  const [spectreKeyframes, setSpectreKeyframes] = useState<SpectreKeyframe[]>([]);
  const [spectreTimelinePosition, setSpectreTimelinePosition] = useState(0);
  const [spectreTimelineDuration, setSpectreTimelineDuration] = useState(8);
  const [spectreTimelinePlaying, setSpectreTimelinePlaying] = useState(false);
  const [spectreCameraPathSelection, setSpectreCameraPathSelection] = useState<number[]>([]);
  const [spectreCameraPathMenuOpen, setSpectreCameraPathMenuOpen] = useState(false);
  const [spectreCameraPathPosition, setSpectreCameraPathPosition] = useState(0);
  const [spectreCameraPathDuration, setSpectreCameraPathDuration] = useState(8);
  const [spectreCameraPathPlaying, setSpectreCameraPathPlaying] = useState(false);
  const [spectreCameraPathLoop, setSpectreCameraPathLoop] = useState(true);
  const [spectreRecordStatus, setSpectreRecordStatus] = useState<'idle' | 'recording' | 'done' | 'error'>('idle');
  const [spectreVideoReady, setSpectreVideoReady] = useState<File | null>(null);
  const [spectreExportStatus, setSpectreExportStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const spectreHighDetail = spectrePatchLevel >= 5;
  const spectreCameraPathFrames = useMemo(
    () => spectreCameraPathSelection
      .filter(index => index >= 0 && index < spectreKeyframes.length)
      .sort((a, b) => a - b)
      .map(index => spectreKeyframes[index]),
    [spectreCameraPathSelection, spectreKeyframes],
  );
  const biprismPreviewStack = useMemo(() => createSCDWaffleStack({
    radius: spectreGeometryMode === 'registered' ? 3 : spectreGeometryMode === 'biprism' ? 0 : biprismRadius,
    layerCount: spectreGeometryMode === 'registered' ? 7 : spectreGeometryMode === 'stack' ? biprismLayerCount : 1,
  }), [biprismLayerCount, biprismRadius, spectreGeometryMode]);
  const biprismAssemblyTotal = biprismPreviewStack.instances.length;
  const rhombicPreviewScene = useMemo(
    () => createSpaceFillingScene('rhombic-dodecahedron', { layers: rhombicClusterLayers }),
    [rhombicClusterLayers],
  );
  const rhombicAssemblyTotal = rhombicPreviewScene.cells.length;
  const biprismStackValidation = useMemo(
    () => validateSCDWaffleStack(biprismPreviewStack),
    [biprismPreviewStack],
  );

  useEffect(() => {
    if (spectreHighDetail && spectreExtruded) setSpectreExtruded(false);
  }, [spectreHighDetail, spectreExtruded]);

  useEffect(() => {
    setAssemblyPlaying(false);
    if (spectreGeometryMode === 'rhombic') {
      setVisibleRhombicCellCount(Math.min(13, rhombicAssemblyTotal));
    } else {
      setVisibleBiprismCount(biprismAssemblyTotal);
    }
  }, [biprismAssemblyTotal, rhombicAssemblyTotal, spectreGeometryMode]);

  useEffect(() => {
    if (!assemblyPlaying) return;
    const visibleCount = spectreGeometryMode === 'rhombic'
      ? visibleRhombicCellCount
      : visibleBiprismCount;
    const assemblyTotal = spectreGeometryMode === 'rhombic'
      ? rhombicAssemblyTotal
      : biprismAssemblyTotal;
    if (visibleCount >= assemblyTotal) {
      setAssemblyPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (spectreGeometryMode === 'rhombic') {
        setVisibleRhombicCellCount(value => Math.min(rhombicAssemblyTotal, value + 1));
      } else {
        setVisibleBiprismCount(value => Math.min(biprismAssemblyTotal, value + 1));
      }
    }, assemblyIntervalMs);
    return () => window.clearTimeout(timer);
  }, [
    assemblyIntervalMs,
    assemblyPlaying,
    biprismAssemblyTotal,
    rhombicAssemblyTotal,
    spectreGeometryMode,
    visibleBiprismCount,
    visibleRhombicCellCount,
  ]);

  // BLOCK F — new refs and state
  const [tempSlider,  setTempSlider]  = useState(0);
  const tempSliderRef    = useRef(0);
  const camQuatRef       = useRef<Quat>({ x: 0, y: 0, z: 0, w: 1 });
  const spectreCameraQuatRef = useRef<Quat>({ ...IDENTITY_QUAT });
  const spectreClusterQuatRef = useRef<Quat>({ ...IDENTITY_QUAT });
  const spectreClusterPositionRef = useRef<[number, number, number]>([0, 0, 0]);
  const spectreCameraFrameRef = useRef<number | null>(null);
  const spectreCameraPendingRef = useRef<Quat | null>(null);
  const spectreOrbitAnglesRef = useRef(quatToEulerDegrees(IDENTITY_QUAT));
  const spectreRecordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spectreCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const danzerSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectreExportBlobRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const markActiveRef    = useRef<() => void>(() => {});
  const isDraftModeRef   = useRef(false);
  const shaderModeRef    = useRef(0); // mirror of shaderMode for render loop
  const spectreModeRef   = useRef(true); // lets the one-time WebGL loop sleep while Spectre is open
  const mainProgRef      = useRef<WebGLProgram | null>(null);
  const crystalProgRef   = useRef<WebGLProgram | null>(null);
  const crystalBinderRef = useRef<((opts: BindOpts) => void) | null>(null);
  const dodecProgRef     = useRef<WebGLProgram | null>(null);
  const dodecBinderRef   = useRef<((opts: BindOpts) => void) | null>(null);
  const posBufferRef     = useRef<WebGLBuffer | null>(null);
  const spinTexRef       = useRef<WebGLTexture | null>(null);
  const bindAllUniformsRef = useRef<((opts: BindOpts) => void) | null>(null);
  const panIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPan = () => { if (panIntervalRef.current !== null) { clearInterval(panIntervalRef.current); panIntervalRef.current = null; } };
  const startPan = (setter: React.Dispatch<React.SetStateAction<number>>, delta: number, step: number) => {
    stopPan();
    setter(v => v + delta * step);
    markActiveRef.current?.();
    panIntervalRef.current = setInterval(() => { setter(v => v + delta * step); markActiveRef.current?.(); }, 80);
  };

  const setSpectreCamera = (orientation: Quat) => {
    const next = quatNormalize(orientation);
    if (spectreCameraFrameRef.current !== null) {
      cancelAnimationFrame(spectreCameraFrameRef.current);
      spectreCameraFrameRef.current = null;
    }
    spectreCameraPendingRef.current = null;
    spectreCameraQuatRef.current = next;
    spectreOrbitAnglesRef.current = quatToEulerDegrees(next);
    setSpectreCameraOrientation(next);
    if (!spectreModeRef.current) markActiveRef.current?.();
  };

  const setSpectreCluster = (orientation: Quat) => {
    const next = quatNormalize(orientation);
    spectreClusterQuatRef.current = next;
    setSpectreClusterOrientation(next);
    markActiveRef.current?.();
  };

  const setSpectreClusterPositionValue = (position: [number, number, number]) => {
    const next: [number, number, number] = [position[0], position[1], position[2]];
    spectreClusterPositionRef.current = next;
    setSpectreClusterPosition(next);
    markActiveRef.current?.();
  };

  const cameraPositionForOrientation = (
    orientation: Quat,
    distance = 18,
    target: [number, number, number] = spectreClusterPositionRef.current,
  ): [number, number, number] => {
    const inverse = {
      x: -orientation.x,
      y: -orientation.y,
      z: -orientation.z,
      w: orientation.w,
    };
    const position = quatRotateVector(inverse, [0, 0, distance]);
    return [
      target[0] + position[0],
      target[1] + position[1],
      target[2] + position[2],
    ];
  };

  const setSpectreIsometricCamera = () => {
    const orientation = quatFromEulerDegrees(45, 35.264, 0);
    setSpectreCamera(orientation);
    setSpectreCameraPosition(cameraPositionForOrientation(orientation));
    setSpectreCameraMode('orbit');
    setSpectreCameraTravel(0);
  };

  const applySpectreClusterDrag = (dx: number, dy: number) => {
    const current = spectreClusterQuatRef.current;
    const delta = getDragQuaternion(dx, dy, 0.005, cameraWorldBasis(spectreCameraQuatRef.current).right);
    setSpectreCluster(quatMul(delta, current));
  };

  const cameraWorldBasis = (orientation: Quat) => {
    const inverse = {
      x: -orientation.x,
      y: -orientation.y,
      z: -orientation.z,
      w: orientation.w,
    };
    return {
      right: quatRotateVector(inverse, [1, 0, 0]),
      up: quatRotateVector(inverse, [0, 1, 0]),
      forward: quatRotateVector(inverse, [0, 0, -1]),
    };
  };

  const createSpectreKeyframe = (name: string): SpectreKeyframe => ({
    name,
    geometryMode: spectreGeometryMode,
    biprismRadius,
    biprismLayerCount,
    visibleBiprismCount,
    visibleRhombicCellCount,
    rhombicClusterLayers,
    showRhombicLattice,
    showRhombicVoronoiGrid,
    rhombicVoronoiColor,
    rhombicVoronoiOpacity,
    rhombicVoronoiNodeSize,
    rhombicVoronoiStrutWidth,
    rhombicFaceOpacity,
    rhombicStrutsOnly,
    biprismColorMode,
    rotationDeg: spectreRotationDeg,
    clusterOrientation: { ...spectreClusterOrientation },
    clusterPosition: [...spectreClusterPosition],
    patchLevel: spectrePatchLevel,
    zoom: spectreZoom,
    cameraTravel: spectreCameraTravel,
    cameraPosition: [...spectreCameraPosition],
    cameraMode: spectreCameraMode,
    interactionMode: spectreInteractionMode,
    telephotoOptical: spectreTelephotoOptical,
    panX: spectrePanX,
    panY: spectrePanY,
    cameraOrientation: { ...spectreCameraOrientation },
    projection: spectreProjection,
    lineWidth: spectreLineWidth,
    knockoutOutline: spectreKnockoutOutline,
    knockoutOutlineColor: spectreKnockoutOutlineColor,
    showVertices: spectreShowVertices,
    showLabels: spectreShowLabels,
    lineColor: spectreLineColor,
    backgroundColor: spectreBackgroundColor,
    paletteMode: spectrePaletteMode,
    paletteColors: [...spectrePaletteColors],
    perlinColorway,
    paletteOpacity: spectrePaletteOpacity,
    paletteVividness: spectrePaletteVividness,
    blendMode: spectreBlendMode,
    lineOpacity: spectreLineOpacity,
    atmosphere: spectreAtmosphere,
    focusDepth: spectreFocusDepth,
    focusWidth: spectreFocusWidth,
    focusEffect: spectreFocusEffect,
    extruded: spectreExtruded,
    extrusionDepth: spectreExtrusionDepth,
  });

  const applySpectreKeyframe = (frame: SpectreKeyframe) => {
    setSpectreGeometryMode(frame.geometryMode);
    setBiprismRadius(frame.biprismRadius);
    setBiprismLayerCount(frame.biprismLayerCount);
    setVisibleBiprismCount(frame.visibleBiprismCount);
    setVisibleRhombicCellCount(frame.visibleRhombicCellCount);
    setRhombicClusterLayers(frame.rhombicClusterLayers);
    setShowRhombicLattice(frame.showRhombicLattice);
    setShowRhombicVoronoiGrid(frame.showRhombicVoronoiGrid);
    setRhombicVoronoiColor(frame.rhombicVoronoiColor);
    setRhombicVoronoiOpacity(frame.rhombicVoronoiOpacity);
    setRhombicVoronoiNodeSize(frame.rhombicVoronoiNodeSize);
    setRhombicVoronoiStrutWidth(frame.rhombicVoronoiStrutWidth);
    setRhombicFaceOpacity(frame.rhombicFaceOpacity);
    setRhombicStrutsOnly(frame.rhombicStrutsOnly);
    setBiprismColorMode(frame.biprismColorMode);
    setSpectreRotationDeg(frame.rotationDeg);
    setSpectreCluster(frame.clusterOrientation);
    setSpectreClusterPositionValue(frame.clusterPosition);
    setSpectrePatchLevel(frame.patchLevel);
    setSpectreZoom(frame.zoom);
    setSpectreCameraTravel(frame.cameraTravel);
    setSpectreCameraPosition([...frame.cameraPosition]);
    setSpectreCameraMode(frame.cameraMode);
    setSpectreInteractionMode(frame.interactionMode);
    setSpectreTelephotoOptical(frame.telephotoOptical);
    setSpectrePanX(frame.panX);
    setSpectrePanY(frame.panY);
    setSpectreCamera(frame.cameraOrientation);
    setSpectreProjection(frame.projection);
    setSpectreLineWidth(frame.lineWidth);
    setSpectreKnockoutOutline(frame.knockoutOutline);
    setSpectreKnockoutOutlineColor(frame.knockoutOutlineColor ?? '#ffffff');
    setSpectreShowVertices(frame.showVertices);
    setSpectreShowLabels(frame.showLabels);
    setSpectreLineColor(frame.lineColor);
    setSpectreBackgroundColor(frame.backgroundColor);
    setSpectrePaletteMode(frame.paletteMode);
    setSpectrePaletteColors([...frame.paletteColors]);
    const restoredPerlinColorway = frame.perlinColorway ?? 'organic';
    setPerlinColorway(restoredPerlinColorway);
    if (frame.paletteMode === 'perlinNoise' && restoredPerlinColorway === 'custom') {
      setPerlinCustomColors([...frame.paletteColors]);
    }
    setSpectrePaletteOpacity(frame.paletteOpacity);
    setSpectrePaletteVividness(frame.paletteVividness);
    setSpectreBlendMode(frame.blendMode);
    setSpectreLineOpacity(frame.lineOpacity);
    setSpectreAtmosphere(frame.atmosphere);
    setSpectreFocusDepth(frame.focusDepth);
    setSpectreFocusWidth(frame.focusWidth);
    setSpectreFocusEffect(frame.focusEffect);
    setSpectreExtruded(frame.extruded);
    setSpectreExtrusionDepth(frame.extrusionDepth);
  };

  const applySpectreTimelinePosition = (position: number, frames = spectreKeyframes) => {
    if (frames.length === 0) return;
    if (frames.length === 1) {
      applySpectreKeyframe(frames[0]);
      return;
    }
    const scaled = Math.max(0, Math.min(1, position)) * (frames.length - 1);
    const index = Math.min(frames.length - 2, Math.floor(scaled));
    applySpectreKeyframe(interpolateSpectreKeyframes(
      frames[index],
      frames[index + 1],
      scaled - index,
    ));
  };

  const applySpectreCameraPathState = (state: Pick<SpectreKeyframe, 'zoom' | 'cameraTravel' | 'cameraPosition' | 'telephotoOptical' | 'panX' | 'panY' | 'cameraOrientation' | 'projection' | 'clusterOrientation' | 'clusterPosition'>) => {
    setSpectreZoom(state.zoom);
    setSpectreCameraTravel(state.cameraTravel);
    setSpectreCameraPosition([...state.cameraPosition]);
    setSpectreTelephotoOptical(state.telephotoOptical);
    setSpectrePanX(state.panX);
    setSpectrePanY(state.panY);
    setSpectreCamera(state.cameraOrientation);
    setSpectreProjection(state.projection);
    setSpectreCluster(state.clusterOrientation);
    setSpectreClusterPositionValue([...state.clusterPosition]);
  };

  const applySpectreCameraPathPosition = (position: number, frames = spectreCameraPathFrames) => {
    if (frames.length === 0) return;
    if (frames.length === 1) {
      applySpectreCameraPathState(frames[0]);
      return;
    }
    if (spectreCameraPathLoop) {
      const normalized = position >= 1 ? 0 : Math.max(0, Math.min(1, position));
      const scaled = normalized * frames.length;
      const index = Math.min(frames.length - 1, Math.floor(scaled));
      applySpectreCameraPathState(interpolateSpectreCameraPath(
        frames[index],
        frames[(index + 1) % frames.length],
        scaled - index,
      ));
      return;
    }
    const scaled = Math.max(0, Math.min(1, position)) * (frames.length - 1);
    const index = Math.min(frames.length - 2, Math.floor(scaled));
    applySpectreCameraPathState(interpolateSpectreCameraPath(
      frames[index],
      frames[index + 1],
      scaled - index,
    ));
  };

  const viewSpectreCameraPathPoint = (frame: SpectreKeyframe) => {
    setSpectreCameraPathPlaying(false);
    setSpectreCameraMode(frame.cameraMode);
    setSpectreInteractionMode('camera');
    applySpectreCameraPathState(frame);
  };

  const captureSpectreKeyframe = () => {
    const frame = cloneSpectreKeyframe(createSpectreKeyframe(`Point ${spectreKeyframes.length + 1}`));
    const capturedIndex = spectreKeyframes.length;
    setSpectreKeyframes(previous => [...previous, frame]);
    setSpectreCameraPathSelection(previous => [...previous, capturedIndex]);
    setSpectreTimelinePosition(spectreKeyframes.length === 0 ? 0 : 1);
    markActiveRef.current?.();
  };

  const removeLastSpectreKeyframe = () => {
    setSpectreKeyframes(previous => previous.slice(0, -1));
    setSpectreCameraPathSelection(previous => previous.filter(index => index < Math.max(0, spectreKeyframes.length - 1)));
    setSpectreTimelinePosition(0);
    setSpectreTimelinePlaying(false);
    setSpectreCameraPathPosition(0);
    setSpectreCameraPathPlaying(false);
  };

  const clearSpectreTimeline = () => {
    setSpectreKeyframes([]);
    setSpectreCameraPathSelection([]);
    setSpectreTimelinePosition(0);
    setSpectreTimelinePlaying(false);
    setSpectreCameraPathPosition(0);
    setSpectreCameraPathPlaying(false);
  };

  const toggleSpectreCameraPathPoint = (index: number) => {
    setSpectreCameraPathSelection(previous => previous.includes(index)
      ? previous.filter(value => value !== index)
      : [...previous, index]);
  };

  const selectAllSpectreCameraPathPoints = () => {
    setSpectreCameraPathSelection(spectreKeyframes.map((_, index) => index));
  };

  const clearSpectreCameraPathSelection = () => {
    setSpectreCameraPathSelection([]);
    setSpectreCameraPathPlaying(false);
  };

  const startSpectreCameraPath = () => {
    if (spectreCameraPathFrames.length < 2) return;
    setSpectreCameraMode('fly');
    setSpectreInteractionMode('camera');
    const startPosition = spectreCameraPathPosition >= 0.999 ? 0 : spectreCameraPathPosition;
    setSpectreCameraPathPosition(startPosition);
    setSpectreCameraPathPlaying(true);
  };

  useEffect(() => {
    if (!spectreTimelinePlaying || spectreKeyframes.length < 2) return;
    const startPosition = spectreTimelinePosition >= 0.999 ? 0 : spectreTimelinePosition;
    const startedAt = performance.now();
    let frameId = 0;
    const tick = (now: number) => {
      const progress = Math.min(
        1,
        startPosition + (now - startedAt) / Math.max(0.1, spectreTimelineDuration * 1000),
      );
      setSpectreTimelinePosition(progress);
      applySpectreTimelinePosition(progress);
      if (progress >= 1) {
        setSpectreTimelinePlaying(false);
        return;
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [spectreTimelinePlaying, spectreKeyframes, spectreTimelineDuration]);

  useEffect(() => {
    if (!spectreCameraPathPlaying || spectreCameraPathFrames.length < 2) return;
    const startPosition = spectreCameraPathPosition >= 0.999 ? 0 : spectreCameraPathPosition;
    const startedAt = performance.now();
    let frameId = 0;
    const tick = (now: number) => {
      const progress = startPosition
        + (now - startedAt) / Math.max(0.1, spectreCameraPathDuration * 1000);
      if (spectreCameraPathLoop && progress >= 1) {
        const loopPosition = progress % 1;
        setSpectreCameraPathPosition(loopPosition);
        applySpectreCameraPathPosition(loopPosition);
        frameId = requestAnimationFrame(tick);
        return;
      }
      const boundedProgress = Math.min(1, progress);
      setSpectreCameraPathPosition(boundedProgress);
      applySpectreCameraPathPosition(boundedProgress);
      if (boundedProgress >= 1) {
        setSpectreCameraPathPlaying(false);
        return;
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [spectreCameraPathPlaying, spectreCameraPathFrames, spectreCameraPathDuration, spectreCameraPathLoop]);

  const recordSpectreAnimation = (kind: 'scene' | 'camera') => {
    const canvas = spectreCanvasRef.current;
    const frames = kind === 'camera' ? spectreCameraPathFrames : spectreKeyframes;
    const duration = kind === 'camera' ? spectreCameraPathDuration : spectreTimelineDuration;
    if (
      spectreRecordStatus === 'recording'
      || frames.length < 2
      || !canvas
      || typeof canvas.captureStream !== 'function'
      || typeof MediaRecorder === 'undefined'
    ) {
      setSpectreRecordStatus('error');
      setTimeout(() => setSpectreRecordStatus('idle'), 3000);
      return;
    }

    const mimeType = [
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm',
    ].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setSpectreRecordStatus('error');
      setTimeout(() => setSpectreRecordStatus('idle'), 3000);
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach(track => track.stop());
        setSpectreRecordStatus('error');
        setTimeout(() => setSpectreRecordStatus('idle'), 3000);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunks, { type: mimeType });
        const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const filename = `AWL-Spectre-${kind === 'camera' ? 'Camera-Path' : 'Scene-Morph'}-${Date.now()}.${extension}`;
        try {
          if (blob.size === 0) throw new Error('Recording produced an empty video');
          setSpectreVideoReady(new File([blob], filename, { type: mimeType }));
          setSpectreRecordStatus('done');
        } catch {
          setSpectreRecordStatus('error');
        }
        setTimeout(() => setSpectreRecordStatus('idle'), 3500);
      };

      setSpectreRecordStatus('recording');
      if (kind === 'camera') {
        setSpectreCameraMode('fly');
        setSpectreInteractionMode('camera');
        setSpectreCameraPathPosition(0);
        applySpectreCameraPathPosition(0, frames);
      } else {
        setSpectreTimelinePosition(0);
        applySpectreTimelinePosition(0, frames);
      }
      recorder.start(100);
      if (kind === 'camera') {
        setSpectreCameraPathPlaying(true);
      } else {
        setSpectreTimelinePlaying(true);
      }
      if (spectreRecordTimerRef.current !== null) {
        clearTimeout(spectreRecordTimerRef.current);
      }
      spectreRecordTimerRef.current = setTimeout(() => {
        if (kind === 'camera') {
          setSpectreCameraPathPlaying(false);
          const endPosition = spectreCameraPathLoop ? 0 : 1;
          setSpectreCameraPathPosition(endPosition);
          applySpectreCameraPathPosition(endPosition, frames);
        } else {
          setSpectreTimelinePlaying(false);
          setSpectreTimelinePosition(1);
          applySpectreTimelinePosition(1, frames);
        }
        if (recorder.state !== 'inactive') recorder.stop();
      }, duration * 1000 + 250);
    } catch {
      setSpectreRecordStatus('error');
      setTimeout(() => setSpectreRecordStatus('idle'), 3000);
    }
  };

  const recordSpectreTimeline = () => recordSpectreAnimation('scene');
  const recordSpectreCameraPath = () => recordSpectreAnimation('camera');

  const saveSpectreVideo = async () => {
    if (!spectreVideoReady) return;
    const file = spectreVideoReady;
    const title = file.name.includes('Camera-Path') ? 'AWL Spectre Camera Path' : 'AWL Spectre Scene Morph';
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        setSpectreVideoReady(null);
        setSpectreRecordStatus('done');
        return;
      } catch {
        // A cancelled share should still leave the video available for download.
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setSpectreVideoReady(null);
    setSpectreRecordStatus('done');
  };

  const exportSpectreJpeg = () => {
    const canvas = spectreCanvasRef.current;
    const exportBlob = spectreExportBlobRef.current;
    if (!canvas || !exportBlob || canvas.width === 0 || canvas.height === 0) {
      setSpectreExportStatus('error');
      setTimeout(() => setSpectreExportStatus('idle'), 3000);
      return;
    }
    setSpectreExportStatus('running');
    exportBlob().then(async blob => {
      if (!blob) {
        setSpectreExportStatus('error');
        setTimeout(() => setSpectreExportStatus('idle'), 3000);
        return;
      }
      try {
        const exactFrame = await normalizeJpegBlob(blob, spectreFrameFormat);
        const filename = `${diskPackingMode ? 'AWL-Disc-Packing' : 'AWL-Spectre'}-${exactFrame.width}x${exactFrame.height}-${Date.now()}.jpg`;
        const file = new File([exactFrame.blob], filename, { type: 'image/jpeg' });
         const canShareFiles = typeof navigator.share === 'function'
           && typeof navigator.canShare === 'function'
           && navigator.canShare({ files: [file] });
         if (canShareFiles) {
           try {
             await navigator.share({ files: [file], title: diskPackingMode ? 'AWL Disc Packing' : 'AWL Spectre New' });
           } catch (shareError) {
             if (shareError instanceof DOMException && shareError.name === 'AbortError') {
               setSpectreExportStatus('idle');
               return;
             }
             throw shareError;
           }
         } else {
          const url = URL.createObjectURL(exactFrame.blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = filename;
           document.body.appendChild(link);
          link.click();
           link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        }
        setSpectreExportStatus('done');
      } catch {
        setSpectreExportStatus('error');
      }
      setTimeout(() => setSpectreExportStatus('idle'), 3000);
    }).catch(() => {
      setSpectreExportStatus('error');
      setTimeout(() => setSpectreExportStatus('idle'), 3000);
    });
  };

  const publishSpectreCamera = (orientation: Quat) => {
    spectreCameraPendingRef.current = orientation;
    if (spectreCameraFrameRef.current !== null) return;
    spectreCameraFrameRef.current = requestAnimationFrame(() => {
      spectreCameraFrameRef.current = null;
      const next = spectreCameraPendingRef.current;
      spectreCameraPendingRef.current = null;
      if (!next) return;
      setSpectreCameraOrientation(next);
      if (!spectreModeRef.current) markActiveRef.current?.();
    });
  };

  const applySpectreCameraDelta = (delta: Quat) => {
    const next = quatNormalize(quatMul(spectreCameraQuatRef.current, delta));
    spectreCameraQuatRef.current = next;
    spectreOrbitAnglesRef.current = quatToEulerDegrees(next);
    if (spectreCameraMode === 'orbit') {
      const distance = Math.max(3.5, Math.hypot(
        spectreCameraPosition[0] - spectreClusterPositionRef.current[0],
        spectreCameraPosition[1] - spectreClusterPositionRef.current[1],
        spectreCameraPosition[2] - spectreClusterPositionRef.current[2],
      ));
      setSpectreCameraPosition(cameraPositionForOrientation(next, distance));
    }
    publishSpectreCamera(next);
  };

  const applySpectreDetailBaseline = () => {
    setSpectreLineWidth(0.1);
    setSpectreLineOpacity(0.9);
    setSpectreAtmosphere(0.2);
    setSpectreFocusDepth(0.5);
    setSpectreFocusWidth(0.5);
    setSpectreFocusEffect(0);
    setSpectreKnockoutOutline(0.5);
    setSpectreKnockoutOutlineColor('#ffffff');
    markActiveRef.current?.();
  };

  const applySpectreCameraDrag = (dx: number, dy: number) => {
    const current = spectreCameraQuatRef.current;
    const delta = getDragQuaternion(dx, dy, 0.005, cameraWorldBasis(current).right);
    applySpectreCameraDelta(delta);
  };

  const moveSpectreCamera = (amount: number, axis: 'forward' | 'right' | 'up') => {
    const orientation = spectreCameraQuatRef.current;
    if (spectreCameraMode === 'orbit' && axis !== 'forward') {
      if (axis === 'right') {
        setSpectrePanX(value => value + amount * 2.4);
      } else {
        setSpectrePanY(value => value - amount * 2.4);
      }
      markActiveRef.current?.();
      return;
    }
    const basis = cameraWorldBasis(orientation);
    const direction = axis === 'forward' ? basis.forward : axis === 'right' ? basis.right : basis.up;
    setSpectreCameraPosition(position => [
      position[0] + direction[0] * amount,
      position[1] + direction[1] * amount,
      position[2] + direction[2] * amount,
    ]);
    if (axis === 'forward') {
      setSpectreCameraTravel(value => value + amount);
    }
    markActiveRef.current?.();
  };

  const moveSpectreCluster = (amount: number, axis: 'forward' | 'right' | 'up') => {
    const basis = cameraWorldBasis(spectreCameraQuatRef.current);
    const direction = axis === 'forward' ? basis.forward : axis === 'right' ? basis.right : basis.up;
    setSpectreClusterPositionValue([
      spectreClusterPositionRef.current[0] + direction[0] * amount,
      spectreClusterPositionRef.current[1] + direction[1] * amount,
      spectreClusterPositionRef.current[2] + direction[2] * amount,
    ]);
  };

  const moveSpectreTarget = (amount: number, axis: 'forward' | 'right' | 'up') => {
    if (spectreInteractionMode === 'cluster') {
      moveSpectreCluster(amount, axis);
    } else {
      moveSpectreCamera(amount, axis);
    }
  };

  const setSpectreCameraTravelTarget = (nextTravel: number) => {
    moveSpectreCamera(nextTravel - spectreCameraTravel, 'forward');
  };

  const turnSpectreCameraAround = () => {
    setSpectreCameraMode('fly');
    setSpectreInteractionMode('camera');
    const current = spectreOrbitAnglesRef.current;
    setSpectreCamera(quatFromEulerDegrees(current.yaw + 180, current.pitch, current.roll));
  };

  const enterClusterInteractionMode = () => {
    setSpectreInteractionMode('cluster');
    markActiveRef.current?.();
  };

  const enterCameraInteractionMode = () => {
    setSpectreInteractionMode('camera');
    markActiveRef.current?.();
  };

  const enterOrbitCameraMode = () => {
    const distance = Math.max(3.5, Math.hypot(
      spectreCameraPosition[0] - spectreClusterPositionRef.current[0],
      spectreCameraPosition[1] - spectreClusterPositionRef.current[1],
      spectreCameraPosition[2] - spectreClusterPositionRef.current[2],
    ));
    setSpectreCameraMode('orbit');
    setSpectreInteractionMode('camera');
    setSpectreCameraPosition(cameraPositionForOrientation(spectreCameraQuatRef.current, distance));
    setSpectreCameraTravel(0);
    markActiveRef.current?.();
  };

  useEffect(() => () => {
    if (spectreCameraFrameRef.current !== null) {
      cancelAnimationFrame(spectreCameraFrameRef.current);
    }
  }, []);

  const applySpectreCameraTwist = (angle: number) => {
    const current = spectreOrbitAnglesRef.current;
    setSpectreCamera(quatFromEulerDegrees(current.yaw, current.pitch, current.roll + angle * 180 / Math.PI));
  };

  const setSpectreCameraRoll = (roll: number) => {
    const angles = spectreOrbitAnglesRef.current;
    setSpectreCamera(quatFromEulerDegrees(angles.yaw, angles.pitch, roll));
  };

  const applySpectreCameraAction = (action: CameraKeyboardAction) => {
    switch (action) {
      case 'orbit-left':
        (spectreInteractionMode === 'cluster' ? applySpectreClusterDrag : applySpectreCameraDrag)(4 / 0.005, 0);
        break;
      case 'orbit-right':
        (spectreInteractionMode === 'cluster' ? applySpectreClusterDrag : applySpectreCameraDrag)(-4 / 0.005, 0);
        break;
      case 'orbit-up':
        (spectreInteractionMode === 'cluster' ? applySpectreClusterDrag : applySpectreCameraDrag)(0, -4 / 0.005);
        break;
      case 'orbit-down':
        (spectreInteractionMode === 'cluster' ? applySpectreClusterDrag : applySpectreCameraDrag)(0, 4 / 0.005);
        break;
      case 'pan-up':
        moveSpectreTarget(0.75, 'up');
        break;
      case 'pan-left':
        moveSpectreTarget(-0.75, 'right');
        break;
      case 'pan-down':
        moveSpectreTarget(-0.75, 'up');
        break;
      case 'pan-right':
        moveSpectreTarget(0.75, 'right');
        break;
      case 'roll-left':
        applySpectreCameraTwist(-4 * Math.PI / 180);
        break;
      case 'roll-right':
        applySpectreCameraTwist(4 * Math.PI / 180);
        break;
      case 'zoom-in':
        setSpectreZoom(value => Math.min(SPECTRE_PATCH_MAX_ZOOM, value * 1.08));
        break;
      case 'zoom-out':
        setSpectreZoom(value => Math.max(diskPackingMode ? 0.001 : SPECTRE_PATCH_MIN_ZOOM, value / 1.08));
        break;
      case 'isometric':
        setSpectreIsometricCamera();
        setSpectreProjection(0);
        break;
      case 'fit':
        setSpectreZoom(diskPackingMode ? 1 : SPECTRE_PATCH_MIN_ZOOM);
        setSpectrePanX(0);
        setSpectrePanY(0);
        break;
      case 'reset':
        setSpectreCamera(IDENTITY_QUAT);
        setSpectreCameraMode('orbit');
        setSpectreInteractionMode('camera');
        setSpectreCluster(IDENTITY_QUAT);
        setSpectreProjection(2);
        setSpectreCameraTravel(0);
        setSpectreCameraPosition([0, 0, 18]);
        setSpectrePanX(0);
        setSpectrePanY(0);
        break;
    }
    markActiveRef.current?.();
  };

  useEffect(() => {
    if (!spectreMode) return;
    const handleSpectreKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'SELECT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      const key = event.key.toLowerCase();
      let action: CameraKeyboardAction | null = null;
      switch (key) {
        case 'arrowleft':
          action = 'orbit-left';
          break;
        case 'arrowright':
          action = 'orbit-right';
          break;
        case 'arrowup':
          action = 'orbit-up';
          break;
        case 'arrowdown':
          action = 'orbit-down';
          break;
        case 'w':
          action = 'pan-up';
          break;
        case 'a':
          action = 'pan-left';
          break;
        case 's':
          action = 'pan-down';
          break;
        case 'd':
          action = 'pan-right';
          break;
        case 't':
          event.preventDefault();
          turnSpectreCameraAround();
          break;
        case 'q':
          action = 'roll-left';
          break;
        case 'e':
          action = 'roll-right';
          break;
        case '+':
        case '=':
          action = 'zoom-in';
          break;
        case '-':
        case '_':
          action = 'zoom-out';
          break;
        case 'i':
          action = 'isometric';
          break;
        case 'f':
          action = 'fit';
          break;
        case 'r':
          action = 'reset';
          break;
        case '1':
          setSpectreProjection(0);
          break;
        case '2':
          setSpectreProjection(1);
          break;
        case '3':
          setSpectreProjection(2);
          break;
        case '4':
          setSpectreProjection(3);
          break;
        case '5':
          setSpectreProjection(4);
          break;
        default:
          break;
      }
      if (action) {
        event.preventDefault();
        applySpectreCameraAction(action);
      }
    };
    window.addEventListener('keydown', handleSpectreKeyDown);
    return () => window.removeEventListener('keydown', handleSpectreKeyDown);
  }, [spectreMode, spectreCameraOrientation]);

  // Keep shaderModeRef in sync so the render loop (closed over) can read it
  shaderModeRef.current = shaderMode;
  spectreModeRef.current = spectreMode;

  const uniformsRef = useRef({
    blend, chaos, fog,
    temperature: getLogarithmicTemperature(tempSlider),
    lineWidthPx, solidity, cornerSolidity, randomSolidity, opacity,
    cellInches, camYaw, camPitch, camZoom, shapeType, tileMode, camMode, latticeMode,
    showMicro, microWireColor, latticeIntensity, microPaletteMode, gridExtent,
    microSubdiv, macroAltColor, macroAltMode, camPanZ, microLineRatio,
    wireColor, skyColor, camPanX, camPanY, coherence, wireOpacity,
    recursion, palette,
  });
  uniformsRef.current = {
    blend, chaos, fog,
    temperature: getLogarithmicTemperature(tempSlider),
    lineWidthPx, solidity, cornerSolidity, randomSolidity, opacity,
    cellInches, camYaw, camPitch, camZoom, shapeType, tileMode, camMode, latticeMode,
    showMicro, microWireColor, latticeIntensity, microPaletteMode, gridExtent,
    microSubdiv, macroAltColor, macroAltMode, camPanZ, microLineRatio,
    wireColor, skyColor, camPanX, camPanY, coherence, wireOpacity,
    recursion, palette,
  };

  // ── Touch / pointer gesture handlers ──────────────────────────────────────
  const onTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const g = gestureRef.current;
    g.active = true;
    g.fingers = e.touches.length;
    if (e.touches.length === 1) {
      g.lastX = e.touches[0].clientX;
      g.lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      g.lastPinchDist = Math.hypot(dx, dy);
      g.lastMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      g.lastMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    }
    markActiveRef.current?.();
    registerInteraction();
  };

  const onTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    markActiveRef.current?.();
    const g = gestureRef.current;
    if (!g.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scale = canvas.clientWidth;
    const u = uniformsRef.current;

    // BLOCK E — Free Orbit (camMode 3) quaternion drag
    if (u.camMode === 3 && e.touches.length === 1 && g.fingers === 1) {
      const dx = e.touches[0].clientX - g.lastX;
      const dy = e.touches[0].clientY - g.lastY;
      g.lastX = e.touches[0].clientX;
      g.lastY = e.touches[0].clientY;
      const mat = quatToMat3ColumnMajor(camQuatRef.current);
      const camRight: [number, number, number] = [mat[0], mat[1], mat[2]];
      const deltaQuat = getDragQuaternion(dx, dy, 0.005, camRight);
      camQuatRef.current = quatNormalize(quatMul(camQuatRef.current, deltaQuat));
      return;
    }

    if (e.touches.length === 1 && g.fingers === 1) {
      // Single finger → orbit (yaw + pitch) in Euler mode
      const dx = e.touches[0].clientX - g.lastX;
      const dy = e.touches[0].clientY - g.lastY;
      setCamYaw(y  => y  + dx * 0.008);
      setCamPitch(p => Math.max(-1.5, Math.min(1.5, p + dy * 0.008)));
      g.lastX = e.touches[0].clientX;
      g.lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const dist = Math.hypot(dx, dy);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

      // Pinch → zoom
      const pinchDelta = (g.lastPinchDist - dist) * 0.01;
      setCamZoom(z => Math.max(0.5, Math.min(20.0, z + pinchDelta)));

      // 2-finger drag → pan
      const panDx = (midX - g.lastMidX) / scale * 4.0;
      const panDy = (midY - g.lastMidY) / scale * 4.0;
      setCamPanX(x => x - panDx);
      setCamPanY(y => y + panDy);

      g.lastPinchDist = dist;
      g.lastMidX = midX;
      g.lastMidY = midY;
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gestureRef.current;
    g.fingers = e.touches.length;
    if (e.touches.length === 0) g.active = false;
    if (e.touches.length === 1) {
      g.lastX = e.touches[0].clientX;
      g.lastY = e.touches[0].clientY;
    }
  };

  const clearPhoto = () => {
    const gl = glRef.current;
    if (!gl) return;
    if (photoTexRef.current) gl.deleteTexture(photoTexRef.current);
    photoTexRef.current = createDummyTex(gl, DEFAULT_TEX_COLOR[0], DEFAULT_TEX_COLOR[1], DEFAULT_TEX_COLOR[2]);
    rawImageRef.current = null;
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        tileDimsRef.current = { w: img.naturalWidth, h: img.naturalHeight };
        rawImageRef.current = img;
        const gl = glRef.current;
        if (gl) {
          if (photoTexRef.current) gl.deleteTexture(photoTexRef.current);
          photoTexRef.current = uploadImageTex(gl, img);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const clearDanzerImage = () => {
    const current = danzerImageSourceRef.current;
    if (current && 'close' in current && typeof current.close === 'function') current.close();
    danzerImageSourceRef.current = null;
    setDanzerImageSource(null);
    setDanzerImageInfo(null);
    setDanzerImageError(null);
  };

  const handleDanzerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|heic|heif|webp)$/i.test(file.name)) {
      setDanzerImageError('Please choose a JPEG, PNG, HEIC, HEIF, or WebP image.');
      return;
    }
    setDanzerImageLoading(true);
    setDanzerImageError(null);
    try {
      let source: PolygonImageSource;
      try {
        source = await createImageBitmap(file);
      } catch {
        const url = URL.createObjectURL(file);
        source = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
          };
          image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Image decode failed'));
          };
          image.src = url;
        });
      }
      const previous = danzerImageSourceRef.current;
      if (previous && 'close' in previous && typeof previous.close === 'function') previous.close();
      danzerImageSourceRef.current = source;
      setDanzerImageSource(source);
      const dimensions = source instanceof HTMLImageElement
        ? { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height }
        : { width: source.width, height: source.height };
      setDanzerImageInfo({ name: file.name, ...dimensions });
    } catch {
      setDanzerImageSource(null);
      setDanzerImageInfo(null);
      setDanzerImageError('Could not decode that image. Try JPEG or PNG if this HEIC file is unsupported.');
    } finally {
      setDanzerImageLoading(false);
    }
  };

  // Auto-snap: when Crystal shape 6 (RD Dodecahedron FCC) is selected,
  // kill warp intensity and force quaternion camera — latticeMode is now
  // meaningful (0=single, 1=cubic, 2+=FCC RD) so do NOT force it to 0.
  useEffect(() => {
    if (shaderMode === 1 && shapeType === 6) {
      setLatticeIntensity(0);
      setChaos(0);
      setTempSlider(0);
      if (camMode !== 3) setCamMode(3);
    }
  }, [shapeType, shaderMode, camMode]);

  const getUniformsSnap = () => ({
    blend, chaos, fog, lineWidthPx, solidity, cornerSolidity, randomSolidity, opacity,
    cellInches, camYaw, camPitch, camZoom, shapeType, tileMode, camMode,
    latticeMode, showMicro, microWireColor, latticeIntensity, microPaletteMode, gridExtent,
    wireColor, skyColor, camPanX, camPanY, camPanZ, coherence,
    microSubdiv, macroAltColor, macroAltMode, microLineRatio, wireOpacity,
    recursion, palette,
  });

  const exportStandard = () => {
    const gl = glRef.current;
    if (!gl) return;
    WebGLEngineManager.exportStandardPhoto(gl, setExportStatus);
  };

  const exportAs4K = () => {
    const gl = glRef.current; const prog = mainProgRef.current; const buf = posBufferRef.current;
    const binder = bindAllUniformsRef.current;
    if (!gl || !prog || !buf || !binder) return;
    const camMat = camMode === 3 ? quatToMat3ColumnMajor(camQuatRef.current) : new Float32Array([1,0,0,0,1,0,0,0,1]);
    const physW = canvasRef.current?.width ?? 1;
    WebGLEngineManager.export4KMaster(gl, prog, buf, binder, getUniformsSnap(), tempSliderRef.current, camMat, physW, setExport4KStatus);
  };

  const exportAs8K = () => {
    const gl = glRef.current; const prog = mainProgRef.current; const buf = posBufferRef.current;
    const binder = bindAllUniformsRef.current;
    if (!gl || !prog || !buf || !binder) return;
    const camMat = camMode === 3 ? quatToMat3ColumnMajor(camQuatRef.current) : new Float32Array([1,0,0,0,1,0,0,0,1]);
    const physW = canvasRef.current?.width ?? 1;
    WebGLEngineManager.export8KMaster(gl, prog, buf, binder, getUniformsSnap(), tempSliderRef.current, camMat, physW, setExport8KStatus);
  };

  // ---------------------------------------------------------------------------
  // BLOCK D — COMPLETE useEffect WITH PING-PONG SUPERSAMPLING
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      console.warn('AWL: WebGL context lost — reloading to recover');
      setTimeout(() => window.location.reload(), 500);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
    if (!gl) {
      console.error('AWL Heisenberg: WebGL2 not available');
      canvas.removeEventListener('webglcontextlost', onContextLost);
      return;
    }
    glRef.current = gl;

    const ext = gl.getExtension('EXT_color_buffer_float');
    const supportsAccum = !!ext;

    // Main program
    const vertShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertShader || !fragShader) { canvas.removeEventListener('webglcontextlost', onContextLost); return; }
    const mainProg = gl.createProgram()!;
    gl.attachShader(mainProg, vertShader);
    gl.attachShader(mainProg, fragShader);
    gl.linkProgram(mainProg);
    if (!gl.getProgramParameter(mainProg, gl.LINK_STATUS)) {
      console.error('AWL Heisenberg — Program Link Error:', gl.getProgramInfoLog(mainProg));
    }

    // Composite program
    const compFragShader = compileShader(gl, gl.FRAGMENT_SHADER, COMPOSITE_FRAGMENT_SHADER);
    const compProg = gl.createProgram()!;
    if (compFragShader) {
      gl.attachShader(compProg, vertShader);
      gl.attachShader(compProg, compFragShader);
      gl.linkProgram(compProg);
      if (!gl.getProgramParameter(compProg, gl.LINK_STATUS)) {
        console.error('AWL Heisenberg — Composite Program Link Error:', gl.getProgramInfoLog(compProg));
      }
    }

    const posBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
    const posAttr = gl.getAttribLocation(mainProg, 'position');

    // Uniform binding handled by buildUniformBinder (locations cached at link time)

    // Composite uniforms
    const compPrevAccum   = gl.getUniformLocation(compProg, 'u_prevAccum');
    const compNewFrame    = gl.getUniformLocation(compProg, 'u_newFrame');
    const compAccumWeight = gl.getUniformLocation(compProg, 'u_accumWeight');
    const compPosAttr     = gl.getAttribLocation(compProg, 'position');

    const defaultPhotoTex = createDummyTex(gl, DEFAULT_TEX_COLOR[0], DEFAULT_TEX_COLOR[1], DEFAULT_TEX_COLOR[2]);
    const spinTex         = createDummyTex(gl, 128, 200, 255);
    photoTexRef.current   = defaultPhotoTex;

    // Wire engine refs and pre-cache all uniform locations
    mainProgRef.current    = mainProg;
    posBufferRef.current   = posBuf;
    spinTexRef.current     = spinTex;
    const bindAllUniforms  = buildUniformBinder(gl, mainProg, spinTex, photoTexRef, defaultPhotoTex);
    bindAllUniformsRef.current = bindAllUniforms;

    // Crystal program — compiled once upfront alongside Classic
    const crystalFragShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_CRYSTAL);
    const crystalProg = gl.createProgram()!;
    if (crystalFragShader) {
      gl.attachShader(crystalProg, vertShader);
      gl.attachShader(crystalProg, crystalFragShader);
      gl.linkProgram(crystalProg);
      if (!gl.getProgramParameter(crystalProg, gl.LINK_STATUS)) {
        console.error('AWL Crystal — Program Link Error:', gl.getProgramInfoLog(crystalProg));
      } else {
        crystalProgRef.current  = crystalProg;
        crystalBinderRef.current = buildCrystalUniformBinder(gl, crystalProg, spinTex, photoTexRef, defaultPhotoTex);
      }
    }

    // Dodec program — compiled once upfront
    const dodecFragShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_DODEC);
    const dodecProg = gl.createProgram()!;
    if (dodecFragShader) {
      gl.attachShader(dodecProg, vertShader);
      gl.attachShader(dodecProg, dodecFragShader);
      gl.linkProgram(dodecProg);
      if (!gl.getProgramParameter(dodecProg, gl.LINK_STATUS)) {
        console.error('AWL Dodec — Program Link Error:', gl.getProgramInfoLog(dodecProg));
      } else {
        dodecProgRef.current  = dodecProg;
        dodecBinderRef.current = buildDodecUniformBinder(gl, dodecProg);
      }
    }

    // FBO accumulation buffers
    type FBOBuf = { fbo: WebGLFramebuffer; tex: WebGLTexture };
    let accumBuffers: {
      fboNew: FBOBuf; fboAccumA: FBOBuf; fboAccumB: FBOBuf;
      read: FBOBuf; write: FBOBuf;
    } | null = null;

    const recreateBuffers = (w: number, h: number) => {
      if (!supportsAccum) return;
      if (accumBuffers) {
        gl.deleteFramebuffer(accumBuffers.fboNew.fbo);    gl.deleteTexture(accumBuffers.fboNew.tex);
        gl.deleteFramebuffer(accumBuffers.fboAccumA.fbo); gl.deleteTexture(accumBuffers.fboAccumA.tex);
        gl.deleteFramebuffer(accumBuffers.fboAccumB.fbo); gl.deleteTexture(accumBuffers.fboAccumB.tex);
      }
      const fboNew    = createRGBA32FBO(gl, w, h);
      const fboAccumA = createRGBA32FBO(gl, w, h);
      const fboAccumB = createRGBA32FBO(gl, w, h);
      accumBuffers = { fboNew, fboAccumA, fboAccumB, read: fboAccumA, write: fboAccumB };
    };

    let accumCount    = 1;
    let isUserActive  = true;
    let pendingResize = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let lastDrawTime  = 0; // throttle active renders to ~10fps during interaction

    const markActive = () => {
      isUserActive = true;
      accumCount = 1;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { isUserActive = false; }, 400);
    };
    markActiveRef.current = markActive;

    const start = performance.now();
    let reqId: number;

    const render = () => {
      // Spectre has its own Canvas 2D renderer. Keep the Heisenberg WebGL
      // context/resources mounted for fast switching, but do no viewport,
      // uniform, FBO, or draw work while Spectre is active.
      if (spectreModeRef.current) {
        reqId = requestAnimationFrame(render);
        return;
      }
      const isWireframeMode = shaderModeRef.current === 2 || (shaderModeRef.current === 1 && uniformsRef.current.shapeType === 6);
      const useDraft = isWireframeMode ? false : (isDraftModeRef.current || isUserActive);
      const resized = WebGLEngineManager.updateLiveViewport(gl, canvas, useDraft);
      if (resized) {
        recreateBuffers(canvas.width, canvas.height);
        accumCount    = 1;
        pendingResize = true;
      }

      const u      = uniformsRef.current;
      const width  = canvas.width;
      const height = canvas.height;
      const identityMat3 = new Float32Array([1,0,0, 0,1,0, 0,0,1]);
      const activeMat3   = u.camMode === 3 ? quatToMat3ColumnMajor(camQuatRef.current) : identityMat3;
      const currentTime  = (performance.now() - start) * 0.001;
      // Always normalize against full-DPR dimensions so draft mode doesn't bloat lines
      const fullDPR    = window.devicePixelRatio || 1;
      const fullW      = Math.round(canvas.clientWidth  * fullDPR);
      const fullH      = Math.round(canvas.clientHeight * fullDPR);
      const liveNormDim = Math.min(fullW, fullH);

      // Persist for screen-accurate export (must happen before any draw)
      lastFrameTimeRef.current    = currentTime;
      lastFrameNormDimRef.current = liveNormDim;

      // Throttle active renders to ~10fps during user interaction
      const now = performance.now();
      if (isUserActive && !pendingResize && (now - lastDrawTime) < 100) {
        reqId = requestAnimationFrame(render);
        return;
      }

      // Pick active program + binder based on shader mode
      const isCrystal = shaderModeRef.current === 1 && crystalProgRef.current && crystalBinderRef.current;
      const isDodec   = shaderModeRef.current === 2 && dodecProgRef.current && dodecBinderRef.current;
      const activeProg   = isDodec ? dodecProgRef.current! : isCrystal ? crystalProgRef.current! : mainProg;
      const activeBinder = isDodec ? dodecBinderRef.current! : isCrystal ? crystalBinderRef.current! : bindAllUniforms;

      const callBinder = (jitter: [number, number]) => activeBinder({
        uniforms: u, tempSliderRaw: tempSliderRef.current,
        camQuatMat: activeMat3, time: currentTime, jitter,
        normMinDim: liveNormDim, coherence: u.coherence,
      });

      if (isUserActive || pendingResize || !supportsAccum || !accumBuffers) {
        lastDrawTime = now;
        pendingResize = false;
        // Active path: render directly to screen
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(activeProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(posAttr);
        gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);
        callBinder([0, 0]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else {
        // Idle path: ping-pong accumulation
        const [jx, jy] = getHaltonJitter(accumCount, width, height);

        // 1. Render jittered frame to fboNew
        gl.bindFramebuffer(gl.FRAMEBUFFER, accumBuffers.fboNew.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(activeProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(posAttr);
        gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);
        callBinder([jx, jy]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        // 2. Composite: mix(read, fboNew, 1/N) → write
        gl.bindFramebuffer(gl.FRAMEBUFFER, accumBuffers.write.fbo);
        gl.useProgram(compProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(compPosAttr);
        gl.vertexAttribPointer(compPosAttr, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, accumBuffers.read.tex);
        gl.uniform1i(compPrevAccum, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, accumBuffers.fboNew.tex);
        gl.uniform1i(compNewFrame, 1);
        gl.uniform1f(compAccumWeight, 1.0 / accumCount);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        // 3. Blit write → screen
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, accumBuffers.write.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

        // 4. Swap buffers
        const tmp = accumBuffers.read;
        accumBuffers.read  = accumBuffers.write;
        accumBuffers.write = tmp;
        accumCount++;
      }

      reqId = requestAnimationFrame(render);
    };
    reqId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(reqId);
      if (idleTimer) clearTimeout(idleTimer);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteProgram(mainProg);
      gl.deleteProgram(compProg);
      if (crystalProgRef.current) gl.deleteProgram(crystalProgRef.current);
      if (dodecProgRef.current)   gl.deleteProgram(dodecProgRef.current);
      gl.deleteBuffer(posBuf);
      gl.deleteTexture(spinTex);
      gl.deleteTexture(defaultPhotoTex);
      if (photoTexRef.current && photoTexRef.current !== defaultPhotoTex) {
        gl.deleteTexture(photoTexRef.current);
      }
      if (accumBuffers) {
        gl.deleteFramebuffer(accumBuffers.fboNew.fbo);    gl.deleteTexture(accumBuffers.fboNew.tex);
        gl.deleteFramebuffer(accumBuffers.fboAccumA.fbo); gl.deleteTexture(accumBuffers.fboAccumA.tex);
        gl.deleteFramebuffer(accumBuffers.fboAccumB.fbo); gl.deleteTexture(accumBuffers.fboAccumB.tex);
      }
      glRef.current = null;
    };
  }, []);

  const sliderStyle: React.CSSProperties = { width: '100%' };
  const labelStyle:  React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2 };
  const btnBase:     React.CSSProperties = { flex: 1, color: '#fff', border: '1px solid rgba(255,255,255,0.15)', padding: '6px 4px', borderRadius: 4, cursor: 'pointer', fontSize: 10, fontWeight: 700 };

  const tempComputed = getLogarithmicTemperature(tempSlider);
  const tempDisplay  = tempComputed < 0.1 ? tempComputed.toFixed(3) : tempComputed < 10 ? tempComputed.toFixed(2) : tempComputed.toFixed(1);
  const spectreCameraAngles = quatToEulerDegrees(spectreCameraOrientation);
  const spectreIsIso = Math.abs(spectreCameraAngles.yaw - 45) < 0.5
    && Math.abs(spectreCameraAngles.pitch - 35.264) < 0.5
    && Math.abs(spectreCameraAngles.roll) < 0.5;
  const biprismGeometryPass = SCD_BIPRISM_VALIDATION.ok && biprismStackValidation.ok;
  const resetSpectreView = () => {
    setSpectreZoom(SPECTRE_PATCH_DEFAULT_ZOOM);
    setSpectrePanX(0);
    setSpectrePanY(0);
    setSpectreCamera(IDENTITY_QUAT);
    setSpectreCluster(IDENTITY_QUAT);
    setSpectreClusterPositionValue([0, 0, 0]);
    setSpectreCameraPosition([0, 0, 18]);
    setSpectreCameraMode('orbit');
    setSpectreInteractionMode('camera');
    setSpectreProjection(2);
    setSpectreCameraTravel(0);
    setSpectreTelephotoOptical(0);
    setSpectreCenterViewToken(value => value + 1);
  };
  const selectSpectrePatchLevel = (level: number) => {
    setSpectrePatchLevel(level);
  };
  const chooseSpectreGeometry = (mode: 'spectre' | 'biprism' | 'waffle' | 'stack' | 'registered' | 'rhombic') => {
    setSpectreGeometryMode(mode);
    setAssemblyPlaying(false);
    if (mode === 'spectre') return;
    setSpectreExtruded(false);
    setSpectreClusterPositionValue([0, 0, 0]);
    if (mode === 'rhombic') {
      setVisibleRhombicCellCount(Math.min(13, rhombicAssemblyTotal));
      setSpectreIsometricCamera();
      setSpectreProjection(2);
      setSpectreZoom(1);
    } else if (mode === 'waffle' || mode === 'stack' || mode === 'registered') {
      setSpectreIsometricCamera();
      setSpectreProjection(2);
      setSpectreZoom(1);
    }
  };
  const rebuildDiskPackingSnapshot = (overrides: {
    cap?: number;
    includeVertices?: boolean;
    includeCenters?: boolean;
    generation?: number;
    forceDisplay?: boolean;
    source?: 'penrose' | 'danzer';
  } = {}) => {
    const source = overrides.source ?? diskPackingSource;
    const generation = overrides.generation
      ?? (source === 'danzer' ? danzerGeneration : penroseGeneration);
    const automaticFullTransfer = source === 'penrose' && generation >= 6;
    const forceDisplay = overrides.forceDisplay ?? (automaticFullTransfer || diskPackingForceDisplay);
    const buildId = ++diskPackingBuildIdRef.current;
    setDiskPackingCalculating(true);
    setDiskPackingError(null);
    window.setTimeout(() => {
      if (buildId !== diskPackingBuildIdRef.current) return;
      try {
        const options = {
          cap: overrides.cap ?? diskPackingCap,
          includeVertices: overrides.includeVertices ?? diskPackingIncludeVertices,
          includeCenters: overrides.includeCenters ?? diskPackingIncludeCenters,
          paletteColors: spectrePaletteColors,
          forceDisplay,
        };
        if (source === 'danzer') {
          setDiskPackingSnapshot(createDanzerDiskPackingSnapshot(
            danzerSevenfold.createPatch(generation),
            generation,
             {
               ...options,
               hierarchyTiles: Array.from(
                 { length: Math.max(0, generation) },
                 (_, level) => danzerSevenfold.createPatch(level),
               ),
             },
          ));
        } else {
          setDiskPackingSnapshot(createPenroseDiskPackingSnapshot(
            createPenroseRhombusPatch(generation),
            generation,
            options,
          ));
        }
      } catch (error) {
        if (buildId !== diskPackingBuildIdRef.current) return;
        const message = error instanceof Error ? error.message : String(error);
        console.error('Disc Packing snapshot generation failed:', error);
        setDiskPackingError(`L${generation} could not be transferred: ${message}`);
      } finally {
        if (buildId === diskPackingBuildIdRef.current) setDiskPackingCalculating(false);
      }
    }, 0);
  };
  const commitDiskPackingCap = () => {
    if (diskPackingCapCommitTimerRef.current !== null) {
      window.clearTimeout(diskPackingCapCommitTimerRef.current);
      diskPackingCapCommitTimerRef.current = null;
    }
    const cap = Math.max(32, Math.min(DISK_PACKING_EXTREME_CAP, Math.round(diskPackingCapDraftRef.current)));
    setDiskPackingCap(cap);
    if (cap === diskPackingCapCommittedRef.current && !diskPackingForceDisplay) return;
    diskPackingCapCommittedRef.current = cap;
    setDiskPackingForceDisplay(false);
    rebuildDiskPackingSnapshot({ cap, forceDisplay: false });
  };
  const scheduleDiskPackingCapCommit = () => {
    if (diskPackingCapCommitTimerRef.current !== null) {
      window.clearTimeout(diskPackingCapCommitTimerRef.current);
    }
    diskPackingCapCommitTimerRef.current = window.setTimeout(() => {
      diskPackingCapCommitTimerRef.current = null;
      commitDiskPackingCap();
    }, 140);
  };
  const sendPenroseToDiskPacking = () => {
    const forceDisplay = penroseGeneration >= 6;
    setDiskPackingSnapshot(null);
    setDiskPackingShowSourceUnderlay(false);
    setDiskPackingForceDisplay(forceDisplay);
    setDiskPackingSource('penrose');
    rebuildDiskPackingSnapshot({ source: 'penrose', forceDisplay });
    setSpectreMode(true);
    setPenroseMode(false);
    setDanzerMode(false);
    setSphinxMode(false);
    setDiskPackingMode(true);
    registerInteraction();
  };
  const sendDanzerToDiskPacking = () => {
    const forceDisplay = false;
    setDiskPackingSnapshot(null);
    setDiskPackingShowSourceUnderlay(false);
    setDiskPackingForceDisplay(forceDisplay);
    setDiskPackingSource('danzer');
    rebuildDiskPackingSnapshot({
      source: 'danzer',
      generation: danzerGeneration,
      forceDisplay,
    });
    setSpectreMode(true);
    setPenroseMode(false);
    setDanzerMode(false);
    setSphinxMode(false);
    setDiskPackingMode(true);
    registerInteraction();
  };
  const openDiskPackingMode = () => {
    if (danzerMode) {
      sendDanzerToDiskPacking();
      return;
    }
    if (penroseMode || !diskPackingSnapshot) {
      sendPenroseToDiskPacking();
      return;
    }
    setSpectreMode(true);
    setPenroseMode(false);
    setDanzerMode(false);
    setSphinxMode(false);
    setDiskPackingMode(true);
    registerInteraction();
  };

  const spectreFrameRatio = spectreFrameFormat === 'hdtv' ? '16 / 9' : '1 / 1';
  const spectreFrameWidth = spectreFrameFormat === 'hdtv'
    ? 'min(82vw, calc(82vh * 16 / 9))'
    : 'min(68vw, 68vh)';
  const diskPackingGenerationMax = diskPackingSource === 'danzer'
    ? DANZER_GENERATION_MAX
    : PENROSE_GENERATION_MAX;
  const diskPackingGenerationCounts = diskPackingSource === 'danzer'
    ? DANZER_GENERATION_TILE_COUNTS
    : PENROSE_GENERATION_TILE_COUNTS;
  const diskPackingGeneration = diskPackingSnapshot?.generation
    ?? (diskPackingSource === 'danzer' ? danzerGeneration : penroseGeneration);
  const diskPackingCapApplies = diskPackingSource === 'danzer'
    ? diskPackingGeneration >= 4
    : diskPackingGeneration >= 6;
  const diskPackingSourceLabel = diskPackingSource === 'danzer' ? 'DANZER' : 'PENROSE';
  const krinkleValidationError = validateKrinkleOptions(krinkleOptions);
  const nestedParentDepthLimit = Math.max(0, danzerGeneration - 1);
  const nestedParentDepthValue = Math.min(danzerScaleDepth, nestedParentDepthLimit);
  const nestedDepthMinimum = Math.min(danzerGeneration, nestedParentDepthValue + 1);
  const nestedDepthValue = Math.max(
    nestedDepthMinimum,
    Math.min(danzerGeneration, danzerNestedDepth),
  );
  const nestedDepthLocked = nestedDepthMinimum >= danzerGeneration;
  const diskPackingDanzerNestedColorMap = useMemo(() => {
    if (diskPackingSource !== 'danzer' || spectrePaletteMode !== 'danzerNestedFourColor') {
      return null;
    }
    const terminalTiles = danzerSevenfold.createPatch(danzerGeneration);
    const terminalColors = buildDanzerNestedFourColorMap(
      terminalTiles,
      nestedParentDepthValue,
      nestedDepthValue,
    );
    const colors = new Map<string, DanzerNestedColor>();
    terminalColors.forEach((assignment, tileId) => colors.set(tileId, assignment));
    for (let level = 0; level < danzerGeneration; level += 1) {
      danzerSevenfold.createPatch(level).forEach(tile => {
        const descendant = terminalTiles.find(candidate => (
          candidate.id === tile.id || candidate.id.startsWith(`${tile.id}.`)
        ));
        if (!descendant) return;
        const assignment = terminalColors.get(descendant.id);
        if (assignment) colors.set(tile.id, assignment);
      });
    }
    return colors;
  }, [
    danzerGeneration,
    diskPackingSource,
    nestedDepthValue,
    nestedParentDepthValue,
    spectrePaletteMode,
  ]);

  return (
    <HeisenbergVectorProvider>
    <div style={{ width: '100vw', height: '100vh', margin: 0, overflow: 'hidden', background: '#05070a', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>

      <HomeButton />

      <div style={{ width: spectreFrameWidth, aspectRatio: spectreFrameRatio, boxSizing: 'content-box', padding: '20px', background: '#1e293b', borderRadius: '12px', boxShadow: '0 20px 50px rgba(0,0,0,0.85)', position: 'relative' }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', visibility: spectreMode ? 'hidden' : 'visible', backgroundColor: (shaderMode === 2 || (shaderMode === 1 && shapeType === 6)) ? skyColor : '#000', touchAction: 'none' }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        />
        {spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'krinkle' && (
          <KrinkleInspector
            options={krinkleOptions}
            colorStructure={krinkleColorStructure}
            spiralTightness={krinkleSpiralTightness}
            spiralSource={krinkleSpiralSource}
            spiralDirection={krinkleSpiralDirection}
            spiralArmCount={krinkleSpiralArmCount}
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            interactionMode={spectreInteractionMode}
            projection={spectreProjection}
            telephotoOptical={spectreTelephotoOptical}
            lineWidth={spectreLineWidth}
            lineColor={spectreLineColor}
            lineOpacity={spectreLineOpacity}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            perlinSettings={perlinNoiseSettings}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && (
          <AperiodicPairsInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            system={aperiodicPairSystem}
            showChairs={aperiodicPairShowChairs}
            spectreStretchDegrees={aperiodicSpectreStretch}
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            interactionMode={spectreInteractionMode}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            vertexSizeScale={
              aperiodicPairSystem === 'trilobite-crab' ? 0.45
                : aperiodicPairSystem === 'taylor-socolar' ? 0.55
                  : 1
            }
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode !== 'krinkle' && spectreGeometryMode !== 'plastic' && spectreGeometryMode !== 'sqrt-chi' && spectreGeometryMode !== 'miki-supergolden' && spectreGeometryMode !== 'silver-chair-a' && spectreGeometryMode !== 'silver-chair-b' && spectreGeometryMode !== 'twin-peaks' && spectreGeometryMode !== 'hilbert' && (
          <SpectreInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            geometryMode={spectreGeometryMode}
            biprismRadius={biprismRadius}
            biprismLayerCount={biprismLayerCount}
            visibleBiprismCount={visibleBiprismCount}
            visibleRhombicCellCount={visibleRhombicCellCount}
            rhombicClusterLayers={rhombicClusterLayers}
            showRhombicLattice={showRhombicLattice}
            showRhombicVoronoiGrid={showRhombicVoronoiGrid}
            rhombicVoronoiColor={rhombicVoronoiColor}
            rhombicVoronoiOpacity={rhombicVoronoiOpacity}
            rhombicVoronoiNodeSize={rhombicVoronoiNodeSize}
            rhombicVoronoiStrutWidth={rhombicVoronoiStrutWidth}
            rhombicFaceOpacity={rhombicFaceOpacity}
            rhombicStrutsOnly={rhombicStrutsOnly}
            biprismColorMode={biprismColorMode}
            rotationDeg={spectreRotationDeg}
            patchLevel={spectrePatchLevel}
            zoom={spectreZoom}
             centerViewToken={spectreCenterViewToken}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
             clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            interactionMode={spectreInteractionMode}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            extruded={spectreExtruded && !spectreHighDetail}
            extrusionDepth={spectreExtrusionDepth}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && penroseMode && (
          <PenroseInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            generation={penroseGeneration}
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
             atmosphere={spectreAtmosphere}
             focusDepth={spectreFocusDepth}
             focusWidth={spectreFocusWidth}
             focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && diskPackingMode && (
          <DiskPackingInspector
            perlinSettings={perlinNoiseSettings}
            snapshot={diskPackingSnapshot}
            zoom={spectreZoom}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            rotationDeg={spectreRotationDeg}
            backgroundColor={spectreBackgroundColor}
            lineColor={spectreLineColor}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            vertexDiameter={diskPackingVertexDiameter}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            centerDiameter={diskPackingCenterDiameter}
            overallSize={diskPackingOverallSize}
            hierarchyCurve={diskPackingHierarchyCurve}
            hierarchyFloor={diskPackingHierarchyFloor}
            vertexOutlineWidth={diskPackingVertexOutlineWidth}
            centerOutlineWidth={diskPackingCenterOutlineWidth}
            sourceRingWidth={diskPackingSourceRingWidth}
            sourceRingDiameter={diskPackingSourceRingDiameter}
            sourceRingColor={diskPackingSourceRingColor}
            bringSourceRingsForward={diskPackingBringSourceRingsForward}
             recursiveSizing={diskPackingRecursiveSizing}
             hierarchySizingMode={diskPackingHierarchySizingMode}
            boundaryWidth={diskPackingBoundaryWidth}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            blendMode={diskPackingBlendMode}
            capacityOpacity={diskPackingCapacityOpacity}
            showSourceGeometry={diskPackingShowSourceGeometry}
            showSourceUnderlay={diskPackingShowSourceUnderlay}
             showHierarchy={diskPackingShowHierarchy}
            sourceCanvasRef={diskPackingSource === 'danzer' ? danzerSourceCanvasRef : undefined}
            danzerNestedColorMap={diskPackingDanzerNestedColorMap ?? undefined}
            danzerParentColorStrength={danzerParentColorStrength}
            showLabels={diskPackingShowLabels}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && (danzerMode || (diskPackingMode && diskPackingSource === 'danzer')) && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={danzerSevenfold}
            generation={danzerGeneration}
            danzerScaleDepth={danzerScaleDepth}
            danzerNestedDepth={danzerNestedDepth}
            danzerParentColorStrength={danzerParentColorStrength}
            imageSource={danzerImageSource}
            imageWarpAmount={danzerImageWarpAmount}
            imageOpacity={1}
            imagePaletteOverlay={danzerImagePaletteOverlay}
            imagePaletteOverlayOpacity={danzerImagePaletteOverlayOpacity}
            fitScale={82}
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            sourceOnly={diskPackingMode && diskPackingSource === 'danzer'}
            preserveViewOnMount
            externalCanvasRef={diskPackingMode && diskPackingSource === 'danzer' ? danzerSourceCanvasRef : spectreCanvasRef}
            exportBlobRef={diskPackingMode && diskPackingSource === 'danzer' ? undefined : spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && sphinxMode && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={sphinxRep4}
            generation={sphinxGeneration}
            fitScale={82}
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            sphinxColorInheritance={sphinxColorInheritance}
             sphinxInheritedOutlineColors={sphinxOutlineColorsInherited}
             sphinxComplementaryOutlines={sphinxUseComplementaryOutlines}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode
          && (spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b') && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={spectreGeometryMode === 'silver-chair-a' ? silverChairA : silverChairB}
            generation={silverChairGeneration}
            silverChairTriangulation={silverChairTriangulation}
            silverChairOverlapDiagonals={silverChairOverlapDiagonals}
            silverChairDiagonalsOnly={silverChairDiagonalsOnly}
            silverChairRecursiveDepthWidth={silverChairRecursiveDepthWidth}
            silverChairRecursiveLighten={silverChairRecursiveLighten}
            fitScale={90}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            fitBounds={silverChairFocusBounds}
            sharedEdgeRendering
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            sphinxColorInheritance={sphinxColorInheritance}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode
          && spectreGeometryMode === 'twin-peaks' && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={twinPeaksSearchVisible && twinPeaksSearchResult
              ? twinPeaksSearchFamily
              : twinPeaksSearchVisible && twinPeaksSearchStatus !== 'idle'
                ? twinPeaksIrrep5
                : twinPeaksParallelogramMode ? twinPeaksParallelogram : twinPeaksIrrep5}
            twinPeaksSearchOverlay={twinPeaksSearchCanvasFrame ? {
              gridResolution: twinPeaksSearchGridResolution,
              frame: twinPeaksSearchCanvasFrame,
            } : undefined}
            generation={twinPeaksSearchVisible && twinPeaksSearchStatus !== 'idle' ? 0 : twinPeaksGeneration}
            tileColorOverride={twinPeaksSearchVisible && twinPeaksSearchResult ? undefined : twinPeaksTileColorOverride}
            forceTileColorOverride={!(twinPeaksSearchVisible && twinPeaksSearchResult)}
            sharedEdgeRendering
            fitScale={90}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            fitBounds={
              twinPeaksSearchVisible && twinPeaksSearchPairAsParallelogram
                ? TWIN_PEAKS_PARALLELOGRAM_BOUNDS
                : twinPeaksParallelogramMode ? TWIN_PEAKS_PARALLELOGRAM_BOUNDS : undefined
            }
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'hilbert' && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={centerCurveTilingFamily}
            generation={centerCurveGeneration}
            centerPathFills={sphinxCenterFills}
            fitBounds={centerCurveShape === 'sphinx' ? SPHINX_CENTER_FRAME : undefined}
            fitScale={96}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            sharedEdgeRendering
            centerPathOnly
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={false}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            sphinxColorInheritance={sphinxColorInheritance}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'plastic' && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={plasticRhoQuad}
            generation={plasticGeneration}
            fitScale={98}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            fitBounds={PLASTIC_RHO_VIEW_BOUNDS}
            tileColorOverride={plasticHierarchyColorOverride}
            tileFaceTreatment={plasticFaceTreatment}
            sharedEdgeRendering
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'sqrt-chi' && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={sqrtChiTriangle}
            generation={sqrtChiGeneration}
            tileColorOverride={sqrtChiColorOverride}
            fitScale={98}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            fitBounds={SQRT_CHI_VIEW_BOUNDS}
            sharedEdgeRendering
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
        {spectreMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'miki-supergolden' && (
          <PolygonInspector
            contourSourceEnabled={contourPanelOpen}
            onContourSourceChange={handleContourSourceChange}
            contourOverlay={contourPanelOpen ? contourOverlay : null}
            perlinSettings={perlinNoiseSettings}
            family={mikiSupergoldenTriangle}
            generation={1}
            fitScale={98}
            fitFrameAspect={spectreFrameFormat === 'hdtv'}
            fitBounds={MIKI_SUPERGOLDEN_TRIANGLE_VIEW_BOUNDS}
            sharedEdgeRendering
            rotationDeg={spectreRotationDeg}
            zoom={spectreZoom}
            cameraTravel={spectreCameraTravel}
            telephotoOptical={spectreTelephotoOptical}
            cameraPosition={spectreCameraPosition}
            clusterPosition={spectreClusterPosition}
            clusterOrientation={spectreClusterOrientation}
            panX={spectrePanX}
            panY={spectrePanY}
            cameraOrientation={spectreCameraOrientation}
            projection={spectreProjection}
            lineWidth={spectreLineWidth}
            knockoutOutline={spectreKnockoutOutline}
            knockoutOutlineColor={spectreKnockoutOutlineColor}
            showVertices={spectreShowVertices}
            vertexStyle={vertexRingStyle}
            showLabels={spectreShowLabels}
            showHudText={spectreShowHudText}
            showCrosshair={spectreShowCrosshair}
            showAxes={spectreShowAxes}
            motionTrailAmount={spectreMotionTrailAmount}
            lineColor={spectreLineColor}
            backgroundColor={spectreBackgroundColor}
            paletteMode={spectrePaletteMode}
            paletteColors={spectrePaletteColors}
            paletteOpacity={spectrePaletteOpacity}
            paletteVividness={spectrePaletteVividness}
            blendMode={spectreBlendMode}
            lineOpacity={spectreLineOpacity}
            atmosphere={spectreAtmosphere}
            focusDepth={spectreFocusDepth}
            focusWidth={spectreFocusWidth}
            focusEffect={spectreFocusEffect}
            externalCanvasRef={spectreCanvasRef}
            exportBlobRef={spectreExportBlobRef}
            preserveViewOnMount
            onZoomChange={setSpectreZoom}
            onPanChange={(x, y) => { setSpectrePanX(x); setSpectrePanY(y); }}
            onCameraDrag={applySpectreCameraDrag}
            onClusterDrag={applySpectreClusterDrag}
          />
        )}
      </div>
      {spectreMode && <CameraKeyboardHud onAction={applySpectreCameraAction} targetMode={spectreInteractionMode} />}

      <HeisenbergControlWindow>

        <HeisenbergConwayExport enabled={spectreMode && (!diskPackingMode || diskPackingShowSourceGeometry || diskPackingShowSourceUnderlay)} />
        <button
          type="button"
          data-testid="button-contour-helper"
          aria-expanded={contourPanelOpen}
          disabled={!contourSourceSupported}
          onClick={() => {
            if (contourPanelOpen) closeContourHelper();
            else {
              setContourChildSeed(null);
              setContourOverlay(null);
              setContourPanelOpen(true);
            }
          }}
          style={{
            minHeight: 64,
            padding: '12px 9px',
            background: contourPanelOpen ? '#173b22' : '#39ff75',
            color: contourPanelOpen ? '#d9ffe1' : '#071b0d',
            border: '2px solid #b9ffd0',
            borderRadius: 7,
            boxShadow: '0 0 18px rgba(57,255,117,0.34)',
            fontSize: 12,
            lineHeight: 1.3,
            letterSpacing: '0.04em',
            fontWeight: 800,
            cursor: contourSourceSupported ? 'pointer' : 'not-allowed',
            opacity: contourSourceSupported ? 1 : 0.58,
          }}
        >
          {contourPanelOpen ? 'CLOSE CONTOUR HELPER MENU' : 'OPEN CONTOUR HELPER MENU'}
        </button>
        <span style={{ color: '#bbf7d0', fontSize: 9, lineHeight: 1.35 }}>
          Separate live overlay controls for supported tile views. Heisenberg stays open underneath.
        </span>
        {!contourSourceSupported && (
          <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
            Choose a polygon tiling view to use its current vertices as contour sources.
          </span>
        )}

        {/* Shader mode toggle */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
          <button onClick={() => { setSpectreMode(false); setPenroseMode(false); setDanzerMode(false); setSphinxMode(false); setDiskPackingMode(false); setShaderMode(0); markActiveRef.current?.(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 9, fontWeight: 700, padding: '6px 2px', borderRadius: 4, cursor: 'pointer',
            background: !spectreMode && shaderMode === 0 ? '#4f46e5' : '#1e293b',
            color: '#fff', border: !spectreMode && shaderMode === 0 ? '1px solid #818cf8' : '1px solid rgba(255,255,255,0.15)',
          }}>⬡ CLASSIC</button>
          <button onClick={() => { setSpectreMode(false); setPenroseMode(false); setDanzerMode(false); setSphinxMode(false); setDiskPackingMode(false); setShaderMode(1); markActiveRef.current?.(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 9, fontWeight: 700, padding: '6px 2px', borderRadius: 4, cursor: 'pointer',
            background: !spectreMode && shaderMode === 1 ? '#0f766e' : '#1e293b',
            color: '#fff', border: !spectreMode && shaderMode === 1 ? '1px solid #2dd4bf' : '1px solid rgba(255,255,255,0.15)',
          }}>💎 CRYSTAL</button>
          <button onClick={() => { setSpectreMode(false); setPenroseMode(false); setDanzerMode(false); setSphinxMode(false); setDiskPackingMode(false); setShaderMode(2); markActiveRef.current?.(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 9, fontWeight: 700, padding: '6px 2px', borderRadius: 4, cursor: 'pointer',
            background: !spectreMode && shaderMode === 2 ? '#92400e' : '#1e293b',
            color: '#fff', border: !spectreMode && shaderMode === 2 ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.15)',
          }}>🔷 DODEC</button>
          <button
            title="Open the complete face-sharing FCC rhombic-dodecahedron lattice"
            aria-label="Open full rhombic dodecahedron lattice"
            onClick={() => {
              setSpectreMode(true);
              setAperiodicPairsMode(false);
              setPenroseMode(false);
              setDanzerMode(false);
              setSphinxMode(false);
              setDiskPackingMode(false);
              chooseSpectreGeometry('rhombic');
              registerInteraction();
            }}
            style={{
              minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 2px', borderRadius: 4, cursor: 'pointer',
              background: spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'rhombic' ? '#6d28d9' : '#1e293b',
              color: '#fff',
              border: spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode === 'rhombic'
                ? '1px solid #c4b5fd'
                : '1px solid rgba(255,255,255,0.15)',
            }}
          >
            ⬡ RHOMBIC LATTICE
          </button>
          <button onClick={() => { setSpectreMode(true); setAperiodicPairsMode(false); setPenroseMode(false); setDanzerMode(false); setSphinxMode(false); setDiskPackingMode(false); setSpectreGeometryMode('spectre'); resetSpectreView(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode !== 'krinkle' && spectreGeometryMode !== 'plastic' && spectreGeometryMode !== 'sqrt-chi' && spectreGeometryMode !== 'miki-supergolden' && spectreGeometryMode !== 'silver-chair-a' && spectreGeometryMode !== 'silver-chair-b' && spectreGeometryMode !== 'twin-peaks' && spectreGeometryMode !== 'hilbert' ? '#be185d' : '#1e293b',
            color: '#fff', border: spectreMode && !aperiodicPairsMode && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && spectreGeometryMode !== 'krinkle' && spectreGeometryMode !== 'plastic' && spectreGeometryMode !== 'sqrt-chi' && spectreGeometryMode !== 'miki-supergolden' && spectreGeometryMode !== 'silver-chair-a' && spectreGeometryMode !== 'silver-chair-b' && spectreGeometryMode !== 'twin-peaks' && spectreGeometryMode !== 'hilbert' ? '1px solid #f472b6' : '1px solid rgba(255,255,255,0.15)',
          }}>◈ SPECTRE NEW</button>
          <button onClick={() => { setSpectreMode(true); setPenroseMode(true); setDanzerMode(false); setSphinxMode(false); setDiskPackingMode(false); setSpectreGeometryMode('spectre'); resetSpectreView(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: penroseMode ? '#0f766e' : '#1e293b',
            color: '#fff', border: penroseMode ? '1px solid #2dd4bf' : '1px solid rgba(255,255,255,0.15)',
          }}>◇ PENROSE</button>
          <button onClick={() => {
            const preserveSynchronizedDanzerView = diskPackingMode && diskPackingSource === 'danzer';
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(true);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('spectre');
            if (!preserveSynchronizedDanzerView) resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: danzerMode ? '#7c3aed' : '#1e293b',
            color: '#fff', border: danzerMode ? '1px solid #a78bfa' : '1px solid rgba(255,255,255,0.15)',
          }}>△ DANZER 7</button>
          <button onClick={() => { setSpectreMode(true); setPenroseMode(false); setDanzerMode(false); setSphinxMode(true); setDiskPackingMode(false); setSpectreGeometryMode('spectre'); resetSpectreView(); registerInteraction(); }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: sphinxMode ? '#b45309' : '#1e293b',
            color: '#fff', border: sphinxMode ? '1px solid #fbbf24' : '1px solid rgba(255,255,255,0.15)',
          }}>⬟ SPHINX</button>
          <button onClick={() => {
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('plastic');
            resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'plastic' ? '#a16207' : '#1e293b',
            color: '#fff', border: spectreMode && spectreGeometryMode === 'plastic' ? '1px solid #facc15' : '1px solid rgba(255,255,255,0.15)',
          }}>◇ PLASTIC ρ</button>
          <button onClick={() => {
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('sqrt-chi');
            setSpectreFrameFormat('hdtv');
            resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'sqrt-chi' ? '#7c3aed' : '#1e293b',
            color: '#fff', border: spectreMode && spectreGeometryMode === 'sqrt-chi' ? '1px solid #c4b5fd' : '1px solid rgba(255,255,255,0.15)',
          }}>△ SQRT χ</button>
          <button onClick={() => {
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('miki-supergolden');
            resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'miki-supergolden' ? '#0f766e' : '#1e293b',
            color: '#fff', border: spectreMode && spectreGeometryMode === 'miki-supergolden' ? '1px solid #5eead4' : '1px solid rgba(255,255,255,0.15)',
          }}>△ SUPER ψ</button>
          <button onClick={() => {
            const wasAlreadyInSilverChair = spectreMode
              && (spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b');
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('silver-chair-a');
            if (!wasAlreadyInSilverChair) {
              setSpectrePaletteMode('silverChairHierarchy');
              setSpectrePaletteColors([...SPECTRE_PALETTE_DEFAULTS.silverChairHierarchy]);
              resetSpectreView();
            }
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && (spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b') ? '#a16207' : '#1e293b',
            color: '#fff', border: spectreMode && (spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b') ? '1px solid #fbbf24' : '1px solid rgba(255,255,255,0.15)',
          }}>▰ SILVER CHAIRS</button>
          <button onClick={() => {
            const wasAlreadyInCenterCurve = spectreMode && spectreGeometryMode === 'hilbert';
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('hilbert');
            if (!centerCurveStyleInitializedRef.current) {
              // Polygon hairlines are too faint when the path is the entire drawing.
              if (spectreLineWidth === 0.1) setSpectreLineWidth(1.5);
              centerCurveStyleInitializedRef.current = true;
            }
            if (!wasAlreadyInCenterCurve) setSpectreShowVertices(true);
            if (!wasAlreadyInCenterCurve) resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'hilbert' ? '#0369a1' : '#1e293b',
            color: '#fff', border: spectreMode && spectreGeometryMode === 'hilbert' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.15)',
          }}>⌁ CENTER PATH</button>
          <button onClick={() => {
            setSpectreMode(true);
            setAperiodicPairsMode(false);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('twin-peaks');
            setSpectreZoom(1);
            setSpectrePanX(0);
            setSpectrePanY(0);
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'twin-peaks' ? '#7c2d12' : '#1e293b',
            color: '#fff',
            border: spectreMode && spectreGeometryMode === 'twin-peaks'
              ? '1px solid #fb923c'
              : '1px solid rgba(255,255,255,0.15)',
          }}>⬟ TWIN PEAKS</button>
          <button onClick={() => {
            setSpectreMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('krinkle');
            if (spectreLineWidth === 0.1) setSpectreLineWidth(0.6);
            resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: spectreMode && spectreGeometryMode === 'krinkle' ? '#0f766e' : '#1e293b',
            color: '#fff', border: spectreMode && spectreGeometryMode === 'krinkle' ? '1px solid #2dd4bf' : '1px solid rgba(255,255,255,0.15)',
          }}>⬢ KRINKLE</button>
          <button onClick={() => {
            setSpectreMode(true);
            setAperiodicPairsMode(true);
            setPenroseMode(false);
            setDanzerMode(false);
            setSphinxMode(false);
            setDiskPackingMode(false);
            setSpectreGeometryMode('spectre');
            resetSpectreView();
            registerInteraction();
          }} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: aperiodicPairsMode ? '#0f766e' : '#1e293b',
            color: '#fff', border: aperiodicPairsMode ? '1px solid #2dd4bf' : '1px solid rgba(255,255,255,0.15)',
          }}>◇ APERIODIC PAIRS</button>
          <button onClick={openDiskPackingMode} style={{
            minWidth: 0, fontSize: 8, fontWeight: 700, padding: '6px 1px', borderRadius: 4, cursor: 'pointer',
            background: diskPackingMode ? '#0369a1' : '#1e293b',
            color: '#fff', border: diskPackingMode ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.15)',
          }}>● DISC PACK</button>
        </div>

        {spectreMode && (
          <div style={{
            display: 'flex', flexDirection: 'column', gap: 9, padding: 10, borderRadius: 6,
            background: 'rgba(131,24,67,0.18)', border: '1px solid rgba(244,114,182,0.32)',
          }}>
            <div style={{ color: '#f9a8d4', fontSize: 10, fontWeight: 800, letterSpacing: '0.08em' }}>
              {aperiodicPairsMode
                ? 'APERIODIC PAIRS · SIX SOURCE-BACKED TILE FAMILIES'
                : diskPackingMode
                ? 'DISC PACKING · SOURCE ANCHOR PREVIEW'
                : sphinxMode
                ? 'GOLOMB SPHINX · RECURSIVE REP-4 INSPECTOR'
                : danzerMode
                ? 'DANZER 7 · TRIANGLE INFLATION INSPECTOR'
                : penroseMode
                ? 'PENROSE · FIVEFOLD RHOMBUS INSPECTOR'
                : spectreGeometryMode === 'biprism'
                ? 'SCD BIPRISM · SINGLE TILE'
                : spectreGeometryMode === 'waffle'
                  ? 'SCD BIPRISM · PERIODIC WAFFLE'
                  : spectreGeometryMode === 'stack'
                    ? 'SCD BIPRISM · TWISTED STACK'
                    : spectreGeometryMode === 'registered'
                      ? 'SCD BIPRISM · 7×7×7 REGISTERED'
              : spectreGeometryMode === 'plastic'
                ? 'PLASTIC RHO-QUAD · APERIODIC SUBSTITUTION'
                : spectreGeometryMode === 'sqrt-chi'
                  ? 'ED PEGG · √χ TRIANGLE SUBSTITUTION'
                : spectreGeometryMode === 'miki-supergolden'
                  ? 'MIKI IMURA · SUPERGOLDEN TRIANGLE'
                  : spectreGeometryMode === 'krinkle'
                  ? 'MODULO KRINKLE · FAST INFINITE TILE PLANE'
              : spectreGeometryMode === 'silver-chair-a'
                ? 'SILVER CHAIR A · q = √2 − 1'
                : spectreGeometryMode === 'silver-chair-b'
                  ? 'SILVER CHAIR B · q = √2 − 1'
              : spectreGeometryMode === 'twin-peaks'
                ? twinPeaksParallelogramMode
                  ? 'TWIN PEAKS · ROTATED PARALLELOGRAM PAIR'
                  : 'TWIN PEAKS · FIVE-PIECE PENTAGON'
              : spectreGeometryMode === 'hilbert'
                ? 'RECURSIVE CENTER PATH · HILBERT / TRIANGLE / GOSPER / SPHINX'
              : spectreGeometryMode === 'rhombic'
                        ? 'RHOMBIC DODECAHEDRON · FCC VORONOI CELL'
                      : 'SPECTRE NEW · FLAT INSPECTOR'}
            </div>
            <div style={{ color: '#cbd5e1', fontSize: 10, lineHeight: 1.45 }}>
              {aperiodicPairsMode
                ? 'Six distinct matching-rule systems adapted from David Ryan’s gallery. Each uses its published construction and the existing Heisenberg camera, palette, vertex rings, line styling, and export controls; the selected patch is intentionally fixed to the gallery’s verified size.'
                : diskPackingMode
                ? 'A modular preview inside Heisenberg. It receives source anchors from the current Penrose geometry, keeps their family, angle, size, and identity metadata, and displays them through the shared camera.'
                : sphinxMode
                ? 'Exact six-triangle Sphinx hexiamond with recursive half-scale inner positioning, handedness, and the shared Heisenberg camera, palette, line, atmosphere, focus, and export controls.'
                : danzerMode
                ? 'Exact three-triangle Danzer substitution rendered through the shared Heisenberg camera, palette, line, atmosphere, focus, and export controls.'
                : penroseMode
                ? 'Exact fivefold pentagrid rhombi rendered through the shared Heisenberg camera, palette, line, overlay, and recording controls.'
                : spectreGeometryMode === 'biprism'
                ? 'A source-backed eight-vertex Conway biprism rendered through the new Spectre camera. The internal rhombus is hidden; only the eight exterior faces are shown.'
                : spectreGeometryMode === 'waffle'
                  ? 'One periodic layer. Tiles repeat by the two rhombus basis vectors and share triangular prism faces in both directions.'
                  : spectreGeometryMode === 'stack'
                    ? 'Successive periodic waffle layers rotate by the exact acute rhombus angle and register along their corrugated ridge surfaces.'
                    : spectreGeometryMode === 'registered'
                      ? 'Seven true 7×7 periodic windows using the unaltered SCD layer origins and exact φ twist. No layer is recentered.'
                : spectreGeometryMode === 'plastic'
                  ? 'The published three-state plastic-number substitution, not a repeated seed lattice. The frame shows an interior window of the hierarchical patch.'
                  : spectreGeometryMode === 'sqrt-chi'
                    ? 'Ed Pegg’s source-backed triangular rep-tile, using the positive root of x⁴ − x − 1. Each step subdivides the largest remaining triangle; the exact outer triangle stays fully covered.'
                  : spectreGeometryMode === 'miki-supergolden'
                    ? 'First split reconstructed from Miki Imura’s supplied diagram: vertices 1, α², α⁴ and child scales ψ⁻¹, ψ⁻³ᐟ², ψ⁻². The first-level triangles pass area, scale, seam, and overlap checks. This is not yet a verified recursive plane tiling; the image does not specify enough plane-wide matching rules.'
                 : spectreGeometryMode === 'krinkle'
                   ? 'David Ryan’s source-backed integer-lattice generator. The worker supplies only visible chunks to a GPU renderer, so this explores a viewport rather than constructing a huge patch. Fan is non-periodic, but the same tile also has repeating arrangements, so it is not an aperiodic monotile.'
                : spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b'
                  ? 'Two source-diagram silver-ratio chair dissections. Each parent contains four exact similar copies at scales √q, 1−q, q, and q^(3/2); recursion preserves the complete outer chair.'
                : spectreGeometryMode === 'twin-peaks'
                  ? twinPeaksParallelogramMode
                    ? 'Two copies of Karl Scherer’s source-based Twin Peaks pentagon are joined along a matching edge; the second is rotated 180°. Their outer boundary is an exact parallelogram. Recursion fills both halves. L6 contains 31,250 tiles. This is one bounded composition, not a plane-wide tiling.'
                    : 'Karl Scherer’s Twin Peaks pentagon from the Wolfram Demonstration “Irreptiles.” Each level replaces one parent with five exact similar copies at scales 3/4, 1/2, and 1/4 (three pieces). L0 shows one parent; higher levels zoom into its subdivision. Turn on the parallelogram pair to place a rotated copy beside it.'
                : spectreGeometryMode === 'hilbert'
                  ? 'A path through recursively divided cell centers. Choose square Hilbert, triangular Hilbert-style, hexagonal Gosper, or a custom Sphinx Rep-4 traversal. Cell outlines stay hidden; shared camera, line, center-marker, and vertex-ring controls remain available.'
                : spectreGeometryMode === 'rhombic'
                        ? 'One exact rhombic dodecahedron from its 14-vertex, 12-face definition. This phase is independent of the SCD biprism.'
              : 'Phase 3 adds parameterized exact substitution levels. Pinch or drag the patch on iPad; zooming out reveals larger outer levels.'}
            </div>
            {aperiodicPairsMode && (
              <div style={{
                display: 'flex', flexDirection: 'column', gap: 7, padding: 8, borderRadius: 5,
                background: 'rgba(15,118,110,0.15)', border: '1px solid rgba(45,212,191,0.28)',
              }}>
                <span style={{ color: '#5eead4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  APERIODIC PAIR · SOURCE-BACKED CONSTRUCTIONS
                </span>
                <select
                  aria-label="Aperiodic pair system"
                  value={aperiodicPairSystem}
                  onChange={event => {
                    setAperiodicPairSystem(event.target.value as AperiodicPairSystem);
                    setSpectreZoom(1);
                    setSpectrePanX(0);
                    setSpectrePanY(0);
                  }}
                  style={{
                    background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 4, padding: '5px 6px', fontSize: 9, width: '100%',
                  }}
                >
                  {APERIODIC_PAIR_SYSTEMS.map(system => (
                    <option key={system.id} value={system.id}>{system.label}</option>
                  ))}
                </select>
                {(aperiodicPairSystem === 'trilobite-crab' || aperiodicPairSystem === 'taylor-socolar') && (
                  <span style={{ color: '#99f6e4', fontSize: 8, lineHeight: 1.35 }}>
                    These dense patches scale vertex markers down to fit the tile spacing; the shared size slider shows the rendered size.
                  </span>
                )}
                {aperiodicPairSystem === 'trilobite-crab' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#cbd5e1', fontSize: 9 }}>
                    <input
                      type="checkbox"
                      checked={aperiodicPairShowChairs}
                      onChange={event => setAperiodicPairShowChairs(event.target.checked)}
                    />
                    Show parent chair hierarchy
                  </label>
                )}
                {aperiodicPairSystem === 'two-shape-spectre' && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                    <span>Stretch angle · {aperiodicSpectreStretch}°</span>
                    <input
                      type="range"
                      min={6}
                      max={84}
                      step={1}
                      value={aperiodicSpectreStretch}
                      onChange={event => setAperiodicSpectreStretch(Number(event.target.value))}
                    />
                    <span style={{ color: '#94a3b8' }}>The matching Spectre edge ratio changes with the angle; 45° is the regular Spectre.</span>
                  </label>
                )}
                <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.4 }}>
                  Penrose systems use 7 substitution rounds; Ammann A2 uses 17; Trilobite/Crab uses 5 chair levels; Taylor–Socolar uses its solved 469-cell patch; Spectre uses its 4,401-tile level-4 patch. These are bounded source sizes, not arbitrary user-set recursion.
                </span>
                <a
                  href="https://drbuild.uk/app/aperiodic-pairs/index.html"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#5eead4', fontSize: 8, textDecoration: 'underline' }}
                >
                  Source gallery by David Ryan · MIT license and notices
                </a>
              </div>
            )}
            {spectreGeometryMode === 'krinkle' && (
              <div style={{
                display: 'flex', flexDirection: 'column', gap: 7, padding: 8, borderRadius: 5,
                background: 'rgba(15,118,110,0.15)', border: '1px solid rgba(45,212,191,0.28)',
              }}>
                <span style={{ color: '#5eead4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  KRINKLE RULE · m, k, t
                </span>
                <select
                  aria-label="Krinkle source preset"
                  value={krinklePresetLabel}
                  onChange={event => {
                    const label = event.target.value;
                    setKrinklePresetLabel(label);
                    const preset = KRINKLE_PRESETS.find(item => item.label === label);
                    if (preset) {
                      setKrinkleOptions(current => ({
                        ...current, m: preset.m, k: preset.k, t: preset.t, offset: preset.offset,
                      }));
                    }
                  }}
                  style={{
                    background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 4, padding: '5px 6px', fontSize: 9, width: '100%',
                  }}
                >
                  <option value="Custom">Custom parameters</option>
                  {KRINKLE_PRESETS.map(preset => (
                    <option key={preset.label} value={preset.label}>{preset.label}</option>
                  ))}
                </select>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                  {([
                    ['m', 'm', 1, Math.max(1, krinkleOptions.k - 1)],
                    ['k', 'k', 1, 120],
                    ['t', 't', 2, 120],
                  ] as const).map(([key, label, min, max]) => (
                    <label key={key} style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                      <span>{label}</span>
                      <input
                        aria-label={`Krinkle ${label}`}
                        type="number"
                        min={min}
                        max={max}
                        step={1}
                        value={krinkleOptions[key]}
                        onChange={event => {
                          const value = Math.max(min, Math.min(max, Math.round(Number(event.target.value) || min)));
                          setKrinklePresetLabel('Custom');
                          setKrinkleOptions(current => ({ ...current, [key]: value }));
                        }}
                        style={{
                          width: '100%', boxSizing: 'border-box', background: '#0f172a', color: '#fff',
                          border: '1px solid rgba(255,255,255,0.16)', borderRadius: 4, padding: '5px 4px',
                        }}
                      />
                    </label>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#cbd5e1', fontSize: 9 }}>
                  <input
                    type="checkbox"
                    checked={krinkleOptions.offset}
                    onChange={event => {
                      setKrinklePresetLabel('Custom');
                      setKrinkleOptions(current => ({ ...current, offset: event.target.checked }));
                    }}
                  />
                  Use offset direction rule
                </label>
                <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                  <span>Arrangement</span>
                  <select
                    aria-label="Krinkle arrangement"
                    value={krinkleOptions.arrangement}
                    onChange={event => setKrinkleOptions(current => ({
                      ...current, arrangement: event.target.value as KrinkleOptions['arrangement'],
                    }))}
                    style={{
                      background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: 4, padding: '5px 6px', fontSize: 9,
                    }}
                  >
                    <option value="fan">Non-periodic fan</option>
                    <option value="repeat">Repeating plane</option>
                    <option value="boundary">Grain boundary</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                  <span>Tile coloring structure</span>
                  <select
                    aria-label="Krinkle tile coloring structure"
                    value={krinkleColorStructure}
                    onChange={event => setKrinkleColorStructure(event.target.value as KrinkleColorStructure)}
                    style={{
                      background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: 4, padding: '5px 6px', fontSize: 9,
                    }}
                  >
                    {KRINKLE_COLOR_STRUCTURES.map(item => (
                      <option key={item.value} value={item.value}>{item.label}</option>
                    ))}
                  </select>
                </label>
                {['spiralArms', 'spiralGradient', 'armAndRing', 'hierarchical'].includes(krinkleColorStructure) && (
                  <>
                    <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                      <span>Spiral arm pattern</span>
                      <select
                        aria-label="Krinkle spiral arm pattern"
                        value={krinkleSpiralSource}
                        onChange={event => setKrinkleSpiralSource(event.target.value as KrinkleSpiralSource)}
                        style={{
                          background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                          borderRadius: 4, padding: '5px 6px', fontSize: 9,
                        }}
                      >
                        <option value="publishedCount">Published arm-count bands</option>
                        <option value="experimental">Experimental synthetic arms</option>
                      </select>
                    </label>
                    {krinkleSpiralSource === 'experimental' && (
                      <>
                        <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                          <span>Experimental spiral direction</span>
                          <select
                            aria-label="Krinkle experimental spiral direction"
                            value={krinkleSpiralDirection}
                            onChange={event => setKrinkleSpiralDirection(event.target.value as KrinkleSpiralDirection)}
                            style={{
                              background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)',
                              borderRadius: 4, padding: '5px 6px', fontSize: 9,
                            }}
                          >
                            <option value="counterclockwise">Counterclockwise</option>
                            <option value="clockwise">Clockwise</option>
                            <option value="crossed">Crossed / counter-rotating</option>
                          </select>
                        </label>
                        <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Synthetic arm bands</span><b>{krinkleSpiralArmCount}</b>
                          </span>
                          <input
                            aria-label="Krinkle synthetic arm count"
                            type="range"
                            min={2}
                            max={32}
                            step={1}
                            value={krinkleSpiralArmCount}
                            onChange={event => setKrinkleSpiralArmCount(Number(event.target.value))}
                          />
                        </label>
                      </>
                    )}
                    <label style={{ display: 'grid', gap: 3, color: '#cbd5e1', fontSize: 9 }}>
                      <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Spiral winding</span><b>{krinkleSpiralTightness.toFixed(2)}</b>
                      </span>
                      <input
                        aria-label="Krinkle spiral winding"
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={krinkleSpiralTightness}
                        onChange={event => setKrinkleSpiralTightness(Number(event.target.value))}
                      />
                    </label>
                  </>
                )}
                {krinkleValidationError && (
                  <span role="alert" style={{ color: '#fca5a5', fontSize: 9 }}>{krinkleValidationError}</span>
                )}
                <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.35 }}>
                  {krinkleColorStructure === 'verifiedArms'
                    ? krinkleOptions.arrangement === 'fan' && !krinkleOptions.offset && krinkleOptions.k > 1
                      ? 'Verified Fan colors use each tile’s exact turn lineage. Palette and blend controls still apply.'
                      : 'Verified arms are unavailable for this arrangement. This mode uses visual spiral-field bands instead.'
                    : `${krinkleSpiralSource === 'publishedCount'
                      ? 'Published arm counts set visual field bands; they do not prove individual tile arm membership. '
                      : 'Experimental directions and arm counts are synthetic. '}
                      ${krinkleColorStructure === 'hierarchical'
                        ? 'The hierarchy shows copy → arm → ring as visual levels, not true recursive ancestry.'
                        : 'Spiral coloring here is a visual field, not a verified arm assignment.'}`}
                </span>
              </div>
            )}
            {spectreGeometryMode === 'hilbert' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: 8, borderRadius: 5, background: 'rgba(3,105,161,0.18)', border: '1px solid rgba(56,189,248,0.32)' }}>
                <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CENTER-PATH LATTICE
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
                  {([
                    ['square', 'SQUARE · 90°'],
                    ['triangle', 'TRIANGLE'],
                    ['hexagon', 'HEXAGON'],
                    ['sphinx', 'SPHINX · REP-4'],
                  ] as const).map(([shape, label]) => (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => {
                        setCenterCurveShape(shape);
                        setCenterCurveGeneration(level => Math.min(level, CENTER_CURVE_MAX_LEVEL[shape]));
                      }}
                      style={{
                        minWidth: 0,
                        padding: '6px 3px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        background: centerCurveShape === shape ? '#075985' : '#1e293b',
                        color: '#fff',
                        border: centerCurveShape === shape ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.15)',
                        fontSize: 8,
                        fontWeight: 700,
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1', fontSize: 9 }}>
                  <span>Recursion level: <b>{centerCurveGeneration}</b></span>
                  <span>Cell centers: <b>{centerCurveCellCount(centerCurveShape, centerCurveGeneration).toLocaleString()}</b></span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 3 }}>
                  {Array.from({ length: CENTER_CURVE_MAX_LEVEL[centerCurveShape] + 1 }, (_, level) => (
                    <button
                      key={`${centerCurveShape}-level-${level}`}
                      type="button"
                      aria-label={`Set center path recursion level ${level}`}
                      onClick={() => setCenterCurveGeneration(level)}
                      style={{
                        minWidth: 0,
                        padding: '5px 1px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        background: centerCurveGeneration === level ? '#0369a1' : '#1e293b',
                        color: '#fff',
                        border: centerCurveGeneration === level ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.15)',
                        fontSize: 8,
                        fontWeight: 700,
                      }}
                    >
                      L{level}
                    </button>
                  ))}
                </div>
                <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.4 }}>
                  {centerCurveShape === 'square'
                    ? 'Classic square Hilbert order through cell centers.'
                    : centerCurveShape === 'triangle'
                      ? 'Custom triangular Hilbert-style order visits every equilateral subcell.'
                      : centerCurveShape === 'sphinx'
                        ? sphinxNoOverlap
                          ? 'Non-overlapping Sphinx center traversal: the same exact Rep-4 centers in an alternative planar order, without crossings or nonconsecutive contacts. This does not enforce the original recursive visiting order.'
                          : 'Custom Sphinx Hilbert-style traversal visits each Rep-4 tile center once. Joins pass through shared edges or corners; bends are not center markers. This is one subdivided Sphinx, not a plane-wide tiling.'
                      : 'Seven-way Gosper flowsnake order through hex-cell centers.'}
                  {' '}Use Line Width, Line Color, Vertices, and Vertex Rings below.
                </span>
                {centerCurveShape !== 'sphinx' && (
                  <>
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#f1f5f9', fontSize: 11 }}>
                      <input type="checkbox" aria-label="Bezier smoothing" checked={centerCurveBezier}
                        onChange={event => setCenterCurveBezier(event.target.checked)} />
                      Bezier smoothing
                    </label>
                    {centerCurveBezier && (
                      <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.45 }}>
                        Curves pass through the same centers. Handles shorten as needed to avoid crossings and
                        touches. The width slider applies its full value; thick lines may overlap.
                      </span>
                    )}
                  </>
                )}
                {centerCurveShape === 'sphinx' && (
                  <>
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#f1f5f9', fontSize: 11 }}>
                      <input type="checkbox" checked={sphinxNoOverlap}
                        onChange={event => setSphinxNoOverlap(event.target.checked)} />
                      No overlapping
                    </label>
                    {sphinxNoOverlap && (
                      <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.45 }}>
                        Alternative planar center route: no crossings or nonconsecutive touches.
                        {' '}Line width is not capped, so a thick stroke may overlap nearby sections.
                        {' '}Your width setting, original route, and fills are retained. Markers and rings are unchanged.
                      </span>
                    )}
                    <SphinxPathFillControls
                      settings={sphinxFillSettings}
                      regionCount={sphinxCurveRegionCount}
                      noOverlap={sphinxNoOverlap}
                      onChange={setSphinxFillSettings}
                    />
                  </>
                )}
              </div>
            )}
            {(spectreGeometryMode === 'silver-chair-a' || spectreGeometryMode === 'silver-chair-b') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#fcd34d', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CHOOSE SILVER CHAIR DISSECTION
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {([
                    ['silver-chair-a', 'CHAIR A · FIRST DIAGRAM'],
                    ['silver-chair-b', 'CHAIR B · SECOND DIAGRAM'],
                  ] as const).map(([variant, label]) => (
                    <button
                      key={variant}
                      type="button"
                      data-testid={`silver-chair-variant-${variant.endsWith('a') ? 'a' : 'b'}`}
                      onClick={() => {
                        setSpectreGeometryMode(variant);
                        setSpectreZoom(1);
                        setSpectrePanX(0);
                        setSpectrePanY(0);
                      }}
                      style={{
                        ...btnBase,
                        flex: 1,
                        background: spectreGeometryMode === variant ? '#92400e' : '#1e293b',
                        borderColor: spectreGeometryMode === variant ? '#fbbf24' : 'rgba(255,255,255,0.15)',
                        color: spectreGeometryMode === variant ? '#fef3c7' : '#cbd5e1',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span style={{ color: '#fcd34d', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  RECURSION LEVEL
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {Array.from({ length: SILVER_CHAIR_GENERATION_MAX + 1 }, (_, level) => (
                    <button
                      key={level}
                      type="button"
                      data-testid={`silver-chair-generation-${level}`}
                      onClick={() => {
                        setSilverChairGeneration(level);
                        setSilverChairFocusPath(path => path.slice(0, level));
                        setSpectreZoom(1);
                        setSpectrePanX(0);
                        setSpectrePanY(0);
                      }}
                      style={{
                        ...btnBase,
                        flex: 1,
                        padding: '7px 2px',
                        background: silverChairGeneration === level ? '#92400e' : '#1e293b',
                        border: silverChairGeneration === level
                          ? '1px solid #fbbf24'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      L{level}<br />
                      <span style={{ fontSize: 8, fontWeight: 500 }}>
                        {SILVER_CHAIR_GENERATION_TILE_COUNTS[level].toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 7px',
                    borderRadius: 4,
                    background: silverChairTriangulation ? 'rgba(146,64,14,0.35)' : 'rgba(15,23,42,0.75)',
                    border: silverChairTriangulation
                      ? '1px solid rgba(251,191,36,0.75)'
                      : '1px solid rgba(255,255,255,0.12)',
                    cursor: silverChairDiagonalsOnly ? 'not-allowed' : 'pointer',
                    opacity: silverChairDiagonalsOnly ? 0.5 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label="Triangulate Silver Chair tiles"
                    data-testid="silver-chair-triangulate"
                    disabled={silverChairDiagonalsOnly}
                    checked={silverChairTriangulation}
                    onChange={event => {
                      setSilverChairTriangulation(event.target.checked);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fbbf24', margin: 0 }}
                  />
                  <span style={{ color: '#fef3c7', fontSize: 9, fontWeight: 800 }}>
                    TRIANGULATE TILE
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      3 triangles + parent-color L region
                    </span>
                  </span>
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 7px',
                    borderRadius: 4,
                    background: silverChairRecursiveLighten ? 'rgba(146,64,14,0.35)' : 'rgba(15,23,42,0.75)',
                    border: silverChairRecursiveLighten
                      ? '1px solid rgba(251,191,36,0.75)'
                      : '1px solid rgba(255,255,255,0.12)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label="Recursively lighten Silver Chair diagonals"
                    data-testid="silver-chair-recursive-lightening"
                    checked={silverChairRecursiveLighten}
                    onChange={event => {
                      setSilverChairRecursiveLighten(event.target.checked);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fbbf24', margin: 0 }}
                  />
                  <span style={{ color: '#fef3c7', fontSize: 9, fontWeight: 800 }}>
                    RECURSIVELY LIGHTEN DIAGONALS
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      20% toward white per level
                    </span>
                  </span>
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 7px',
                    borderRadius: 4,
                    background: silverChairOverlapDiagonals ? 'rgba(146,64,14,0.35)' : 'rgba(15,23,42,0.75)',
                    border: silverChairOverlapDiagonals
                      ? '1px solid rgba(251,191,36,0.75)'
                      : '1px solid rgba(255,255,255,0.12)',
                    cursor: silverChairDiagonalsOnly ? 'not-allowed' : 'pointer',
                    opacity: silverChairDiagonalsOnly ? 0.5 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label="Overlap Silver Chair diagonals"
                    data-testid="silver-chair-overlap-diagonals"
                    disabled={silverChairDiagonalsOnly}
                    checked={silverChairOverlapDiagonals}
                    onChange={event => {
                      setSilverChairOverlapDiagonals(event.target.checked);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fbbf24', margin: 0 }}
                  />
                  <span style={{ color: '#fef3c7', fontSize: 9, fontWeight: 800 }}>
                    OVERLAP DIAGONALS
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      All levels from L0 through L{silverChairGeneration}
                    </span>
                  </span>
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 7px',
                    borderRadius: 4,
                    background: silverChairRecursiveDepthWidth ? 'rgba(146,64,14,0.35)' : 'rgba(15,23,42,0.75)',
                    border: silverChairRecursiveDepthWidth
                      ? '1px solid rgba(251,191,36,0.75)'
                      : '1px solid rgba(255,255,255,0.12)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label="Use recursive depth-responsive Silver Chair diagonal width"
                    data-testid="silver-chair-depth-responsive-width"
                    checked={silverChairRecursiveDepthWidth}
                    onChange={event => {
                      setSilverChairRecursiveDepthWidth(event.target.checked);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fbbf24', margin: 0 }}
                  />
                  <span style={{ color: '#fef3c7', fontSize: 9, fontWeight: 800 }}>
                    DEPTH-RESPONSIVE WIDTH
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      12 px at L0 · 70% per level
                    </span>
                  </span>
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 7px',
                    borderRadius: 4,
                    background: silverChairDiagonalsOnly ? 'rgba(146,64,14,0.35)' : 'rgba(15,23,42,0.75)',
                    border: silverChairDiagonalsOnly
                      ? '1px solid rgba(251,191,36,0.75)'
                      : '1px solid rgba(255,255,255,0.12)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label="Show Silver Chair diagonals only"
                    data-testid="silver-chair-diagonals-only"
                    checked={silverChairDiagonalsOnly}
                    onChange={event => {
                      setSilverChairDiagonalsOnly(event.target.checked);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fbbf24', margin: 0 }}
                  />
                  <span style={{ color: '#fef3c7', fontSize: 9, fontWeight: 800 }}>
                    SHOW DIAGONALS ONLY
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      Crosshatch only · hides fills and tile borders
                    </span>
                  </span>
                </label>
                <span style={{ color: '#fcd34d', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  SUBDIVISION FOCUS · {silverChairFocusPath.length === 0
                    ? 'WHOLE PARENT'
                    : `L${silverChairFocusPath.length} · ${silverChairFocusPath.map(index => index + 1).join(' › ')}`}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    data-testid="silver-chair-focus-back"
                    disabled={silverChairFocusPath.length === 0}
                    onClick={() => {
                      setSilverChairFocusPath(path => path.slice(0, -1));
                      setSpectreZoom(1);
                      setSpectrePanX(0);
                      setSpectrePanY(0);
                    }}
                    style={{
                      ...btnBase,
                      flex: 1,
                      opacity: silverChairFocusPath.length === 0 ? 0.45 : 1,
                    }}
                  >
                    BACK OUT
                  </button>
                  <button
                    type="button"
                    data-testid="silver-chair-focus-reset"
                    onClick={() => {
                      setSilverChairFocusPath([]);
                      setSpectreZoom(1);
                      setSpectrePanX(0);
                      setSpectrePanY(0);
                    }}
                    style={{ ...btnBase, flex: 1 }}
                  >
                    WHOLE PARENT
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[0, 1, 2, 3].map(childIndex => {
                    const canFocusChild = silverChairFocusPath.length < silverChairGeneration;
                    return (
                      <button
                        key={childIndex}
                        type="button"
                        data-testid={`silver-chair-focus-child-${childIndex + 1}`}
                        disabled={!canFocusChild}
                        onClick={() => {
                          if (!canFocusChild) return;
                          setSilverChairFocusPath(path => [...path, childIndex]);
                          setSpectreZoom(1);
                          setSpectrePanX(0);
                          setSpectrePanY(0);
                        }}
                        style={{
                          ...btnBase,
                          flex: 1,
                          opacity: canFocusChild ? 1 : 0.45,
                          background: '#713f12',
                        }}
                      >
                        ZOOM CHILD {childIndex + 1}
                      </button>
                    );
                  })}
                </div>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                  Each chair recursively contains four same-type copies at scales √q, 1−q, q, and q³ᐟ², with q = √2−1. Choose a child to fit that existing recursive region to the full frame; use BACK OUT to inspect its parent.
                </span>
              </div>
            )}
            {spectreGeometryMode === 'twin-peaks' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                  padding: 8,
                  borderRadius: 5,
                  background: 'rgba(8,47,73,0.55)',
                  border: '1px solid rgba(56,189,248,0.38)',
                }}>
                  <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                    EXACT TRIANGULAR-GRID SEARCH
                  </span>
                  <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.4 }}>
                    Searches this Twin Peaks pentagon on a snapped triangular grid. Child scales vary in exact 1/8 steps; only complete, non-overlapping, area-verified divisions are shown.
                  </span>
                  <span style={{ color: '#cbd5e1', fontSize: 8, lineHeight: 1.35 }}>
                    Search runs on the main canvas. The moving outline is the test placement; fading outlines show recent trials. Green means the candidate fits inside the parent, not that the full split is proven.
                  </span>
                  <label style={{ color: '#e0f2fe', fontSize: 9, fontWeight: 700 }}>
                    TRIANGULAR GRID SPACING
                    <select
                      aria-label="Twin Peaks triangular grid spacing"
                      data-testid="twin-peaks-search-grid-resolution"
                      value={twinPeaksSearchGridResolution}
                      disabled={twinPeaksSearchStatus === 'searching'}
                      onChange={event => setTwinPeaksSearchGridResolution(event.target.value as 'coarse' | 'medium' | 'fine')}
                      style={{
                        display: 'block',
                        width: '100%',
                        marginTop: 4,
                        background: '#0f172a',
                        color: '#fff',
                        border: '1px solid rgba(125,211,252,0.4)',
                        borderRadius: 4,
                        padding: '6px 7px',
                        fontSize: 10,
                      }}
                    >
                      <option value="coarse">Coarse · 1/4 grid step</option>
                      <option value="medium">Medium · 1/8 grid step</option>
                      <option value="fine">Fine · 1/16 grid step</option>
                    </select>
                  </label>
                  <label style={{ color: '#e0f2fe', fontSize: 9, fontWeight: 700 }}>
                    NUMBER OF CHILD COPIES
                    <select
                      aria-label="Twin Peaks search child count"
                      data-testid="twin-peaks-search-child-count"
                      value={twinPeaksSearchChildCount}
                      disabled={twinPeaksSearchStatus === 'searching'}
                      onChange={event => setTwinPeaksSearchChildCount(Number(event.target.value))}
                      style={{
                        display: 'block',
                        width: '100%',
                        marginTop: 4,
                        background: '#0f172a',
                        color: '#fff',
                        border: '1px solid rgba(125,211,252,0.4)',
                        borderRadius: 4,
                        padding: '6px 7px',
                        fontSize: 10,
                      }}
                    >
                      {Array.from({ length: 19 }, (_, index) => index + 2).map(count => (
                        <option key={count} value={count}>{count}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    color: '#e0f2fe',
                    fontSize: 9,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}>
                    <input
                      type="checkbox"
                      aria-label="Allow mirrored Twin Peaks search placements"
                      data-testid="twin-peaks-search-mirroring"
                      checked={twinPeaksSearchAllowMirroring}
                      disabled={twinPeaksSearchStatus === 'searching'}
                      onChange={event => setTwinPeaksSearchAllowMirroring(event.target.checked)}
                    />
                    ALLOW MIRROR FLIPS
                  </label>
                  <div style={{ display: 'flex', gap: 5 }}>
                    {twinPeaksSearchStatus === 'searching' ? (
                      <button
                        type="button"
                        data-testid="twin-peaks-search-stop"
                        onClick={stopTwinPeaksGridSearch}
                        style={{ ...btnBase, flex: 1, background: '#7f1d1d', borderColor: '#ef4444' }}
                      >
                        STOP SEARCH
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="twin-peaks-search-run"
                        onClick={runTwinPeaksGridSearch}
                        style={{ ...btnBase, flex: 1, background: '#075985', borderColor: '#38bdf8' }}
                      >
                        SEARCH GRID
                      </button>
                    )}
                    {twinPeaksSearchResult && (
                      <button
                        type="button"
                        data-testid="twin-peaks-search-view-toggle"
                        onClick={() => setTwinPeaksSearchVisible(visible => !visible)}
                        style={{
                          ...btnBase,
                          flex: 1,
                          background: twinPeaksSearchVisible ? '#7c2d12' : '#1e293b',
                          borderColor: twinPeaksSearchVisible ? '#fb923c' : 'rgba(255,255,255,0.18)',
                        }}
                      >
                        {twinPeaksSearchVisible ? 'SOURCE RECURSION' : 'SHOW SEARCH FIT'}
                      </button>
                    )}
                  </div>
                  {twinPeaksSearchStatus === 'searching' && (
                    <span style={{ color: '#7dd3fc', fontSize: 9 }}>
                      {twinPeaksSearchVisualFrame?.phase === 'assemble'
                        ? 'Testing non-overlapping child groups'
                        : 'Scanning snapped candidate placements'}
                      {' '}· {twinPeaksSearchProgress.candidateCount.toLocaleString()} valid candidates · {twinPeaksSearchProgress.placementsTried.toLocaleString()} search steps
                    </span>
                  )}
                  {twinPeaksSearchStatus === 'found' && twinPeaksSearchResult && (
                    <span style={{ color: '#86efac', fontSize: 9, lineHeight: 1.4 }}>
                      {twinPeaksSearchResult.searchComplete
                        ? `Search finished: ${twinPeaksSearchResult.solutions.length} exact fit${twinPeaksSearchResult.solutions.length === 1 ? '' : 's'} found.`
                        : `Found ${twinPeaksSearchResult.solutions.length} exact fit${twinPeaksSearchResult.solutions.length === 1 ? '' : 's'} before the search limit; more may exist.`}
                      {' '}Showing solution {Math.min(twinPeaksSearchSolutionIndex + 1, twinPeaksSearchResult.solutions.length)} · {(twinPeaksSearchResult.solutions[
                        Math.min(twinPeaksSearchSolutionIndex, twinPeaksSearchResult.solutions.length - 1)
                      ] ?? twinPeaksSearchResult.children).length} children · scales {(twinPeaksSearchResult.solutions[
                        Math.min(twinPeaksSearchSolutionIndex, twinPeaksSearchResult.solutions.length - 1)
                      ] ?? twinPeaksSearchResult.children).map(child => `${child.scaleEighths}/8`).join(', ')} · {twinPeaksSearchResult.placementsTried.toLocaleString()} search steps · {twinPeaksSearchResult.mirroredSearch ? 'mirror flips allowed' : 'no mirror flips'}
                    </span>
                  )}
                  {twinPeaksSearchStatus === 'found' && twinPeaksSearchResult && twinPeaksSearchResult.solutions.length > 1 && (
                    <div
                      data-testid="twin-peaks-search-solution-picker"
                      style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                    >
                      <button
                        type="button"
                        aria-label="Previous exact search fit"
                        data-testid="twin-peaks-search-solution-previous"
                        disabled={twinPeaksSearchSolutionIndex <= 0}
                        onClick={() => setTwinPeaksSearchSolutionIndex(index => Math.max(0, index - 1))}
                        style={{ ...btnBase, flex: 1, opacity: twinPeaksSearchSolutionIndex <= 0 ? 0.45 : 1 }}
                      >
                        PREVIOUS FIT
                      </button>
                      <span style={{ color: '#e0f2fe', fontSize: 9, whiteSpace: 'nowrap' }}>
                        {Math.min(twinPeaksSearchSolutionIndex + 1, twinPeaksSearchResult.solutions.length)} / {twinPeaksSearchResult.solutions.length}
                      </span>
                      <button
                        type="button"
                        aria-label="Next exact search fit"
                        data-testid="twin-peaks-search-solution-next"
                        disabled={twinPeaksSearchSolutionIndex >= twinPeaksSearchResult.solutions.length - 1}
                        onClick={() => setTwinPeaksSearchSolutionIndex(index => Math.min(twinPeaksSearchResult.solutions.length - 1, index + 1))}
                        style={{ ...btnBase, flex: 1, opacity: twinPeaksSearchSolutionIndex >= twinPeaksSearchResult.solutions.length - 1 ? 0.45 : 1 }}
                      >
                        NEXT FIT
                      </button>
                    </div>
                  )}
                  {twinPeaksSearchStatus === 'found' && twinPeaksSearchResult && (
                    <label style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: '#e0f2fe',
                      fontSize: 9,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}>
                      <input
                        type="checkbox"
                        aria-label="Pair exact search result into a Twin Peaks parallelogram"
                        data-testid="twin-peaks-search-parallelogram"
                        checked={twinPeaksSearchPairAsParallelogram}
                        onChange={event => {
                          setTwinPeaksSearchPairAsParallelogram(event.target.checked);
                          registerInteraction();
                        }}
                      />
                      PAIR THIS FIT AS A PARALLELOGRAM
                      <span style={{ color: '#94a3b8', fontWeight: 500 }}>· rotated copy</span>
                    </label>
                  )}
                  {twinPeaksSearchStatus === 'not-found' && (
                    <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.4 }}>
                      No exact fit found in this 1/8-grid scale and rotation set. This does not rule out finer grids or other transformations.
                    </span>
                  )}
                  {twinPeaksSearchStatus === 'limit' && (
                    <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.4 }}>
                      Search reached its computation limit without proving a fit. No approximate placement is shown as a solution.
                    </span>
                  )}
                  {twinPeaksSearchStatus === 'error' && twinPeaksSearchError && (
                    <span role="alert" style={{ color: '#fca5a5', fontSize: 9 }}>{twinPeaksSearchError}</span>
                  )}
                </div>
                <span style={{ color: '#fdba74', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  RECURSION LEVEL · FIVE CHILDREN PER TILE
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {Array.from({ length: TWIN_PEAKS_GENERATION_MAX + 1 }, (_, level) => (
                    <button
                      key={level}
                      type="button"
                      data-testid={`twin-peaks-generation-${level}`}
                      onClick={() => {
                        setTwinPeaksSearchVisible(false);
                        setTwinPeaksGeneration(level);
                        registerInteraction();
                      }}
                      style={{
                        ...btnBase,
                        flex: 1,
                        padding: '7px 2px',
                        background: twinPeaksGeneration === level ? '#9a3412' : '#1e293b',
                        border: twinPeaksGeneration === level
                          ? '1px solid #fb923c'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      L{level}<br />
                      <span style={{ fontSize: 8, fontWeight: 500 }}>
                        {(TWIN_PEAKS_GENERATION_TILE_COUNTS[level] * (twinPeaksParallelogramMode ? 2 : 1)).toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '7px',
                  borderRadius: 4,
                  background: twinPeaksParallelogramMode ? 'rgba(154,52,18,0.32)' : 'rgba(15,23,42,0.75)',
                  border: twinPeaksParallelogramMode
                    ? '1px solid rgba(251,146,60,0.7)'
                    : '1px solid rgba(255,255,255,0.12)',
                  cursor: 'pointer',
                }}>
                  <input
                    type="checkbox"
                    aria-label="Pair Twin Peaks into a parallelogram"
                    data-testid="twin-peaks-parallelogram"
                    checked={twinPeaksParallelogramMode}
                    onChange={event => {
                      const enabled = event.target.checked;
                      setTwinPeaksSearchVisible(false);
                      setTwinPeaksParallelogramMode(enabled);
                      if (enabled) setTwinPeaksGeneration(TWIN_PEAKS_PARALLELOGRAM_DEFAULT_GENERATION);
                      setSpectreZoom(1);
                      setSpectrePanX(0);
                      setSpectrePanY(0);
                      registerInteraction();
                    }}
                    style={{ accentColor: '#fb923c', margin: 0 }}
                  />
                  <span style={{ color: '#ffedd5', fontSize: 9, fontWeight: 800 }}>
                    PAIR AS PARALLELOGRAM
                    <span style={{ display: 'block', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                      Adds a 180°-rotated copy · starts at L4
                    </span>
                  </span>
                </label>
                <span style={{ color: '#fdba74', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  TWIN PEAKS COLORING
                </span>
                <select
                  aria-label="Twin Peaks palette"
                  data-testid="twin-peaks-palette"
                  value={twinPeaksPaletteName}
                  onChange={event => setTwinPeaksPaletteName(event.target.value as TwinPeaksPaletteName)}
                  style={{
                    width: '100%',
                    background: '#1e293b',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: 4,
                    padding: '6px 7px',
                    fontSize: 10,
                  }}
                >
                  {TWIN_PEAKS_PALETTE_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {twinPeaksPaletteColors[twinPeaksPaletteName].map((color, index) => (
                    <input
                      key={`${twinPeaksPaletteName}-${index}`}
                      type="color"
                      value={color}
                      title={
                        twinPeaksPaletteName === 'ancestry'
                          ? index === 0 ? 'Parent color' : `Child role ${index}`
                          : `Color ${index + 1}`
                      }
                      aria-label={
                        twinPeaksPaletteName === 'ancestry'
                          ? index === 0 ? 'Twin Peaks parent color' : `Twin Peaks child role ${index} color`
                          : `Twin Peaks palette color ${index + 1}`
                      }
                      data-testid={`twin-peaks-palette-color-${index}`}
                      onChange={event => {
                        const nextColor = event.target.value;
                        setTwinPeaksPaletteColors(previous => ({
                          ...previous,
                          [twinPeaksPaletteName]: previous[twinPeaksPaletteName].map((value, colorIndex) =>
                            colorIndex === index ? nextColor : value,
                          ),
                        }));
                      }}
                      style={{
                        width: 28,
                        height: 25,
                        padding: 1,
                        border: '1px solid rgba(255,255,255,0.25)',
                        borderRadius: 4,
                        background: '#1e293b',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                  {twinPeaksPaletteName === 'fiveColor'
                    ? 'Tiles sharing any length of edge receive different colors. All five swatches are used from L1 onward.'
                    : twinPeaksPaletteName === 'ancestry'
                      ? 'The parent swatch flows down each branch and blends with the selected child-role color at every recursion.'
                      : 'Warm colors identify the larger peak copies; cool colors mark the smaller bridge pieces. Deeper levels shift tint to reveal depth.'}
                </span>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                  {twinPeaksParallelogramMode
                    ? 'The two parent pentagons share a length-8 edge and make an exact parallelogram. L6 shows the full 31,250-tile subdivision.'
                    : 'L0 is the complete parent. Each level replaces every tile with five smaller copies.'}
                  The outline, palette, camera, vertex rings, and export settings are shared with Heisenberg.
                </span>
              </div>
            )}
            {penroseMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CHOOSE PENROSE GENERATION
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {Array.from({ length: PENROSE_GENERATION_MAX + 1 }, (_, level) => (
                    <button
                      key={level}
                      data-testid={`danzer-level-${level}`}
                      onClick={() => {
                        setPenroseGeneration(level);
                        setDiskPackingForceDisplay(level >= 6);
                        resetSpectreView();
                      }}
                      style={{
                        ...btnBase,
                        padding: '7px 2px',
                        background: penroseGeneration === level ? '#0f766e' : '#1e293b',
                        border: penroseGeneration === level
                          ? '1px solid #2dd4bf'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      L{level}<br />
                      <span style={{ fontSize: 8, fontWeight: 500 }}>
                        {PENROSE_GENERATION_TILE_COUNTS[level].toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <span style={{ color: '#94a3b8', fontSize: 9 }}>
                  Pre-baked fivefold positions. Selecting a level fits it immediately; thick and thin rhombi remain separate tile types.
                </span>
                <button
                  type="button"
                  onClick={sendPenroseToDiskPacking}
                  style={{ ...btnBase, background: '#075985', borderColor: '#38bdf8', color: '#e0f2fe' }}
                >
                  SEND VERTICES + CENTERS TO DISC PACKING
                </button>
              </div>
            )}
            {diskPackingMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  DISC PACKING SOURCE
                </span>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                  {diskPackingSourceLabel} transfers vertices and tile centers through the shared source adapter. Camera, HDTV framing, blend modes, underlay, rings, and export stay synchronized.
                </span>
                <span style={{
                  color: diskPackingSource === 'danzer' ? '#c4b5fd' : '#bae6fd',
                  fontSize: 9,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  padding: '6px 7px',
                  border: `1px solid ${diskPackingSource === 'danzer' ? 'rgba(167,139,250,0.55)' : 'rgba(56,189,248,0.55)'}`,
                  borderRadius: 4,
                  background: diskPackingSource === 'danzer' ? 'rgba(91,33,182,0.28)' : 'rgba(7,89,133,0.28)',
                }}>
                  ACTIVE SOURCE · {diskPackingSourceLabel}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 0', borderTop: '1px solid rgba(125,211,252,0.18)', borderBottom: '1px solid rgba(125,211,252,0.18)' }}>
                  <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                    {diskPackingSourceLabel} TRANSFER LEVEL · L{diskPackingGeneration}
                  </span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    {Array.from({ length: diskPackingGenerationMax + 1 }, (_, level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => {
                          if (diskPackingSource === 'danzer') setDanzerGeneration(level);
                          else setPenroseGeneration(level);
                          const forceDisplay = diskPackingSource === 'penrose' && level >= 6;
                          setDiskPackingSnapshot(null);
                          setDiskPackingForceDisplay(forceDisplay);
                          rebuildDiskPackingSnapshot({
                            source: diskPackingSource,
                            generation: level,
                            forceDisplay,
                          });
                          setSpectreZoom(1);
                          setSpectrePanX(0);
                          setSpectrePanY(0);
                        }}
                        style={{
                          ...btnBase,
                          padding: '6px 2px',
                          background: diskPackingGeneration === level
                            ? diskPackingSource === 'danzer' ? '#5b21b6' : '#0369a1'
                            : '#1e293b',
                          border: diskPackingGeneration === level
                            ? `1px solid ${diskPackingSource === 'danzer' ? '#a78bfa' : '#38bdf8'}`
                            : '1px solid rgba(255,255,255,0.15)',
                        }}
                      >
                        L{level}<br />
                        <span style={{ fontSize: 8, fontWeight: 500 }}>
                          {diskPackingGenerationCounts[level].toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                  <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     Selecting a level rebuilds the snapshot immediately. The current palette is copied into the anchor disc colors on transfer.
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 0', borderTop: '1px solid rgba(125,211,252,0.18)', borderBottom: '1px solid rgba(125,211,252,0.18)' }}>
                  <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                    DISC PACKING COLORS
                  </span>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                    <span>Background</span>
                    <input
                      type="color"
                      value={spectreBackgroundColor}
                      aria-label="Disc Packing background color"
                      onChange={event => setSpectreBackgroundColor(event.target.value)}
                      style={{ width: 42, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b', cursor: 'pointer' }}
                    />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                    <span>Line</span>
                    <input
                      type="color"
                      value={spectreLineColor}
                      aria-label="Disc Packing line color"
                      onChange={event => setSpectreLineColor(event.target.value)}
                      style={{ width: 42, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b', cursor: 'pointer' }}
                    />
                  </label>
                </div>
                 <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 0', borderTop: '1px solid rgba(125,211,252,0.18)', borderBottom: '1px solid rgba(125,211,252,0.18)' }}>
                   <span style={{ color: '#facc15', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                     UNIVERSAL VISUAL BLEND
                   </span>
                   <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                     <span>Blend mode</span>
                     <select
                       value={diskPackingBlendMode}
                       aria-label="Disc Packing universal blend mode"
                       onChange={event => setDiskPackingBlendMode(event.target.value as DiskPackingBlendMode)}
                       style={{
                         maxWidth: 142,
                         background: '#0f172a',
                         color: '#f8fafc',
                          border: `1px solid ${
                            DISK_PACKING_XRAY_LIKE_MODES.some(mode => mode.value === diskPackingBlendMode)
                              ? 'rgba(251,146,60,0.85)'
                              : 'rgba(250,204,21,0.45)'
                          }`,
                         borderRadius: 3,
                         padding: '3px 4px',
                         fontSize: 10,
                       }}
                     >
                        <optgroup label="X-RAY-LIKE / NEGATIVE">
                          <option value="x-ray">X-Ray · 50% interact</option>
                          <option value="difference">Difference · strong negative</option>
                          <option value="exclusion">Exclusion · soft negative</option>
                          <option value="invert">Invert · negative mask</option>
                          <option value="xor">XOR · cutout edges</option>
                        </optgroup>
                        <optgroup label="LIGHT / DARK MIXES">
                          <option value="source-over">Normal</option>
                          <option value="multiply">Multiply</option>
                          <option value="screen">Screen</option>
                          <option value="lighter">Additive</option>
                          <option value="darken">Darken</option>
                          <option value="lighten">Lighten</option>
                          <option value="overlay">Overlay</option>
                          <option value="hard-light">Hard light</option>
                          <option value="soft-light">Soft light</option>
                          <option value="color-dodge">Color dodge</option>
                          <option value="color-burn">Color burn</option>
                        </optgroup>
                        <optgroup label="SOURCE / DESTINATION">
                          <option value="source-in">Source in</option>
                          <option value="source-out">Source out</option>
                          <option value="source-atop">Source atop</option>
                          <option value="destination-over">Destination over</option>
                          <option value="destination-in">Destination in</option>
                          <option value="destination-out">Destination out</option>
                          <option value="destination-atop">Destination atop</option>
                          <option value="copy">Copy</option>
                        </optgroup>
                        <optgroup label="COLOR TRANSFER">
                          <option value="hue">Hue</option>
                          <option value="saturation">Saturation</option>
                          <option value="color">Color</option>
                          <option value="luminosity">Luminosity</option>
                        </optgroup>
                     </select>
                   </label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ color: '#fb923c', fontSize: 8, fontWeight: 800, letterSpacing: '0.05em' }}>
                        MOST X-RAY-LIKE
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                        {DISK_PACKING_XRAY_LIKE_MODES.map(mode => {
                          const selected = diskPackingBlendMode === mode.value;
                          return (
                            <button
                              key={mode.value}
                              type="button"
                              title={mode.description}
                              onClick={() => setDiskPackingBlendMode(mode.value)}
                              style={{
                                border: `1px solid ${selected ? '#fb923c' : 'rgba(251,146,60,0.35)'}`,
                                borderRadius: 3,
                                padding: '3px 5px',
                                background: selected ? 'rgba(124,45,18,0.72)' : 'rgba(124,45,18,0.2)',
                                color: selected ? '#ffedd5' : '#fdba74',
                                fontSize: 8,
                                fontWeight: selected ? 800 : 600,
                                cursor: 'pointer',
                              }}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                      <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.25 }}>
                        Difference is the strongest negative; Exclusion is a softer version. Multiply darkens instead of inverting.
                      </span>
                    </div>
                   <label style={labelStyle}>
                     <span>Capacity opacity: <b>{Math.round(diskPackingCapacityOpacity * 100)}%</b></span>
                     <input
                       type="range"
                       min="0.02"
                       max="1"
                       step="0.01"
                       value={diskPackingCapacityOpacity}
                       style={sliderStyle}
                       onChange={event => setDiskPackingCapacityOpacity(parseFloat(event.target.value))}
                     />
                   </label>
                   <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     One blend operation applies to vertices, centers, source rings, boundary, and labels together.
                   </span>
                 </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 0', borderTop: '1px solid rgba(125,211,252,0.18)', borderBottom: '1px solid rgba(125,211,252,0.18)' }}>
                  <span style={{ color: '#7dd3fc', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                    DISC GROUP STYLING
                  </span>
                   <span style={{ color: '#facc15', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                     CENTER SIZING BASIS
                   </span>
                   <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                     <button
                       type="button"
                       onClick={() => setDiskPackingHierarchySizingMode('edge-fit')}
                       style={{
                         ...btnBase,
                         background: diskPackingHierarchySizingMode === 'edge-fit' ? '#0f766e' : '#1e293b',
                         borderColor: diskPackingHierarchySizingMode === 'edge-fit' ? '#2dd4bf' : 'rgba(255,255,255,0.15)',
                         color: diskPackingHierarchySizingMode === 'edge-fit' ? '#ccfbf1' : '#94a3b8',
                       }}
                     >
                       TRIANGLE FIT
                     </button>
                     <button
                       type="button"
                       onClick={() => setDiskPackingHierarchySizingMode('edge-scale')}
                       style={{
                         ...btnBase,
                         background: diskPackingHierarchySizingMode === 'edge-scale' ? '#334155' : '#1e293b',
                         borderColor: diskPackingHierarchySizingMode === 'edge-scale' ? '#94a3b8' : 'rgba(255,255,255,0.15)',
                         color: diskPackingHierarchySizingMode === 'edge-scale' ? '#f8fafc' : '#94a3b8',
                       }}
                     >
                       EDGE SCALE
                     </button>
                   </div>
                   <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     Triangle Fit grows each center only to its own nearest-edge clearance. Edge Scale uses the previous relative-size behavior.
                   </span>
                   {diskPackingSource === 'danzer' && (
                     <>
                       <span style={{ color: '#c4b5fd', fontSize: 9, lineHeight: 1.3 }}>
                          Hierarchy is a separate geometry layer. It reveals every available simpler Danzer level—parent, grandparent, and higher—with one center disc per triangle, independent of the active palette.
                       </span>
                        <button
                          type="button"
                          aria-pressed={diskPackingShowHierarchy}
                          onClick={() => setDiskPackingShowHierarchy(value => !value)}
                          style={{
                            ...btnBase,
                            background: diskPackingShowHierarchy ? '#5b21b6' : '#1e293b',
                            borderColor: diskPackingShowHierarchy ? '#a78bfa' : 'rgba(255,255,255,0.15)',
                            color: diskPackingShowHierarchy ? '#ede9fe' : '#94a3b8',
                            fontWeight: 800,
                          }}
                        >
                          HIERARCHY {diskPackingShowHierarchy ? 'ON' : 'OFF'}
                        </button>
                       <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                         <button
                           type="button"
                           onClick={() => setDiskPackingRecursiveSizing(false)}
                           style={{
                             ...btnBase,
                             background: !diskPackingRecursiveSizing ? '#334155' : '#1e293b',
                             borderColor: !diskPackingRecursiveSizing ? '#94a3b8' : 'rgba(255,255,255,0.15)',
                             color: !diskPackingRecursiveSizing ? '#f8fafc' : '#94a3b8',
                           }}
                         >
                           UNIFORM SIZE
                         </button>
                         <button
                           type="button"
                           onClick={() => setDiskPackingRecursiveSizing(true)}
                           style={{
                             ...btnBase,
                             background: diskPackingRecursiveSizing ? '#5b21b6' : '#1e293b',
                             borderColor: diskPackingRecursiveSizing ? '#a78bfa' : 'rgba(255,255,255,0.15)',
                             color: diskPackingRecursiveSizing ? '#ede9fe' : '#94a3b8',
                           }}
                         >
                           RECURSIVE SIZE
                         </button>
                       </div>
                     </>
                   )}
                   <label style={labelStyle}>
                     <span>Overall disc size: <b>{diskPackingOverallSize.toFixed(2)}×</b></span>
                     <input
                       type="range"
                       min="0.1"
                       max="24"
                       step="0.1"
                       value={diskPackingOverallSize}
                       style={sliderStyle}
                       onChange={event => setDiskPackingOverallSize(parseFloat(event.target.value))}
                     />
                   </label>
                   {diskPackingSource === 'danzer' && (
                     <>
                       <label style={{ ...labelStyle, opacity: diskPackingRecursiveSizing ? 1 : 0.5 }}>
                         <span>Hierarchy distribution: <b>{diskPackingHierarchyCurve.toFixed(2)}</b></span>
                         <input
                           type="range"
                           min="0.15"
                           max="2.5"
                           step="0.05"
                           value={diskPackingHierarchyCurve}
                           disabled={!diskPackingRecursiveSizing}
                           style={sliderStyle}
                           onChange={event => setDiskPackingHierarchyCurve(parseFloat(event.target.value))}
                         />
                       </label>
                       <label style={{ ...labelStyle, opacity: diskPackingRecursiveSizing ? 1 : 0.5 }}>
                         <span>Fine-size floor: <b>{Math.round(diskPackingHierarchyFloor * 100)}%</b></span>
                         <input
                           type="range"
                           min="0.02"
                           max="0.5"
                           step="0.01"
                           value={diskPackingHierarchyFloor}
                           disabled={!diskPackingRecursiveSizing}
                           style={sliderStyle}
                           onChange={event => setDiskPackingHierarchyFloor(parseFloat(event.target.value))}
                         />
                       </label>
                          <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                          Overall size moves every level together. Recursive Size controls the center scale progression when Hierarchy is on; the floor keeps the smallest anchors visible.
                       </span>
                     </>
                   )}
                  <label style={labelStyle}>
                     <span>Vertex diameter ratio: <b>{diskPackingVertexDiameter.toFixed(2)}×</b></span>
                    <input
                      type="range"
                       min="0.1"
                       max="4"
                       step="0.05"
                      value={diskPackingVertexDiameter}
                      style={sliderStyle}
                      onChange={event => setDiskPackingVertexDiameter(parseFloat(event.target.value))}
                    />
                  </label>
                  <label style={labelStyle}>
                     <span>Center diameter ratio: <b>{diskPackingCenterDiameter.toFixed(2)}×</b></span>
                    <input
                      type="range"
                      min="0.1"
                       max="4"
                      step="0.05"
                      value={diskPackingCenterDiameter}
                      style={sliderStyle}
                      onChange={event => setDiskPackingCenterDiameter(parseFloat(event.target.value))}
                    />
                  </label>
                  <label style={labelStyle}>
                    <span>Vertex outline: <b>{diskPackingVertexOutlineWidth.toFixed(1)} px</b></span>
                    <input
                      type="range"
                      min="0"
                      max="6"
                      step="0.1"
                      value={diskPackingVertexOutlineWidth}
                      style={sliderStyle}
                      onChange={event => setDiskPackingVertexOutlineWidth(parseFloat(event.target.value))}
                    />
                  </label>
                  <label style={labelStyle}>
                    <span>Center outline: <b>{diskPackingCenterOutlineWidth.toFixed(1)} px</b></span>
                    <input
                      type="range"
                      min="0"
                      max="6"
                      step="0.1"
                      value={diskPackingCenterOutlineWidth}
                      style={sliderStyle}
                      onChange={event => setDiskPackingCenterOutlineWidth(parseFloat(event.target.value))}
                    />
                  </label>
                  <label style={labelStyle}>
                    <span>Source ring width: <b>{diskPackingSourceRingWidth.toFixed(1)} px</b></span>
                    <input
                      type="range"
                      min="0"
                      max="51"
                      step="0.1"
                      value={diskPackingSourceRingWidth}
                      style={sliderStyle}
                      onChange={event => setDiskPackingSourceRingWidth(parseFloat(event.target.value))}
                    />
                  </label>
                   <label style={labelStyle}>
                      <span>Source ring diameter ratio: <b>{diskPackingSourceRingDiameter.toFixed(2)}×</b></span>
                     <input
                       type="range"
                       min="0.1"
                        max="4"
                        step="0.05"
                       value={diskPackingSourceRingDiameter}
                       style={sliderStyle}
                       onChange={event => setDiskPackingSourceRingDiameter(parseFloat(event.target.value))}
                     />
                   </label>
                   <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                     <label style={{ ...labelStyle, alignItems: 'center', flex: 1 }}>
                       <span>Source ring color</span>
                       <input
                         type="color"
                         value={diskPackingSourceRingColor}
                         aria-label="Disc Packing source ring color"
                         onChange={event => setDiskPackingSourceRingColor(event.target.value)}
                         style={{ width: 42, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b', cursor: 'pointer' }}
                       />
                     </label>
                     <button
                       type="button"
                       aria-pressed={diskPackingBringSourceRingsForward}
                       title="Draw source rings after all Disc Packing visuals with normal source-over compositing"
                       onClick={() => setDiskPackingBringSourceRingsForward(value => !value)}
                       style={{
                         ...btnBase,
                         flex: '0 0 auto',
                         padding: '4px 6px',
                         background: diskPackingBringSourceRingsForward ? '#075985' : '#1e293b',
                         borderColor: diskPackingBringSourceRingsForward ? '#38bdf8' : 'rgba(255,255,255,0.15)',
                         color: diskPackingBringSourceRingsForward ? '#e0f2fe' : '#94a3b8',
                         fontSize: 8,
                         lineHeight: 1.15,
                         textAlign: 'left',
                       }}
                     >
                       BRING FORWARD<br />PRINT NORMAL {diskPackingBringSourceRingsForward ? 'ON' : 'OFF'}
                     </button>
                   </div>
                  <label style={labelStyle}>
                    <span>Cluster boundary: <b>{diskPackingBoundaryWidth.toFixed(1)} px</b></span>
                    <input
                      type="range"
                      min="0"
                      max="6"
                      step="0.1"
                      value={diskPackingBoundaryWidth}
                      style={sliderStyle}
                      onChange={event => setDiskPackingBoundaryWidth(parseFloat(event.target.value))}
                    />
                  </label>
                  <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     Source rings mark the original source-tile footprint around each tile center; they are separate from center discs, outlines, and the cluster boundary. The same ring renderer can use Danzer or Spectre tile-center metadata.
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const includeVertices = !diskPackingIncludeVertices;
                      setDiskPackingIncludeVertices(includeVertices);
                        rebuildDiskPackingSnapshot({
                          includeVertices,
                          includeCenters: diskPackingIncludeCenters,
                        });
                    }}
                    style={{
                      ...btnBase,
                      background: diskPackingIncludeVertices ? '#0369a1' : '#1e293b',
                      borderColor: diskPackingIncludeVertices ? '#38bdf8' : 'rgba(255,255,255,0.15)',
                    }}
                  >
                    VERTICES {diskPackingIncludeVertices ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const includeCenters = !diskPackingIncludeCenters;
                      setDiskPackingIncludeCenters(includeCenters);
                        rebuildDiskPackingSnapshot({
                          includeVertices: diskPackingIncludeVertices,
                          includeCenters,
                        });
                    }}
                    style={{
                      ...btnBase,
                      background: diskPackingIncludeCenters ? '#92400e' : '#1e293b',
                      borderColor: diskPackingIncludeCenters ? '#fbbf24' : 'rgba(255,255,255,0.15)',
                    }}
                  >
                    CENTERS {diskPackingIncludeCenters ? 'ON' : 'OFF'}
                  </button>
                </div>
                 <span
                   style={{
                     color: diskPackingCalculating
                       ? '#facc15'
                       : diskPackingForceDisplay
                         ? '#4ade80'
                         : '#7dd3fc',
                     fontSize: 9,
                     fontWeight: 800,
                   }}
                 >
                    {diskPackingCalculating
                     ? 'CALCULATING… FULL TRANSFER'
                      : !diskPackingIncludeVertices && !diskPackingIncludeCenters
                        ? 'NO DISC GROUPS SELECTED · DISC LAYER HIDDEN'
                         : diskPackingSnapshot && !diskPackingCapApplies && !diskPackingSnapshot.truncated
                           ? `L${diskPackingSnapshot.generation} FULL TRANSFER · AUTOMATIC`
                          : diskPackingForceDisplay
                            ? 'FULL TRANSFER · CAP DISABLED'
                        : !diskPackingCapApplies
                          ? `FULL TRANSFER · L${diskPackingGeneration} HAS NO DISPLAY CAP`
                          : `L${diskPackingGeneration} PER-GROUP DISPLAY CAP · ${diskPackingCap.toLocaleString()}`}
                 </span>
                 {diskPackingError && (
                   <span style={{ color: '#fca5a5', fontSize: 9, lineHeight: 1.3 }}>
                     {diskPackingError}
                   </span>
                 )}
                  <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     Vertices and centers control the terminal layer. Hierarchy adds parent center discs only, and source rings follow the center toggle.
                  </span>
                <input
                  type="range"
                  min={32}
                   max={DISK_PACKING_EXTREME_CAP}
                   step={1}
                   value={Math.min(DISK_PACKING_EXTREME_CAP, diskPackingCap)}
                    disabled={diskPackingCalculating || !diskPackingCapApplies}
                  aria-label={`${diskPackingSourceLabel} per-group display cap`}
                   title={`${diskPackingSourceLabel} per-group display cap. Drag freely; the snapshot rebuilds after the drag pauses or ends.`}
                  onChange={event => {
                    const cap = parseInt(event.target.value, 10);
                      diskPackingCapDraftRef.current = cap;
                      setDiskPackingCap(cap);
                      setDiskPackingForceDisplay(false);
                      scheduleDiskPackingCapCommit();
                  }}
                   onPointerUp={commitDiskPackingCap}
                   onTouchEnd={commitDiskPackingCap}
                   onKeyUp={commitDiskPackingCap}
                   onBlur={commitDiskPackingCap}
                  style={sliderStyle}
                />
                 <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                   Intermediate cap: 32–4,096 anchors per group. The thumb moves continuously; rebuilding is delayed until the drag pauses or ends.
                 </span>
                 {diskPackingSnapshot?.truncated && !diskPackingForceDisplay && (
                   <button
                     type="button"
                     onClick={() => {
                       setDiskPackingForceDisplay(true);
                       rebuildDiskPackingSnapshot({ forceDisplay: true });
                     }}
                     disabled={diskPackingCalculating}
                     style={{
                       ...btnBase,
                       background: diskPackingCalculating ? '#854d0e' : '#a16207',
                       borderColor: '#facc15',
                       color: '#fef9c3',
                       fontWeight: 900,
                       boxShadow: '0 0 0 1px rgba(250,204,21,0.28), 0 0 14px rgba(250,204,21,0.18)',
                       opacity: diskPackingCalculating ? 0.72 : 1,
                     }}
                   >
                      {diskPackingCalculating ? 'CALCULATING…' : '⚡ FULL TRANSFER'}
                   </button>
                 )}
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                     onClick={diskPackingSource === 'danzer' ? sendDanzerToDiskPacking : sendPenroseToDiskPacking}
                    style={{ ...btnBase, flex: 1, background: '#075985', borderColor: '#38bdf8', color: '#e0f2fe' }}
                  >
                     REFRESH FROM {diskPackingSourceLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiskPackingSnapshot(null)}
                    disabled={!diskPackingSnapshot}
                    style={{ ...btnBase, background: '#1e293b', color: '#94a3b8', opacity: diskPackingSnapshot ? 1 : 0.45 }}
                  >
                    CLEAR
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  <button
                    type="button"
                    onClick={() => setDiskPackingShowSourceGeometry(value => !value)}
                    style={{ ...btnBase, background: diskPackingShowSourceGeometry ? '#334155' : '#1e293b' }}
                  >
                    SOURCE RINGS {diskPackingShowSourceGeometry ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiskPackingShowLabels(value => !value)}
                    style={{ ...btnBase, background: diskPackingShowLabels ? '#334155' : '#1e293b' }}
                  >
                    LABELS {diskPackingShowLabels ? 'ON' : 'OFF'}
                  </button>
                </div>
                 <button
                   type="button"
                    onClick={() => setDiskPackingShowSourceUnderlay(value => !value)}
                   style={{
                     ...btnBase,
                      background: diskPackingShowSourceUnderlay ? '#7c2d12' : '#1e293b',
                      borderColor: diskPackingShowSourceUnderlay ? '#fb923c' : 'rgba(255,255,255,0.15)',
                      color: diskPackingShowSourceUnderlay ? '#ffedd5' : '#cbd5e1',
                   }}
                 >
                    SOURCE UNDERLAY {diskPackingShowSourceUnderlay ? 'ON' : 'OFF'}
                 </button>
                 <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                     SOURCE UNDERLAY places the {diskPackingSourceLabel} tiles underneath Disc Packing on the same canvas. The selected blend mode controls how Disc Packing combines with it, and both layers are included in the saved JPEG.
                 </span>
                  <span
                    role="status"
                    style={{
                       color: diskPackingCalculating
                         ? '#facc15'
                         : diskPackingSnapshot?.truncated
                           ? '#fbbf24'
                           : '#94a3b8',
                      fontSize: 9,
                      lineHeight: 1.35,
                       padding: diskPackingCalculating || diskPackingSnapshot?.truncated ? '5px 6px' : undefined,
                       border: diskPackingCalculating
                         ? '1px solid rgba(250,204,21,0.55)'
                         : diskPackingSnapshot?.truncated
                           ? '1px solid rgba(251,191,36,0.45)'
                           : undefined,
                       borderRadius: diskPackingCalculating || diskPackingSnapshot?.truncated ? 4 : undefined,
                       background: diskPackingCalculating
                         ? 'rgba(133,77,14,0.3)'
                         : diskPackingSnapshot?.truncated
                           ? 'rgba(120,53,15,0.22)'
                           : undefined,
                    }}
                  >
                   {diskPackingCalculating
                      ? `CALCULATING… building the ${diskPackingSourceLabel.toLowerCase()} transfer. The canvas will update when complete.`
                     : diskPackingSnapshot
                    ? `${diskPackingSnapshot.anchors.length.toLocaleString()} shown · ${diskPackingSnapshot.totalAnchorCount.toLocaleString()} available · ${diskPackingSnapshot.anchors.filter(anchor => anchor.kind === 'vertex').length.toLocaleString()}/${diskPackingSnapshot.totalVertexCount.toLocaleString()} vertices · ${diskPackingSnapshot.anchors.filter(anchor => anchor.kind === 'tile-center').length.toLocaleString()}/${diskPackingSnapshot.totalCenterCount.toLocaleString()} centers · ${diskPackingSnapshot.truncated ? `DISPLAY CAPPED · L${diskPackingSnapshot.generation} per-group cap applied` : 'FULL TRANSFER · nothing omitted'}`
                     : `No source snapshot yet. Press REFRESH FROM ${diskPackingSourceLabel} or use the transfer button in ${diskPackingSourceLabel.toLowerCase()} mode.`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDiskPackingMode(false);
                    setPenroseMode(diskPackingSource !== 'danzer');
                    setDanzerMode(diskPackingSource === 'danzer');
                    setSphinxMode(false);
                    setSpectreMode(true);
                    if (diskPackingSource !== 'danzer') resetSpectreView();
                  }}
                  style={{ ...btnBase, background: '#1e293b', color: '#cbd5e1' }}
                >
                  RETURN TO {diskPackingSource === 'danzer' ? 'DANZER' : 'PENROSE'}
                </button>
              </div>
            )}
            {danzerMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CHOOSE DANZER INFLATION LEVEL
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {Array.from({ length: DANZER_GENERATION_MAX + 1 }, (_, level) => (
                    <button
                      key={level}
                      onClick={() => {
                        setDanzerGeneration(level);
                        resetSpectreView();
                      }}
                      style={{
                        ...btnBase,
                        padding: '7px 2px',
                        background: danzerGeneration === level ? '#7c3aed' : '#1e293b',
                        border: danzerGeneration === level
                          ? '1px solid #a78bfa'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      L{level}<br />
                      <span style={{ fontSize: 8, fontWeight: 500 }}>
                        {DANZER_GENERATION_TILE_COUNTS[level].toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <span style={{ color: '#c4b5fd', fontSize: 9, lineHeight: 1.3 }}>
                  Exact T0/T1/T2 substitution. Each level keeps the same outer supertile frame while revealing the next inflation layer.
                </span>
                <button
                  type="button"
                  onClick={sendDanzerToDiskPacking}
                  style={{ ...btnBase, background: '#5b21b6', borderColor: '#a78bfa', color: '#ede9fe' }}
                >
                  SEND DANZER VERTICES + CENTERS TO DISC PACKING
                </button>
                <div style={{ borderTop: '1px solid rgba(196,181,253,0.2)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input
                    ref={danzerImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleDanzerImageUpload}
                    style={{ display: 'none' }}
                    data-testid="input-danzer-image"
                  />
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => danzerImageInputRef.current?.click()}
                      style={{ ...btnBase, flex: 1, background: '#312e81', borderColor: '#818cf8', color: '#e0e7ff' }}
                    >
                      IMPORT PHOTO
                    </button>
                    <button
                      type="button"
                      onClick={clearDanzerImage}
                      disabled={!danzerImageSource}
                      style={{ ...btnBase, background: '#1e293b', color: '#94a3b8', opacity: danzerImageSource ? 1 : 0.45 }}
                    >
                      CLEAR
                    </button>
                  </div>
                  <span style={{ color: danzerImageInfo ? '#a5b4fc' : '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                    {danzerImageLoading
                      ? 'Decoding image…'
                      : danzerImageError
                        ? danzerImageError
                        : danzerImageInfo
                      ? `${danzerImageInfo.name} · ${danzerImageInfo.width}×${danzerImageInfo.height} · image fills the viewport`
                      : 'Camera-roll image is optional. JPEG, PNG, and HEIC are supported.'}
                  </span>
                  {danzerImageSource && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDanzerImagePaletteOverlay(value => !value)}
                        style={{
                          ...btnBase,
                          width: '100%',
                          background: danzerImagePaletteOverlay ? '#7c3aed' : '#1e293b',
                          borderColor: danzerImagePaletteOverlay ? '#a78bfa' : 'rgba(255,255,255,0.15)',
                          color: danzerImagePaletteOverlay ? '#f5f3ff' : '#cbd5e1',
                        }}
                      >
                        PALETTE OPACITY · {danzerImagePaletteOverlay ? 'ON' : 'OFF'}
                      </button>
                      <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                        PALETTE OVERLAY STRENGTH · {Math.round(danzerImagePaletteOverlayOpacity * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={danzerImagePaletteOverlayOpacity}
                        onChange={event => setDanzerImagePaletteOverlayOpacity(parseFloat(event.target.value))}
                        style={{ ...sliderStyle, opacity: danzerImagePaletteOverlay ? 1 : 0.55 }}
                      />
                      <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                        Separate from the global palette setting: this controls only the selected palette over the imported image.
                      </span>
                      <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                        DANZER UV TRANSFORM · {Math.round(danzerImageWarpAmount * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={danzerImageWarpAmount}
                        onChange={event => setDanzerImageWarpAmount(parseFloat(event.target.value))}
                        style={sliderStyle}
                      />
                      <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.3 }}>
                        Every triangle keeps its own sevenfold orientation and hand; this controls how strongly those local UV reflections reshape the photo. When palette opacity is on, the selected palette tints each triangle using the existing palette-opacity setting.
                      </span>
                    </>
                  )}
                </div>
                {(spectrePaletteMode === 'danzerScaleHierarchy'
                  || spectrePaletteMode === 'danzerFourColorHierarchy'
                  || spectrePaletteMode === 'danzerNestedFourColor') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                    <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                      {spectrePaletteMode === 'danzerScaleHierarchy'
                        ? 'SCALE COLOR DEPTH'
                        : spectrePaletteMode === 'danzerFourColorHierarchy'
                          ? 'FOUR-COLOR REGION DEPTH'
                          : 'PARENT REGION DEPTH'} · L{spectrePaletteMode === 'danzerNestedFourColor'
                            ? nestedParentDepthValue
                            : Math.min(danzerScaleDepth, danzerGeneration)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={spectrePaletteMode === 'danzerNestedFourColor'
                        ? nestedParentDepthLimit
                        : danzerGeneration}
                      step={1}
                      value={spectrePaletteMode === 'danzerNestedFourColor'
                        ? nestedParentDepthValue
                        : Math.min(danzerScaleDepth, danzerGeneration)}
                      onChange={event => setDanzerScaleDepth(parseInt(event.target.value, 10))}
                      style={sliderStyle}
                    />
                    <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.3 }}>
                      {spectrePaletteMode === 'danzerScaleHierarchy'
                        ? 'Warm colors mark larger exact triangle scales; cool colors mark smaller leaves. Depth groups descendants by their deflated Danzer ancestor.'
                        : spectrePaletteMode === 'danzerFourColorHierarchy'
                          ? 'The primary four-color map is applied to exact Danzer ancestor regions. Adjacent regions receive different colors; descendants inherit their region color.'
                          : 'Primary colors mark the parent regions. Their descendants receive a second adjacency map from a related four-color family.'}
                    </span>
                    {spectrePaletteMode === 'danzerNestedFourColor' && (
                      <>
                        <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', marginTop: 3 }}>
                           NESTED MAP DEPTH · L{nestedDepthValue}
                        </span>
                        <input
                          type="range"
                          min={nestedDepthMinimum}
                          max={danzerGeneration}
                          step={1}
                          value={nestedDepthValue}
                          disabled={nestedDepthLocked}
                          onChange={event => setDanzerNestedDepth(parseInt(event.target.value, 10))}
                          style={{
                            ...sliderStyle,
                            opacity: nestedDepthLocked ? 0.45 : 1,
                            cursor: nestedDepthLocked ? 'not-allowed' : 'pointer',
                          }}
                        />
                        <span style={{ color: nestedDepthLocked ? '#94a3b8' : '#fcd34d', fontSize: 9, lineHeight: 1.3 }}>
                          {nestedDepthLocked
                            ? 'This parent depth leaves only one deeper Danzer level, so the nested map is fixed at the final level.'
                            : 'Choose how far the local four-color family continues into each parent region.'}
                        </span>
                        <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', marginTop: 3 }}>
                          PARENT COLOR STRENGTH · {Math.round(danzerParentColorStrength * 100)}%
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={danzerParentColorStrength}
                          onChange={event => setDanzerParentColorStrength(parseFloat(event.target.value))}
                          style={sliderStyle}
                        />
                        <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.3 }}>
                          Higher values keep descendants closer to their parent’s primary color; lower values reveal more of the related local family.
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            {spectreGeometryMode === 'plastic' && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ color: '#fde68a', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  RHO-QUAD · SUBSTITUTION STEPS
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4 }}>
                  {PLASTIC_RHO_SUBSTITUTION_LEVELS.map(level => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setPlasticGeneration(level)}
                      style={{
                        ...btnBase,
                        background: plasticGeneration === level ? '#a16207' : '#1e293b',
                        border: plasticGeneration === level
                          ? '1px solid #facc15'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      <span style={{ display: 'block' }}>S{level}</span>
                      <span style={{ display: 'block', fontSize: 8 }}>
                        {plasticRhoTileCount(level).toLocaleString()} tiles
                      </span>
                    </button>
                  ))}
                </div>
                <span style={{ color: '#fde68a', fontSize: 9, lineHeight: 1.35 }}>
                  A → B + C · B → A · C → B. Geometry follows the exact areal-coordinate rules; no copied rows, half-turn lattice, or random placements. Seed area/edge check: {validatePlasticRhoReplacement().ok ? 'passed' : 'failed'}.
                </span>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                  Square and HDTV 16:9 use an interior crop without stretching tiles. Camera, pan/zoom, palette, line, focus, and export remain shared. Pan or zoom out to inspect the finite supertile boundary.
                </span>
                <PlasticHierarchyControls
                  config={plasticHierarchy}
                  maxStep={plasticGeneration}
                  onChange={setPlasticHierarchy}
                  faceStyle={plasticFaceStyle}
                  onFaceStyleChange={setPlasticFaceStyle}
                />
                <a href="https://resources.wolframcloud.com/FunctionRepository/resources/AlgebraicSubstitutionTiling" target="_blank" rel="noreferrer" style={{ color: '#fde68a', fontSize: 9 }}>
                  RhoQuad rules: Ed Pegg Jr. · CC BY 4.0
                </a>
              </div>
            )}
            {spectreGeometryMode === 'sqrt-chi' && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  √χ TRIANGULAR SUBSTITUTION · {sqrtChiTileCount(sqrtChiGeneration).toLocaleString()} TRIANGLES
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
                  {SQRT_CHI_SUBSTITUTION_STEPS.map(level => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setSqrtChiGeneration(level)}
                      style={{
                        ...btnBase,
                        background: sqrtChiGeneration === level ? '#6d28d9' : '#1e293b',
                        border: sqrtChiGeneration === level
                          ? '1px solid #c4b5fd'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      <span style={{ display: 'block' }}>S{level}</span>
                      <span style={{ display: 'block', fontSize: 8 }}>
                        {sqrtChiTileCount(level).toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <span style={{ color: '#ddd6fe', fontSize: 9, lineHeight: 1.4 }}>
                  Eight source triangles tile the exact root triangle. Each added step splits the largest remaining area group using the published barycentric rule. Geometry validation: {validateSqrtChiSubstitution().ok ? 'passed' : 'failed'}.
                </span>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.4 }}>
                  HDTV 16:9 is selected to match the wide triangle. Square remains available; neither format stretches or clips the seed. Shared palette, line, vertex, camera, pan/zoom, focus, and export controls remain active.
                </span>
                <a
                  href="https://blog.wolfram.com/2019/03/07/shattering-the-plane-with-twelve-new-substitution-tilings-using-2-phi-psi-chi-rho/"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#c4b5fd', fontSize: 9 }}
                >
                  Ed Pegg Jr. · Wolfram source article
                </a>
                <div style={{
                  borderTop: '1px solid rgba(196,181,253,0.25)',
                  paddingTop: 7,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}>
                  <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                    TRIANGLE COLORING
                  </span>
                  <select
                    aria-label="√χ coloring rule"
                    value={sqrtChiColorMode}
                    onChange={event => setSqrtChiColorMode(event.target.value as SqrtChiColorMode | 'shared')}
                    style={{
                      background: '#1e293b',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.18)',
                      borderRadius: 4,
                      padding: '5px 6px',
                      fontSize: 10,
                    }}
                  >
                    <option value="shared">Shared Heisenberg palette</option>
                    {SQRT_CHI_COLOR_MODES.map(option => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  {sqrtChiColorMode !== 'shared' && (
                    <>
                  <select
                    aria-label="√χ palette preset"
                    value={sqrtChiPaletteName}
                    onChange={event => {
                      const nextName = event.target.value as SqrtChiPaletteName | 'Custom';
                      setSqrtChiPaletteName(nextName);
                      if (nextName !== 'Custom') {
                        setSqrtChiPaletteColors([...SQRT_CHI_PALETTE_PRESETS[nextName]]);
                      }
                    }}
                    style={{
                      background: '#1e293b',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.18)',
                      borderRadius: 4,
                      padding: '5px 6px',
                      fontSize: 10,
                    }}
                  >
                    <option value="Custom">Custom · edit colors below</option>
                    {Object.keys(SQRT_CHI_PALETTE_PRESETS).map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  {sqrtChiColorMode === 'ancestry' && (
                    <label style={labelStyle}>
                      <span>
                        Shared ancestor level: <b>{Math.min(sqrtChiHierarchyDepth, Math.max(0, sqrtChiGeneration - 1))}</b>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.min(8, Math.max(0, sqrtChiGeneration - 1))}
                        step={1}
                        value={Math.min(sqrtChiHierarchyDepth, Math.max(0, sqrtChiGeneration - 1))}
                        onChange={event => setSqrtChiHierarchyDepth(parseInt(event.target.value, 10))}
                        style={sliderStyle}
                      />
                    </label>
                  )}
                  {(sqrtChiColorMode === 'ancestry' || sqrtChiColorMode === 'recursive') && (
                    <label style={labelStyle}>
                      <span>Descendant color variation: <b>{Math.round(sqrtChiColorInheritance * 100)}%</b></span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={sqrtChiColorInheritance}
                        onChange={event => setSqrtChiColorInheritance(parseFloat(event.target.value))}
                        style={sliderStyle}
                      />
                    </label>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {sqrtChiPaletteColors.map((color, index) => (
                      <input
                        key={`sqrtchi-palette-${index}`}
                        type="color"
                        value={color}
                        title={`√χ palette color ${index + 1}`}
                        aria-label={`√χ palette color ${index + 1}`}
                        onChange={event => {
                          const nextColor = event.target.value;
                          setSqrtChiPaletteName('Custom');
                          setSqrtChiPaletteColors(previous => previous.map((value, colorIndex) => (
                            colorIndex === index ? nextColor : value
                          )));
                        }}
                        style={{
                          width: 25,
                          height: 23,
                          padding: 1,
                          border: '1px solid rgba(255,255,255,0.25)',
                          borderRadius: 4,
                          background: '#1e293b',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                  <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.35 }}>
                    Ancestry groups share a parent color; recursive branches inherit it with adjustable variation. Depth bands track split age, while source-family colors distinguish the eight published child shapes.
                  </span>
                    </>
                  )}
                </div>
              </div>
            )}
            {spectreGeometryMode === 'miki-supergolden' && !penroseMode && !danzerMode && !sphinxMode && !diskPackingMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ color: '#5eead4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  SUPERGOLDEN TRIANGLE · FIRST SPLIT · 3 TILES
                </span>
                <span style={{ color: '#ccfbf1', fontSize: 9, lineHeight: 1.4 }}>
                  α is the lower-half-plane root of α³ − α² − 1 = 0; ψ is its positive real root. This split uses ψ⁻¹, ψ⁻³ᐟ², and ψ⁻².
                  Geometry check: {validateMikiSupergoldenTriangleSplit().ok ? 'passed' : 'failed'}.
                </span>
                <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.4 }}>
                  This is the verified first subdivision, not yet the full plane-wide tiling. Recursive levels stay off until the source’s global matching rule is confirmed.
                </span>
                <a
                  href="https://www.facebook.com/groups/tiled/permalink/1115280877783297/"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#5eead4', fontSize: 9 }}
                >
                  Miki Imura · DefinitelyTiled, Nov. 5, 2026
                </a>
              </div>
            )}
            {sphinxMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CHOOSE SPHINX RECURSION LEVEL
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {Array.from({ length: SPHINX_GENERATION_MAX + 1 }, (_, level) => (
                    <button
                      key={level}
                      onClick={() => {
                        setSphinxGeneration(level);
                        resetSpectreView();
                        if (level >= 5) setSpectreExtruded(false);
                      }}
                      style={{
                        ...btnBase,
                        padding: '7px 2px',
                        background: sphinxGeneration === level ? '#b45309' : '#1e293b',
                        border: sphinxGeneration === level
                          ? '1px solid #fbbf24'
                          : '1px solid rgba(255,255,255,0.15)',
                      }}
                    >
                      L{level}<br />
                      <span style={{ fontSize: 8, fontWeight: 500 }}>
                        {SPHINX_GENERATION_TILE_COUNTS[level].toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
                <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.3 }}>
                  Each level replaces every Sphinx with four exact half-scale children. L0 is the parent; higher levels reveal the recursive inner structure.
                </span>
              </div>
            )}
            <div style={{ display: aperiodicPairsMode || penroseMode || danzerMode || spectreGeometryMode === 'plastic' || spectreGeometryMode === 'sqrt-chi' || spectreGeometryMode === 'miki-supergolden' || spectreGeometryMode === 'krinkle' || spectreGeometryMode === 'twin-peaks' ? 'none' : 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              <button
                onClick={() => chooseSpectreGeometry('spectre')}
                style={{
                  ...btnBase,
                  background: spectreGeometryMode === 'spectre' ? '#be185d' : '#1e293b',
                  border: spectreGeometryMode === 'spectre'
                    ? '1px solid #f472b6'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                SPECTRE PATCH
              </button>
              <button
                onClick={() => chooseSpectreGeometry('biprism')}
                style={{
                  ...btnBase,
                  background: spectreGeometryMode === 'biprism' ? '#0f766e' : '#1e293b',
                  border: spectreGeometryMode === 'biprism'
                    ? '1px solid #2dd4bf'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                SINGLE BIPRISM
              </button>
              <button
                onClick={() => chooseSpectreGeometry('waffle')}
                style={{
                  ...btnBase,
                  background: spectreGeometryMode === 'waffle' ? '#0f766e' : '#1e293b',
                  border: spectreGeometryMode === 'waffle'
                    ? '1px solid #2dd4bf'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                WAFFLE LAYER
              </button>
              <button
                onClick={() => chooseSpectreGeometry('stack')}
                style={{
                  ...btnBase,
                  background: spectreGeometryMode === 'stack' ? '#0f766e' : '#1e293b',
                  border: spectreGeometryMode === 'stack'
                    ? '1px solid #2dd4bf'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                TWISTED STACK
              </button>
              <button
                onClick={() => {
                  chooseSpectreGeometry('registered');
                  setBiprismColorMode('tile');
                }}
                style={{
                  ...btnBase,
                  background: spectreGeometryMode === 'registered' ? '#0f766e' : '#1e293b',
                  border: spectreGeometryMode === 'registered'
                    ? '1px solid #2dd4bf'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                7×7×7 REGISTERED
              </button>
              <button
                onClick={() => chooseSpectreGeometry('rhombic')}
                style={{
                  ...btnBase,
                  gridColumn: '1 / -1',
                  background: spectreGeometryMode === 'rhombic' ? '#7c3aed' : '#1e293b',
                  border: spectreGeometryMode === 'rhombic'
                    ? '1px solid #a78bfa'
                    : '1px solid rgba(255,255,255,0.15)',
                }}
              >
                FULL RHOMBIC DODECAHEDRON LATTICE
              </button>
            </div>
            {spectreGeometryMode !== 'spectre'
              && spectreGeometryMode !== 'plastic'
              && spectreGeometryMode !== 'sqrt-chi'
              && spectreGeometryMode !== 'miki-supergolden'
              && spectreGeometryMode !== 'krinkle'
              && spectreGeometryMode !== 'twin-peaks' && (
              <div style={{
                padding: '8px 9px',
                borderRadius: 5,
                background: 'rgba(15,118,110,0.18)',
                border: '1px solid rgba(45,212,191,0.3)',
                color: '#ccfbf1',
                fontSize: 9,
                lineHeight: 1.45,
              }}>
                  <b style={{ color: spectreGeometryMode === 'rhombic' ? '#c4b5fd' : '#5eead4' }}>
                    {spectreGeometryMode === 'rhombic'
                      ? (RHOMBIC_DODECAHEDRON_VALIDATION.ok ? 'CELL CHECK · PASS' : 'CELL CHECK · REVIEW')
                      : (biprismGeometryPass ? 'GEOMETRY CHECK · PASS' : 'GEOMETRY CHECK · REVIEW')}
                </b>
                <br />
                  {spectreGeometryMode === 'rhombic'
                    ? `${RHOMBIC_DODECAHEDRON_VALIDATION.metrics.vertexCount} vertices · ${RHOMBIC_DODECAHEDRON_VALIDATION.metrics.faceCount} rhombic faces · ${RHOMBIC_DODECAHEDRON_VALIDATION.metrics.edgeCount} edges · ${RHOMBIC_DODECAHEDRON_VALIDATION.metrics.latticeNeighborDistance.toFixed(3)} lattice-neighbor distance`
                    : spectreGeometryMode === 'biprism'
                      ? `8 vertices · 4 triangles · 4 parallelograms · ${SCD_BIPRISM_DEFAULT.edges.length} exterior edges`
                      : `${biprismStackValidation.metrics.instanceCount} tiles · ${biprismStackValidation.metrics.layerCount} layer${biprismStackValidation.metrics.layerCount === 1 ? '' : 's'} · ${biprismStackValidation.metrics.matchedTriangularFacePairs} shared triangle pairs`}
                {spectreGeometryMode !== 'rhombic' && (
                  <>
                    <br />
                    <>φ = {SCD_BIPRISM_DEFAULT.parameters.acuteAngleDeg.toFixed(4)}°
                    {spectreGeometryMode === 'stack' || spectreGeometryMode === 'registered'
                      ? ` · interface error ${biprismStackValidation.metrics.maximumInterLayerPlaneError.toExponential(1)}`
                      : ` · ridge height ${SCD_BIPRISM_DEFAULT.parameters.ridgeHeight.toFixed(3)}`}</>
                  </>
                )}
              </div>
            )}
            {(spectreGeometryMode === 'waffle' || spectreGeometryMode === 'stack') && (
              <label style={labelStyle}>
                <span>
                  Visible Window: <b>{biprismRadius * 2 + 1}×{biprismRadius * 2 + 1} · {(biprismRadius * 2 + 1) ** 2} tiles/layer</b>
                </span>
                <input
                  type="range"
                  min="1"
                  max="4"
                  step="1"
                  value={biprismRadius}
                  style={sliderStyle}
                  onChange={event => setBiprismRadius(parseInt(event.target.value, 10))}
                />
              </label>
            )}
            {spectreGeometryMode === 'stack' && (
              <label style={labelStyle}>
                <span>Layer Count: <b>{biprismLayerCount}</b></span>
                <input
                  type="range"
                  min="1"
                  max="7"
                  step="2"
                  value={biprismLayerCount}
                  style={sliderStyle}
                  onChange={event => setBiprismLayerCount(parseInt(event.target.value, 10))}
                />
              </label>
            )}
            {spectreGeometryMode !== 'spectre'
              && spectreGeometryMode !== 'plastic'
              && spectreGeometryMode !== 'sqrt-chi'
              && spectreGeometryMode !== 'miki-supergolden'
              && spectreGeometryMode !== 'krinkle'
              && spectreGeometryMode !== 'twin-peaks' && (
              spectreGeometryMode === 'rhombic' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span style={{ color: '#c4b5fd', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                    FCC CLUSTER CONSTRUCTION
                  </span>
                  <label style={labelStyle}>
                    <span>
                      Growth Layers: <b>{rhombicClusterLayers} · {rhombicAssemblyTotal} cells</b>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="6"
                      step="1"
                      value={rhombicClusterLayers}
                      style={sliderStyle}
                      onChange={event => {
                        setAssemblyPlaying(false);
                        setRhombicClusterLayers(parseInt(event.target.value, 10));
                      }}
                    />
                  </label>
                  <span style={{ color: '#94a3b8', fontSize: 9 }}>
                    Centered FCC shells: 1 · 13 · 55 · 147 · 309 · 561 · …
                  </span>
                  <label style={labelStyle}>
                    <span>
                      Visible Cells: <b>{visibleRhombicCellCount} / {rhombicAssemblyTotal}</b>
                    </span>
                    <input
                      type="range"
                      min="1"
                      max={rhombicAssemblyTotal}
                      step="1"
                      value={Math.min(visibleRhombicCellCount, rhombicAssemblyTotal)}
                      style={sliderStyle}
                      onChange={event => setVisibleRhombicCellCount(parseInt(event.target.value, 10))}
                    />
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                    <button
                      onClick={() => setVisibleRhombicCellCount(1)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      FIRST
                    </button>
                    <button
                      onClick={() => setVisibleRhombicCellCount(value => Math.max(1, value - 1))}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      −1
                    </button>
                    <button
                      onClick={() => setVisibleRhombicCellCount(value => Math.min(rhombicAssemblyTotal, value + 1))}
                      style={{ ...btnBase, background: '#6d28d9' }}
                    >
                      +1
                    </button>
                    <button
                      onClick={() => setVisibleRhombicCellCount(rhombicAssemblyTotal)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      ALL
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      onClick={() => {
                        if (visibleRhombicCellCount >= rhombicAssemblyTotal) setVisibleRhombicCellCount(1);
                        setAssemblyPlaying(true);
                      }}
                      style={{ ...btnBase, background: assemblyPlaying ? '#166534' : '#6d28d9' }}
                    >
                      {assemblyPlaying ? 'PLAYING…' : '▶ PLAY'}
                    </button>
                    <button
                      onClick={() => setAssemblyPlaying(false)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      PAUSE
                    </button>
                    <button
                      onClick={() => {
                        setAssemblyPlaying(false);
                        setVisibleRhombicCellCount(1);
                      }}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      RESET
                    </button>
                  </div>
                  <label style={labelStyle}>
                    <span>
                      Cell interval: <b>{assemblyIntervalMs} ms</b>
                    </span>
                    <input
                      type="range"
                      min="25"
                      max="300"
                      step="5"
                      value={assemblyIntervalMs}
                      style={sliderStyle}
                      onChange={event => setAssemblyIntervalMs(parseInt(event.target.value, 10))}
                    />
                  </label>
                  <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.35 }}>
                    Adds exact face-sharing FCC neighbors one cell at a time. PLAY starts at the current cell, or restarts from the seed after ALL.
                  </span>
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 5, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                      VORONOI SITE LATTICE
                    </span>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#cbd5e1' }}>
                      <input
                        type="checkbox"
                        checked={showRhombicLattice}
                        onChange={event => setShowRhombicLattice(event.target.checked)}
                      />
                      Rhombic cell lattice
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#cbd5e1' }}>
                      <input
                        type="checkbox"
                        checked={showRhombicVoronoiGrid}
                        onChange={event => setShowRhombicVoronoiGrid(event.target.checked)}
                      />
                      Center links + sites
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10, color: '#cbd5e1' }}>
                      <span>Grid color</span>
                      <input
                        type="color"
                        value={rhombicVoronoiColor}
                        onChange={event => setRhombicVoronoiColor(event.target.value)}
                        style={{ width: 34, height: 20, padding: 0, border: 'none', background: 'transparent' }}
                      />
                    </label>
                    <label style={labelStyle}>
                      <span>Grid opacity: <b>{rhombicVoronoiOpacity.toFixed(2)}</b></span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={rhombicVoronoiOpacity}
                        style={sliderStyle}
                        onChange={event => setRhombicVoronoiOpacity(parseFloat(event.target.value))}
                      />
                    </label>
                    <label style={labelStyle}>
                      <span>Node size: <b>{rhombicVoronoiNodeSize.toFixed(2)}</b></span>
                      <input
                        type="range"
                        min="0.2"
                        max="2"
                        step="0.05"
                        value={rhombicVoronoiNodeSize}
                        style={sliderStyle}
                        onChange={event => setRhombicVoronoiNodeSize(parseFloat(event.target.value))}
                      />
                    </label>
                    <label style={labelStyle}>
                      <span>Strut width: <b>{rhombicVoronoiStrutWidth.toFixed(2)}</b></span>
                      <input
                        type="range"
                        min="0.2"
                        max="2"
                        step="0.05"
                        value={rhombicVoronoiStrutWidth}
                        style={sliderStyle}
                        onChange={event => setRhombicVoronoiStrutWidth(parseFloat(event.target.value))}
                      />
                    </label>
                    <label style={labelStyle}>
                      <span>Face opacity: <b>{Math.round(rhombicFaceOpacity * 100)}%</b></span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={rhombicFaceOpacity}
                        style={sliderStyle}
                        onChange={event => setRhombicFaceOpacity(parseFloat(event.target.value))}
                      />
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#cbd5e1' }}>
                      <input
                        type="checkbox"
                        checked={rhombicStrutsOnly}
                        onChange={event => setRhombicStrutsOnly(event.target.checked)}
                      />
                      STRUTS ONLY · MONOCHROME {rhombicStrutsOnly ? 'ON' : 'OFF'}
                    </label>
                    <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.35 }}>
                      When ON, rhombic face fills are suppressed while both the cell struts and Voronoi sites/links remain visible in their selected colors. The repeated cells are rhombic dodecahedra; the outer FCC shell has a cuboctahedral hull.
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span style={{ color: '#5eead4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                    LOGICAL ASSEMBLY
                  </span>
                  <label style={labelStyle}>
                    <span>
                      Visible Tiles: <b>{visibleBiprismCount} / {biprismAssemblyTotal}</b>
                    </span>
                    <input
                      type="range"
                      min="1"
                      max={biprismAssemblyTotal}
                      step="1"
                      value={Math.min(visibleBiprismCount, biprismAssemblyTotal)}
                      style={sliderStyle}
                      onChange={event => setVisibleBiprismCount(parseInt(event.target.value, 10))}
                    />
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                    <button
                      onClick={() => setVisibleBiprismCount(1)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      FIRST
                    </button>
                    <button
                      onClick={() => setVisibleBiprismCount(value => Math.max(1, value - 1))}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      −1
                    </button>
                    <button
                      onClick={() => setVisibleBiprismCount(value => Math.min(biprismAssemblyTotal, value + 1))}
                      style={{ ...btnBase, background: '#0f766e' }}
                    >
                      +1
                    </button>
                    <button
                      onClick={() => setVisibleBiprismCount(biprismAssemblyTotal)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      ALL
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      onClick={() => {
                        if (visibleBiprismCount >= biprismAssemblyTotal) setVisibleBiprismCount(1);
                        setAssemblyPlaying(true);
                      }}
                      style={{ ...btnBase, background: assemblyPlaying ? '#166534' : '#0f766e' }}
                    >
                      {assemblyPlaying ? 'PLAYING…' : '▶ PLAY'}
                    </button>
                    <button
                      onClick={() => setAssemblyPlaying(false)}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      PAUSE
                    </button>
                    <button
                      onClick={() => {
                        setAssemblyPlaying(false);
                        setVisibleBiprismCount(1);
                      }}
                      style={{ ...btnBase, background: '#1e293b' }}
                    >
                      RESET
                    </button>
                  </div>
                  <label style={labelStyle}>
                    <span>
                      Tile interval: <b>{assemblyIntervalMs} ms</b>
                    </span>
                    <input
                      type="range"
                      min="25"
                      max="300"
                      step="5"
                      value={assemblyIntervalMs}
                      style={sliderStyle}
                      onChange={event => setAssemblyIntervalMs(parseInt(event.target.value, 10))}
                    />
                  </label>
                  <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.35 }}>
                    Builds the bottom layer first, outward from its center by lattice adjacency, then proceeds upward layer by layer. PLAY starts from the current tile, or restarts from tile 1 after ALL.
                  </span>
                </div>
              )
            )}
            <label style={labelStyle}>
              <span>XY Rotation: <b>{spectreRotationDeg.toFixed(0)}°</b></span>
              <input
                type="range"
                min="-180"
                max="180"
                step="1"
                value={spectreRotationDeg}
                style={sliderStyle}
                onChange={e => setSpectreRotationDeg(parseFloat(e.target.value))}
              />
            </label>
            {spectreGeometryMode === 'spectre' && !aperiodicPairsMode && !penroseMode && !danzerMode && !diskPackingMode && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                    CHOOSE PATCH SIZE
                  </span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    {Array.from({ length: SPECTRE_PATCH_MAX_ITERATIONS + 1 }, (_, level) => (
                      <button
                        key={level}
                        onClick={() => {
                          selectSpectrePatchLevel(level);
                          if (level >= 5) setSpectreExtruded(false);
                        }}
                        style={{
                          ...btnBase,
                          padding: '7px 2px',
                          background: spectrePatchLevel === level ? '#be185d' : '#1e293b',
                          border: spectrePatchLevel === level ? '1px solid #f472b6' : '1px solid rgba(255,255,255,0.15)',
                        }}
                      >
                        L{level}<br />
                        <span style={{ fontSize: 8, fontWeight: 500 }}>{SPECTRE_PATCH_TILE_COUNTS[level].toLocaleString()}</span>
                      </button>
                    ))}
                  </div>
                  <span style={{ color: '#94a3b8', fontSize: 9 }}>
                    L0 is the single tile. Zoom out after choosing a larger level to reveal its outer tiles.
                  </span>
                </div>
              </>
            )}
            <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                {spectreGeometryMode === 'sqrt-chi' ? 'COLOR FINISH' : 'TILE COLOR PALETTE'}
              </span>
              {spectreGeometryMode !== 'spectre'
                && spectreGeometryMode !== 'plastic'
                && spectreGeometryMode !== 'sqrt-chi'
                && spectreGeometryMode !== 'miki-supergolden'
                && spectreGeometryMode !== 'krinkle'
                && spectreGeometryMode !== 'twin-peaks' && (
                <select
                  value={biprismColorMode}
                  onChange={event => setBiprismColorMode(event.target.value as 'surface' | 'tile')}
                  style={{
                    background: '#1e293b',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 4,
                    padding: '4px 6px',
                    fontSize: 10,
                    cursor: 'pointer',
                    width: '100%',
                  }}
                >
                  <option value="tile">DETERMINISTIC COLOR · ONE PER PRISM</option>
                  <option value="surface">SURFACE/FACE PALETTE</option>
                </select>
              )}
              {(spectreGeometryMode !== 'sqrt-chi' || sqrtChiColorMode === 'shared') && (
                <>
                  <select
                    value={spectrePaletteMode}
                    onChange={event => {
                      const nextMode = event.target.value as SpectrePaletteMode;
                      setSpectrePaletteMode(nextMode);
                      setSpectrePaletteColors([
                        ...(nextMode === 'perlinNoise'
                          ? perlinColorway === 'custom'
                            ? perlinCustomColors
                            : PERLIN_COLORWAY_PRESETS[perlinColorway]
                          : SPECTRE_PALETTE_DEFAULTS[nextMode]),
                      ]);
                    }}
                    style={{
                      background: '#1e293b',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: 4,
                      padding: '4px 6px',
                      fontSize: 10,
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    {SPECTRE_PALETTE_MODES.map(mode => (
                      <option key={mode} value={mode}>{SPECTRE_PALETTE_LABELS[mode]}</option>
                    ))}
                  </select>
                  {spectrePaletteMode === 'perlinNoise' && (
                    <label style={{ display: 'grid', gap: 3 }}>
                      <span style={{ color: '#cbd5e1', fontSize: 9, fontWeight: 700 }}>
                        PERLIN COLOR STYLE
                      </span>
                      <select
                        aria-label="Perlin color style"
                        value={perlinColorway}
                        onChange={event => {
                          const nextColorway = event.target.value as PerlinColorway;
                          setPerlinColorway(nextColorway);
                          if (nextColorway === 'custom') {
                            setSpectrePaletteColors([...perlinCustomColors]);
                          } else {
                            setSpectrePaletteColors([...PERLIN_COLORWAY_PRESETS[nextColorway]]);
                          }
                        }}
                        style={{
                          background: '#1e293b',
                          color: '#fff',
                          border: '1px solid rgba(255,255,255,0.15)',
                          borderRadius: 4,
                          padding: '4px 6px',
                          fontSize: 10,
                          cursor: 'pointer',
                          width: '100%',
                        }}
                      >
                        {(Object.keys(PERLIN_COLORWAY_LABELS) as PerlinColorway[]).map(colorway => (
                          <option key={colorway} value={colorway}>
                            {PERLIN_COLORWAY_LABELS[colorway]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {spectrePaletteColors.map((color, index) => (
                      <input
                        key={`${spectrePaletteMode}-${index}`}
                        type="color"
                        value={color}
                        title={spectrePaletteMode === 'sphinxNestedFourColor'
                          || spectrePaletteMode === 'sphinxNestedLineWeight'
                          || spectrePaletteMode === 'silverChairHierarchy'
                          ? `Initial family color ${index + 1}`
                          : spectrePaletteMode === 'sphinxNestedPenroseEightColor'
                            ? `Penrose Sphinx color ${index + 1}`
                            : `Palette color ${index + 1}`}
                        aria-label={spectrePaletteMode === 'sphinxNestedFourColor'
                          || spectrePaletteMode === 'sphinxNestedLineWeight'
                          || spectrePaletteMode === 'silverChairHierarchy'
                          ? `Initial family color ${index + 1}`
                          : spectrePaletteMode === 'sphinxNestedPenroseEightColor'
                            ? `Penrose Sphinx color ${index + 1}`
                            : `Palette color ${index + 1}`}
                        onChange={event => {
                          const nextColor = event.target.value;
                          const nextColors = spectrePaletteColors.map((value, colorIndex) => (
                            colorIndex === index ? nextColor : value
                          ));
                          if (spectrePaletteMode === 'perlinNoise') {
                            setPerlinColorway('custom');
                            setPerlinCustomColors([...nextColors]);
                          }
                          setSpectrePaletteColors(nextColors);
                        }}
                        style={{
                          width: 26,
                          height: 24,
                          padding: 1,
                          border: '1px solid rgba(255,255,255,0.25)',
                          borderRadius: 4,
                          background: '#1e293b',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                  {spectrePaletteMode === 'perlinNoise' && (
                    <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                      <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.3 }}>
                        Smooth noise is sampled in tile space, so camera movement does not shift the color field.
                      </span>
                      <label style={labelStyle}>
                        <span>Feature scale: <b>{perlinNoiseSettings.scale.toFixed(1)}</b></span>
                        <input
                          type="range"
                          aria-label="Perlin feature scale"
                          min="0.5"
                          max="12"
                          step="0.1"
                          value={perlinNoiseSettings.scale}
                          style={sliderStyle}
                          onChange={event => setPerlinNoiseSettings(previous => ({
                            ...previous,
                            scale: Number.parseFloat(event.target.value),
                          }))}
                        />
                      </label>
                      <label style={labelStyle}>
                        <span>Detail / octaves: <b>{perlinNoiseSettings.octaves}</b></span>
                        <input
                          type="range"
                          aria-label="Perlin detail"
                          min="1"
                          max="8"
                          step="1"
                          value={perlinNoiseSettings.octaves}
                          style={sliderStyle}
                          onChange={event => setPerlinNoiseSettings(previous => ({
                            ...previous,
                            octaves: Number.parseInt(event.target.value, 10),
                          }))}
                        />
                      </label>
                      <label style={labelStyle}>
                        <span>Roughness: <b>{perlinNoiseSettings.persistence.toFixed(2)}</b></span>
                        <input
                          type="range"
                          aria-label="Perlin roughness"
                          min="0.1"
                          max="0.9"
                          step="0.01"
                          value={perlinNoiseSettings.persistence}
                          style={sliderStyle}
                          onChange={event => setPerlinNoiseSettings(previous => ({
                            ...previous,
                            persistence: Number.parseFloat(event.target.value),
                          }))}
                        />
                      </label>
                      <label style={labelStyle}>
                        <span>Contrast: <b>{perlinNoiseSettings.contrast.toFixed(2)}</b></span>
                        <input
                          type="range"
                          aria-label="Perlin contrast"
                          min="0.4"
                          max="2.5"
                          step="0.05"
                          value={perlinNoiseSettings.contrast}
                          style={sliderStyle}
                          onChange={event => setPerlinNoiseSettings(previous => ({
                            ...previous,
                            contrast: Number.parseFloat(event.target.value),
                          }))}
                        />
                      </label>
                      <label style={labelStyle}>
                        <span>Seed: <b>{perlinNoiseSettings.seed}</b></span>
                        <input
                          type="range"
                          aria-label="Perlin seed"
                          min="0"
                          max="1000"
                          step="1"
                          value={perlinNoiseSettings.seed}
                          style={sliderStyle}
                          onChange={event => setPerlinNoiseSettings(previous => ({
                            ...previous,
                            seed: Number.parseInt(event.target.value, 10),
                          }))}
                        />
                      </label>
                    </div>
                  )}
                  {(spectrePaletteMode === 'sphinxNestedFourColor'
                    || spectrePaletteMode === 'sphinxNestedLineWeight'
                    || spectrePaletteMode === 'sphinxNestedPenroseEightColor'
                    || spectrePaletteMode === 'silverChairHierarchy') && (
                    <>
                  <span style={{ color: '#fbbf24', fontSize: 9, fontWeight: 800, letterSpacing: '0.06em' }}>
                    {spectrePaletteMode === 'silverChairHierarchy'
                      ? 'INITIAL SILVER CHAIR MAP · FOUR CHILD ROLES'
                      : spectrePaletteMode === 'sphinxNestedFourColor'
                      ? 'INITIAL SPHINX MAP · GOLD / BLACK / RED / BLUE'
                      : spectrePaletteMode === 'sphinxNestedLineWeight'
                        ? 'INITIAL FAMILY MAP · INHERITED COLORS'
                      : 'SPHINX HIERARCHY · PENROSE COLOR + OPACITY MAP'}
                  </span>
                  <span style={{ color: '#fcd34d', fontSize: 9, lineHeight: 1.3 }}>
                    {spectrePaletteMode === 'silverChairHierarchy'
                      ? 'The four colors mark the four recursive child placements. Deeper copies inherit their parent color and blend toward their local child-role color.'
                      : spectrePaletteMode === 'sphinxNestedFourColor'
                      || spectrePaletteMode === 'sphinxNestedLineWeight'
                      ? `These four pickers define the first subdivision. Every deeper ${spectrePaletteMode === 'sphinxNestedLineWeight' ? 'family' : 'four-child'} map reuses the same four-color system while inheriting its ancestor’s color.`
                      : 'Each level draws the larger Sphinx regions first, then recursively overlays four opacity bands inside them. The eight Penrose colors provide stable branch families while the underlays preserve L1–L6 structure.'}
                  </span>
                  <label style={labelStyle}>
                    <span>Color inheritance: <b>{Math.round(sphinxColorInheritance * 100)}%</b></span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={sphinxColorInheritance}
                      style={sliderStyle}
                      onChange={event => setSphinxColorInheritance(parseFloat(event.target.value))}
                    />
                  </label>
                  <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.3 }}>
                    {spectrePaletteMode === 'silverChairHierarchy'
                      ? '100% keeps descendants within their ancestor color family. Lower values reveal the four local child roles at each recursive level.'
                      : spectrePaletteMode === 'sphinxNestedFourColor'
                      || spectrePaletteMode === 'sphinxNestedLineWeight'
                      ? '100% keeps every descendant tied to its initial region. 0% lets each recursion level fully reveal its new local four-color map.'
                      : '100% keeps each descendant tied to its parent color. Lower values reveal local Penrose color while the recursive opacity layers keep the larger shapes visible.'}
                  </span>
                  {spectrePaletteMode === 'sphinxNestedLineWeight' && (
                    <>
                      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#fcd34d', fontSize: 9 }}>
                        <span>Inherited outline colors</span>
                        <input
                          type="checkbox"
                          checked={sphinxOutlineColorsInherited}
                          onChange={event => setSphinxOutlineColorsInherited(event.target.checked)}
                        />
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#fcd34d', fontSize: 9, opacity: sphinxOutlineColorsInherited ? 1 : 0.5 }}>
                        <span>Complementary outlines</span>
                        <input
                          type="checkbox"
                          checked={sphinxUseComplementaryOutlines}
                          disabled={!sphinxOutlineColorsInherited}
                          onChange={event => setSphinxUseComplementaryOutlines(event.target.checked)}
                        />
                      </label>
                      <span style={{ color: '#cbd5e1', fontSize: 9, lineHeight: 1.3 }}>
                        Root Sphinx shapes use the full line-width maximum. Each deeper recursion level becomes progressively finer.
                      </span>
                    </>
                  )}
                    </>
                  )}
                </>
              )}
              <label style={labelStyle}>
                <span>Vividness: <b>{Math.round(spectrePaletteVividness * 100)}%</b></span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={spectrePaletteVividness}
                  style={sliderStyle}
                  onChange={event => setSpectrePaletteVividness(parseFloat(event.target.value))}
                />
              </label>
              <label style={labelStyle}>
                <span>Fill Opacity: <b>{Math.round(spectrePaletteOpacity * 100)}%</b></span>
                <input
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.05"
                  value={spectrePaletteOpacity}
                  style={sliderStyle}
                  onChange={event => setSpectrePaletteOpacity(parseFloat(event.target.value))}
                />
              </label>
              <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                {spectreGeometryMode === 'sqrt-chi' && sqrtChiColorMode !== 'shared'
                  ? 'The hierarchy palette above sets triangle colors; these shared controls adjust vividness and fill opacity.'
                  : spectreGeometryMode === 'sqrt-chi'
                    ? 'The shared Heisenberg palette colors these triangles; vividness and fill opacity remain adjustable here.'
                  : 'The Surface/Face Palette setting colors rhombic faces from the palette above; Deterministic Color keeps the generated per-cell colors. Controls are live only and reset when the page reloads.'}
              </span>
            </div>
            <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                VISUAL COMPOSITING
              </span>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                <span>Background Color</span>
                <input
                  type="color"
                  value={spectreBackgroundColor}
                  aria-label="Spectre background color"
                  onChange={event => setSpectreBackgroundColor(event.target.value)}
                  style={{ width: 42, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b', cursor: 'pointer' }}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                <span>Line Color</span>
                <input
                  type="color"
                  value={spectreLineColor}
                  aria-label="Spectre line color"
                  onChange={event => setSpectreLineColor(event.target.value)}
                  style={{ width: 42, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b', cursor: 'pointer' }}
                />
              </label>
              <select
                value={spectreBlendMode}
                onChange={event => setSpectreBlendMode(event.target.value as SpectreBlendMode)}
                aria-label="Spectre blend mode"
                style={{
                  background: '#1e293b',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: 4,
                  padding: '4px 6px',
                  fontSize: 10,
                  cursor: 'pointer',
                  width: '100%',
                }}
              >
                {SPECTRE_BLEND_MODES.map(mode => (
                  <option key={mode} value={mode}>{SPECTRE_BLEND_LABELS[mode]}</option>
                ))}
              </select>
              <label style={labelStyle}>
                <span>Atmospheric Depth: <b>{Math.round(spectreAtmosphere * 100)}%</b></span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={spectreAtmosphere}
                  style={sliderStyle}
                  onChange={event => setSpectreAtmosphere(parseFloat(event.target.value))}
                />
              </label>
              <label style={labelStyle}>
                <span>Line Opacity: <b>{Math.round(spectreLineOpacity * 100)}%</b></span>
                <input
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.05"
                  value={spectreLineOpacity}
                  style={sliderStyle}
                  onChange={event => setSpectreLineOpacity(parseFloat(event.target.value))}
                />
              </label>
              <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                Camera-space horizon depth blends distant faces and struts toward the selected background color. The initial atmosphere is 50%; blur starts at NONE.
              </span>
              <div style={{ borderTop: '1px solid rgba(244,114,182,0.16)', paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  DEPTH-OF-FIELD PROTOTYPE
                </span>
                <label style={labelStyle}>
                  <span>Focus Center: <b>{spectreFocusDepth < 0.34 ? 'FAR' : spectreFocusDepth > 0.66 ? 'NEAR' : 'CENTER'}</b></span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={spectreFocusDepth}
                    style={sliderStyle}
                    onChange={event => setSpectreFocusDepth(parseFloat(event.target.value))}
                  />
                  <span style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 8 }}>
                    <span>FAR</span><span>CENTER</span><span>NEAR</span>
                  </span>
                </label>
                <label style={labelStyle}>
                  <span>Focus Band Width: <b>{Math.round(spectreFocusWidth * 100)}%</b></span>
                  <input
                    type="range"
                    min="0.05"
                    max="1"
                    step="0.05"
                    value={spectreFocusWidth}
                    style={sliderStyle}
                    onChange={event => setSpectreFocusWidth(parseFloat(event.target.value))}
                  />
                </label>
                <label style={labelStyle}>
                  <span>Focus Effect: <b>{spectreFocusEffect < 0.05 ? 'NONE' : spectreFocusEffect > 0.9 ? 'ULTRA SUPER EXTREME' : spectreFocusEffect > 0.7 ? 'SUPER EXTREME' : `${Math.round(spectreFocusEffect * 100)}%`}</b></span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={spectreFocusEffect}
                    style={sliderStyle}
                    onChange={event => setSpectreFocusEffect(parseFloat(event.target.value))}
                  />
                  <span style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 8 }}>
                    <span>NONE</span><span>SUPER</span><span>ULTRA</span>
                  </span>
                </label>
                <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                  Focus is centered on the current camera view. A 20% band keeps a narrow sharp region; increase Focus Effect toward ULTRA for extreme blur without changing Zoom.
                </span>
              </div>
              <button
                type="button"
                onClick={applySpectreDetailBaseline}
                style={{ ...btnBase, background: '#334155', borderColor: '#94a3b8' }}
              >
                DETAIL-FIRST BASELINE
              </button>
              <span style={{ color: '#64748b', fontSize: 8, lineHeight: 1.3 }}>
                Sets a thin, low-fade, no-blur optical starting point. Camera, geometry, palette, and current monochrome choice are unchanged.
              </span>
              <button
                onClick={exportSpectreJpeg}
                disabled={spectreExportStatus === 'running'}
                style={{
                  background: spectreExportStatus === 'done'
                    ? '#16a34a'
                    : spectreExportStatus === 'error'
                      ? '#dc2626'
                      : '#059669',
                  color: '#fff',
                  border: 'none',
                  padding: '9px',
                  borderRadius: 4,
                  cursor: spectreExportStatus === 'running' ? 'wait' : 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                  letterSpacing: '0.04em',
                  transition: 'background 0.2s',
                }}
              >
                {spectreExportStatus === 'running'
                  ? 'Preparing JPEG…'
                  : spectreExportStatus === 'done'
                    ? '✓ Saved to Share Sheet'
                    : spectreExportStatus === 'error'
                      ? '✗ Save Failed'
                   : diskPackingMode ? 'Save Disc Packing JPEG' : 'Save JPEG to Camera Roll'}
              </button>
            </div>
            {spectreGeometryMode === 'spectre' && !aperiodicPairsMode && !penroseMode && !danzerMode && !diskPackingMode && (
              <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  SPECTRE DIMENSION
                </span>
                <div style={{ display: 'flex', gap: 3 }}>
                  <button
                    onClick={() => setSpectreExtruded(false)}
                    style={{
                      ...btnBase,
                      background: !spectreExtruded ? '#be185d' : '#1e293b',
                      border: !spectreExtruded ? '1px solid #f472b6' : '1px solid rgba(255,255,255,0.15)',
                    }}
                  >
                    FLAT
                  </button>
                  <button
                    onClick={() => {
                      if (!spectreHighDetail) setSpectreExtruded(true);
                    }}
                    disabled={spectreHighDetail}
                    style={{
                      ...btnBase,
                      background: spectreExtruded ? '#be185d' : '#1e293b',
                      border: spectreExtruded ? '1px solid #f472b6' : '1px solid rgba(255,255,255,0.15)',
                      opacity: spectreHighDetail ? 0.45 : 1,
                      cursor: spectreHighDetail ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {spectreHighDetail ? '3D OFF @ L5' : '3D EXTRUDE'}
                  </button>
                </div>
                {spectreExtruded && (
                  <label style={labelStyle}>
                    <span>Extrusion Depth: <b>{spectreExtrusionDepth.toFixed(1)}</b></span>
                    <input
                      type="range"
                      min="0.25"
                      max="10"
                      step="0.25"
                      value={spectreExtrusionDepth}
                      style={sliderStyle}
                      onChange={event => setSpectreExtrusionDepth(parseFloat(event.target.value))}
                    />
                  </label>
                )}
                <span style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.3 }}>
                  {spectreHighDetail
                    ? 'L5 is flat-only for responsiveness; it is intended as a detailed 2D inspection level.'
                    : 'Explicit front/back graph with connecting edges. Entering 3D preserves the current camera pose and projection.'}
                </span>
              </div>
            )}
            <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                CAMERA · {spectreGeometryMode === 'registered'
                  ? '7×7×7 REGISTERED'
                  : spectreGeometryMode === 'stack'
                  ? 'TWISTED STACK'
                  : spectreGeometryMode === 'waffle'
                    ? 'WAFFLE LAYER'
                    : spectreGeometryMode === 'biprism'
                      ? 'SINGLE BIPRISM'
                      : spectreExtruded
                        ? '3D EXTRUSION'
                        : 'PLANE PREVIEW'}
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  TOUCH TARGET
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    onClick={enterClusterInteractionMode}
                    style={{ ...btnBase, background: spectreInteractionMode === 'cluster' ? '#be185d' : '#1e293b', borderColor: spectreInteractionMode === 'cluster' ? '#f472b6' : 'rgba(255,255,255,0.15)' }}
                    aria-pressed={spectreInteractionMode === 'cluster'}
                  >
                    ROTATE CLUSTER
                  </button>
                  <button
                    type="button"
                    onClick={enterCameraInteractionMode}
                    style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#6d28d9' : '#1e293b', borderColor: spectreInteractionMode === 'camera' ? '#c4b5fd' : 'rgba(255,255,255,0.15)' }}
                    aria-pressed={spectreInteractionMode === 'camera'}
                  >
                    MOVE CAMERA
                  </button>
                </div>
                <span style={{ color: '#64748b', fontSize: 8 }}>
                  {spectreInteractionMode === 'cluster'
                    ? 'One-finger drag rotates the cluster around the crosshair.'
                    : 'One-finger drag rotates the camera eye.'}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  CAMERA MODE
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    onClick={enterOrbitCameraMode}
                    style={{ ...btnBase, background: spectreCameraMode === 'orbit' ? '#831843' : '#1e293b', borderColor: spectreCameraMode === 'orbit' ? 'rgba(249,168,212,0.7)' : 'rgba(255,255,255,0.15)' }}
                    aria-pressed={spectreCameraMode === 'orbit'}
                  >
                    ORBIT
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSpectreCameraMode('fly'); setSpectreInteractionMode('camera'); markActiveRef.current?.(); }}
                    style={{ ...btnBase, background: spectreCameraMode === 'fly' ? '#6d28d9' : '#1e293b', borderColor: spectreCameraMode === 'fly' ? 'rgba(196,181,253,0.7)' : 'rgba(255,255,255,0.15)' }}
                    aria-pressed={spectreCameraMode === 'fly'}
                  >
                    FLY-THROUGH
                  </button>
                </div>
                <span style={{ color: '#64748b', fontSize: 8 }}>
                  {spectreCameraMode === 'orbit'
                    ? 'Target-centered inspection'
                    : 'Independent position and heading'}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  TURN IN PLACE / LOOK
                </span>
                <CameraOrbitPad
                  orientation={spectreCameraOrientation}
                  targetMode={spectreInteractionMode}
                  onOrbitDelta={spectreInteractionMode === 'cluster' ? applySpectreClusterDrag : applySpectreCameraDrag}
                />
                <button
                  type="button"
                  onClick={turnSpectreCameraAround}
                  style={{ ...btnBase, background: '#831843', borderColor: 'rgba(249,168,212,0.6)' }}
                >
                  TURN AROUND 180° · YAW
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                  {spectreInteractionMode === 'cluster' ? 'MOVE CLUSTER · X / Y' : 'PAN CAMERA · X / Y'}
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, width: 'min(170px, 100%)', alignSelf: 'center' }}>
                  <span />
                  <button type="button" onClick={() => moveSpectreTarget(0.75, 'up')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0891b2' : '#334155', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#64748b' }} aria-label={spectreInteractionMode === 'cluster' ? 'Move cluster up' : 'Pan camera up'}>↑</button>
                  <span />
                  <button type="button" onClick={() => moveSpectreTarget(-0.75, 'right')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0891b2' : '#334155', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#64748b' }} aria-label={spectreInteractionMode === 'cluster' ? 'Move cluster left' : 'Pan camera left'}>←</button>
                  <button
                    type="button"
                    onClick={() => {
                      const distance = Math.max(3.5, Math.hypot(
                        spectreCameraPosition[0] - spectreClusterPosition[0],
                        spectreCameraPosition[1] - spectreClusterPosition[1],
                        spectreCameraPosition[2] - spectreClusterPosition[2],
                      ));
                      setSpectreCameraPosition(cameraPositionForOrientation(spectreCameraQuatRef.current, distance));
                      setSpectreCameraTravel(0);
                    }}
                    style={btnBase}
                    aria-label="Reset camera position"
                  >
                    •
                  </button>
                  <button type="button" onClick={() => moveSpectreTarget(0.75, 'right')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0891b2' : '#334155', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#64748b' }} aria-label={spectreInteractionMode === 'cluster' ? 'Move cluster right' : 'Pan camera right'}>→</button>
                  <span />
                  <button type="button" onClick={() => moveSpectreTarget(-0.75, 'up')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0891b2' : '#334155', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#64748b' }} aria-label={spectreInteractionMode === 'cluster' ? 'Move cluster down' : 'Pan camera down'}>↓</button>
                  <span />
                </div>
                <span style={{ color: '#64748b', fontSize: 8, textAlign: 'center' }}>
                  ← → X · ↑ ↓ Y · {spectreInteractionMode === 'cluster' ? 'CLUSTER TARGET' : 'CAMERA TARGET'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" onClick={() => moveSpectreTarget(-0.5, 'forward')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0e7490' : '#334155', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#64748b' }}>
                  {spectreInteractionMode === 'cluster' ? 'CLUSTER BACK' : 'BACK'}
                </button>
                <button type="button" onClick={() => moveSpectreTarget(0.5, 'forward')} style={{ ...btnBase, background: spectreInteractionMode === 'camera' ? '#0891b2' : '#475569', borderColor: spectreInteractionMode === 'camera' ? '#67e8f9' : '#94a3b8' }}>
                  {spectreInteractionMode === 'cluster' ? 'CLUSTER FORWARD' : 'FORWARD'}
                </button>
              </div>
              <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.3 }}>
                {spectreInteractionMode === 'cluster'
                  ? `Cluster offset: [${spectreClusterPosition.map(value => value.toFixed(1)).join(', ')}]`
                  : `Camera position: [${spectreCameraPosition.map(value => value.toFixed(1)).join(', ')}] · Turn changes heading without moving the camera.`}
              </span>
              <label style={labelStyle}>
                <span>Roll: <b>{spectreCameraAngles.roll.toFixed(0)}°</b></span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={spectreCameraAngles.roll}
                  style={sliderStyle}
                  onChange={e => setSpectreCameraRoll(parseFloat(e.target.value))}
                />
              </label>
              <label style={labelStyle}>
                <span>Projection: <b>{['ORTHO', 'NARROW', 'PERSPECTIVE', 'WIDE', 'FISHEYE'][Math.max(0, Math.min(4, Math.round(spectreProjection)))]}</b></span>
                <input
                  type="range"
                  min="0"
                  max="4"
                  step="0.01"
                  value={spectreProjection}
                  style={sliderStyle}
                  onChange={e => setSpectreProjection(parseFloat(e.target.value))}
                />
              </label>
              <label style={labelStyle}>
                <span>
                  Camera Travel: <b>{spectreCameraTravel === 0
                    ? 'NEUTRAL'
                    : spectreCameraTravel > 0
                      ? `FORWARD +${spectreCameraTravel.toFixed(2)}`
                      : `BACK ${spectreCameraTravel.toFixed(2)}`}</b>
                </span>
                <input
                  type="range"
                  min="-100"
                  max="100"
                  step="0.05"
                  value={Math.max(-100, Math.min(100, spectreCameraTravel))}
                  style={sliderStyle}
                  onChange={e => setSpectreCameraTravelTarget(parseFloat(e.target.value))}
                />
                <span style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 8 }}>
                  <span>BACK −100</span><span>NEUTRAL</span><span>FORWARD +100</span>
                </span>
              </label>
              <label style={labelStyle}>
                <span>
                  Telephoto / Optical: <b>{spectreTelephotoOptical === 0
                    ? 'NEUTRAL'
                    : spectreTelephotoOptical > 0
                      ? `TELEPHOTO +${spectreTelephotoOptical.toFixed(2)}`
                      : `WIDE ${spectreTelephotoOptical.toFixed(2)}`}</b>
                </span>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.05"
                  value={spectreTelephotoOptical}
                  style={sliderStyle}
                  onChange={e => setSpectreTelephotoOptical(parseFloat(e.target.value))}
                />
                <span style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 8 }}>
                  <span>WIDE −12</span><span>NEUTRAL</span><span>TELEPHOTO +12</span>
                </span>
              </label>
              <div style={{ display: 'flex', gap: 3 }}>
                {[
                  ['ORTHO', 0],
                  ['ISO', 0],
                  ['PERSPECTIVE', 2],
                  ['WIDE', 3],
                  ['FISHEYE', 4],
                ].map(([label, value], index) => (
                  <button
                    key={`${label}-${index}`}
                    onClick={() => {
                      if (label === 'ISO') {
                         setSpectreIsometricCamera();
                        setSpectreProjection(0);
                      } else {
                        setSpectreProjection(value as number);
                      }
                    }}
                    style={{
                      ...btnBase,
                      fontSize: 8,
                      padding: '6px 2px',
                      background: label === 'ISO'
                        ? (spectreIsIso ? '#be185d' : '#1e293b')
                        : Math.round(spectreProjection) === value && (label !== 'ORTHO' || Math.abs(spectreCameraAngles.pitch) < 0.5) ? '#be185d' : '#1e293b',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.35 }}>
                Camera Travel moves the camera through the scene. Telephoto / Optical changes the former lens-compression look without moving it. Zoom remains separate.
              </div>
              <button
                 onClick={resetSpectreView}
                style={{ ...btnBase, background: '#1e293b', flex: 'none' }}
              >
                 Center View + Reset Camera
              </button>
            </div>
             <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
               <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                 SCENE TIMELINE · {spectreKeyframes.length} POINT{spectreKeyframes.length === 1 ? '' : 'S'}
               </span>
               <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.35 }}>
                 Each point stores cluster rotation, camera motion, optics, focus, color, atmosphere, and geometry settings together.
               </span>
               <div style={{ display: 'flex', gap: 4 }}>
                 <button
                   type="button"
                   onClick={captureSpectreKeyframe}
                   style={{ ...btnBase, background: '#be185d', borderColor: '#f472b6' }}
                 >
                   CAPTURE POINT
                 </button>
                 <button
                   type="button"
                   onClick={() => setSpectreTimelinePlaying(value => !value)}
                   disabled={spectreKeyframes.length < 2}
                   style={{ ...btnBase, background: spectreTimelinePlaying ? '#92400e' : '#6d28d9', opacity: spectreKeyframes.length < 2 ? 0.45 : 1 }}
                 >
                    {spectreTimelinePlaying ? 'PAUSE SCENE' : 'PLAY SCENE'}
                 </button>
                 <button
                   type="button"
                   onClick={recordSpectreTimeline}
                   disabled={spectreKeyframes.length < 2 || spectreRecordStatus === 'recording'}
                   style={{ ...btnBase, background: spectreRecordStatus === 'recording' ? '#92400e' : '#059669', opacity: spectreKeyframes.length < 2 ? 0.45 : 1 }}
                 >
                    {spectreRecordStatus === 'recording'
                      ? 'RECORDING…'
                      : spectreVideoReady
                        ? 'VIDEO READY — TAP SAVE'
                        : spectreRecordStatus === 'done'
                          ? 'VIDEO SAVED'
                          : spectreRecordStatus === 'error'
                            ? 'RECORD FAILED'
                            : 'RECORD VIDEO'}
                 </button>
                  {spectreVideoReady && (
                    <button
                      type="button"
                      onClick={saveSpectreVideo}
                      style={{ ...btnBase, width: '100%', background: '#15803d', borderColor: '#86efac' }}
                    >
                      SAVE / SHARE VIDEO
                    </button>
                  )}
               </div>
               <label style={labelStyle}>
                 <span>Duration: <b>{spectreTimelineDuration.toFixed(1)} s</b></span>
                 <input
                   type="range"
                   min="1"
                   max="60"
                   step="0.5"
                   value={spectreTimelineDuration}
                   style={sliderStyle}
                   onChange={event => setSpectreTimelineDuration(parseFloat(event.target.value))}
                 />
               </label>
               <label style={labelStyle}>
                 <span>Timeline Position: <b>{Math.round(spectreTimelinePosition * 100)}%</b></span>
                 <input
                   type="range"
                   min="0"
                   max="1"
                   step="0.001"
                   value={spectreTimelinePosition}
                   style={sliderStyle}
                   disabled={spectreKeyframes.length < 2}
                   onChange={event => {
                     const position = parseFloat(event.target.value);
                     setSpectreTimelinePosition(position);
                     applySpectreTimelinePosition(position);
                   }}
                 />
               </label>
               {spectreKeyframes.length > 0 && (
                 <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                   {spectreKeyframes.map((frame, index) => {
                     const position = spectreKeyframes.length === 1 ? 0 : index / (spectreKeyframes.length - 1);
                     return (
                       <button
                         key={`${frame.name}-${index}`}
                         type="button"
                         onClick={() => {
                           setSpectreTimelinePosition(position);
                           applySpectreTimelinePosition(position);
                         }}
                         style={{ ...btnBase, flex: '1 1 58px', background: Math.abs(spectreTimelinePosition - position) < 0.01 ? '#831843' : '#1e293b' }}
                       >
                         {frame.name}
                       </button>
                     );
                   })}
                 </div>
               )}
               <div style={{ display: 'flex', gap: 4 }}>
                 <button
                   type="button"
                   onClick={removeLastSpectreKeyframe}
                   disabled={spectreKeyframes.length === 0}
                   style={{ ...btnBase, background: '#1e293b', opacity: spectreKeyframes.length === 0 ? 0.45 : 1 }}
                 >
                   REMOVE LAST
                 </button>
                 <button
                   type="button"
                   onClick={clearSpectreTimeline}
                   disabled={spectreKeyframes.length === 0}
                   style={{ ...btnBase, background: '#1e293b', opacity: spectreKeyframes.length === 0 ? 0.45 : 1 }}
                 >
                   CLEAR
                 </button>
               </div>
             </div>
             <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
               <span style={{ color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em' }}>
                 ANIMATED CAMERA PATH · CAMERA + CLUSTER · {spectreCameraPathSelection.length}/{spectreKeyframes.length} SELECTED
               </span>
               <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.35 }}>
                 Animates the camera and cluster transform together. Geometry, palette, atmosphere, focus, and line styling stay fixed; camera lens settings follow each point.
               </span>
               <div style={{ position: 'relative' }}>
                 <button
                   type="button"
                   onClick={() => setSpectreCameraPathMenuOpen(value => !value)}
                   style={{ ...btnBase, width: '100%', background: spectreCameraPathMenuOpen ? '#831843' : '#1e293b', borderColor: spectreCameraPathMenuOpen ? '#f9a8d4' : 'rgba(255,255,255,0.15)' }}
                   aria-expanded={spectreCameraPathMenuOpen}
                 >
                   {spectreCameraPathMenuOpen ? 'CLOSE SAVED POINTS' : 'SAVED POINTS · VIEW / SELECT'}
                 </button>
                 {spectreCameraPathMenuOpen && (
                   <div style={{
                     position: 'absolute',
                     left: 0,
                     right: 0,
                     bottom: 'calc(100% + 6px)',
                     zIndex: 20,
                     padding: 7,
                     borderRadius: 5,
                     background: '#111827',
                     border: '1px solid rgba(244,114,182,0.55)',
                     boxShadow: '0 12px 28px rgba(0,0,0,0.55)',
                   }}>
                     <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 5, marginBottom: 5 }}>
                       <span style={{ color: '#f9a8d4', fontSize: 8, fontWeight: 800 }}>ROUTE ORDER</span>
                       <span style={{ color: '#64748b', fontSize: 8 }}>list order</span>
                     </div>
                     <div style={{ display: 'flex', gap: 4, marginBottom: 5 }}>
                       <button
                         type="button"
                         onClick={selectAllSpectreCameraPathPoints}
                         disabled={spectreKeyframes.length === 0}
                         style={{ ...btnBase, flex: 1, background: '#334155', opacity: spectreKeyframes.length === 0 ? 0.45 : 1 }}
                       >
                         SELECT ALL
                       </button>
                       <button
                         type="button"
                         onClick={clearSpectreCameraPathSelection}
                         disabled={spectreCameraPathSelection.length === 0}
                         style={{ ...btnBase, flex: 1, background: '#334155', opacity: spectreCameraPathSelection.length === 0 ? 0.45 : 1 }}
                       >
                         CLEAR
                       </button>
                     </div>
                     <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                       {spectreKeyframes.length === 0 ? (
                         <span style={{ color: '#64748b', fontSize: 8, padding: 6 }}>Capture points below to build a camera path.</span>
                       ) : (
                         spectreKeyframes.map((frame, index) => (
                           <div key={`${frame.name}-path-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 2px', background: 'rgba(255,255,255,0.04)', borderRadius: 3 }}>
                             <input
                               type="checkbox"
                               checked={spectreCameraPathSelection.includes(index)}
                               onChange={() => toggleSpectreCameraPathPoint(index)}
                               aria-label={`Include ${frame.name} in camera path`}
                               style={{ width: 14, height: 14 }}
                             />
                             <span style={{ flex: 1, minWidth: 0, color: '#cbd5e1', fontSize: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                               {index + 1}. {frame.name}
                             </span>
                             <button
                               type="button"
                               onClick={() => viewSpectreCameraPathPoint(frame)}
                               style={{ ...btnBase, padding: '4px 6px', background: '#1e293b' }}
                             >
                               VIEW
                             </button>
                           </div>
                         ))
                       )}
                     </div>
                   </div>
                 )}
               </div>
               <label style={labelStyle}>
                 <span>Path Duration: <b>{spectreCameraPathDuration.toFixed(1)} s</b></span>
                 <input
                   type="range"
                   min="1"
                   max="120"
                   step="0.5"
                   value={spectreCameraPathDuration}
                   style={sliderStyle}
                   onChange={event => setSpectreCameraPathDuration(parseFloat(event.target.value))}
                 />
               </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
                  <input
                    type="checkbox"
                    checked={spectreCameraPathLoop}
                    onChange={event => setSpectreCameraPathLoop(event.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  Loop back to first point
                </label>
               <label style={labelStyle}>
                 <span>Path Position: <b>{Math.round(spectreCameraPathPosition * 100)}%</b></span>
                 <input
                   type="range"
                   min="0"
                   max="1"
                   step="0.001"
                   value={spectreCameraPathPosition}
                   style={sliderStyle}
                   disabled={spectreCameraPathFrames.length < 2}
                   onChange={event => {
                     const position = parseFloat(event.target.value);
                     setSpectreCameraPathPosition(position);
                     applySpectreCameraPathPosition(position);
                   }}
                 />
               </label>
               <div style={{ display: 'flex', gap: 4 }}>
                 <button
                   type="button"
                   onClick={() => spectreCameraPathPlaying ? setSpectreCameraPathPlaying(false) : startSpectreCameraPath()}
                   disabled={spectreCameraPathFrames.length < 2}
                   style={{ ...btnBase, flex: 1, background: spectreCameraPathPlaying ? '#92400e' : '#6d28d9', opacity: spectreCameraPathFrames.length < 2 ? 0.45 : 1 }}
                 >
                   {spectreCameraPathPlaying ? 'PAUSE PATH' : 'FLY THROUGH SELECTED'}
                 </button>
                 <button
                   type="button"
                   onClick={() => {
                     setSpectreCameraPathPlaying(false);
                     setSpectreCameraPathPosition(0);
                     applySpectreCameraPathPosition(0);
                   }}
                   disabled={spectreCameraPathFrames.length === 0}
                   style={{ ...btnBase, background: '#1e293b', opacity: spectreCameraPathFrames.length === 0 ? 0.45 : 1 }}
                 >
                   RESET
                 </button>
               </div>
               <button
                 type="button"
                 onClick={recordSpectreCameraPath}
                 disabled={spectreCameraPathFrames.length < 2 || spectreRecordStatus === 'recording'}
                 style={{ ...btnBase, background: spectreRecordStatus === 'recording' ? '#92400e' : '#059669', opacity: spectreCameraPathFrames.length < 2 || spectreRecordStatus === 'recording' ? 0.45 : 1 }}
               >
                 {spectreRecordStatus === 'recording' ? 'RECORDING CAMERA PATH…' : 'RECORD CAMERA PATH'}
               </button>
                {spectreVideoReady && (
                  <button
                    type="button"
                    onClick={saveSpectreVideo}
                    style={{ ...btnBase, width: '100%', background: '#15803d', borderColor: '#86efac' }}
                  >
                    SAVE / SHARE VIDEO
                  </button>
                )}
             </div>
             <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
               <span style={{ color: '#cbd5e1', fontSize: 10 }}>
                Universal Line Width: <b>{spectreLineWidth.toFixed(2)} px</b>
               </span>
                 <input
                   type="range"
                   min="0"
                    max="222"
                    step="0.1"
                   value={spectreLineWidth}
                   aria-label="Line width in pixels"
                   onChange={event => setSpectreLineWidth(Number(event.target.value))}
                   style={{ ...sliderStyle, width: '100%', height: 24, cursor: 'pointer' }}
                 />
                {aperiodicPairsMode && (
                  <span style={{ color: '#94a3b8', fontSize: 8, lineHeight: 1.35 }}>
                    The shared width now scales tile-relative marks as well as outlines; set it to 0 to hide all strokes.
                  </span>
                )}
             </div>
             <VertexRingControls
               style={vertexRingStyle}
               onChange={setVertexRingStyle}
               showVertices={spectreShowVertices}
               onShowVertices={setSpectreShowVertices}
                diameterScale={
                  spectreMode && aperiodicPairsMode
                    ? aperiodicPairSystem === 'trilobite-crab' ? 0.45
                      : aperiodicPairSystem === 'taylor-socolar' ? 0.55
                        : 1
                    : 1
                }
             />
             <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ color: '#cbd5e1', fontSize: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Universal Knockout Outline: <b>{spectreKnockoutOutline.toFixed(1)} px</b></span>
                  <input
                    type="color"
                    aria-label="Knockout outline color"
                    title="Knockout outline color"
                    value={spectreKnockoutOutlineColor}
                    onChange={event => setSpectreKnockoutOutlineColor(event.target.value)}
                    style={{ width: 30, height: 24, padding: 1, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, background: '#1e293b' }}
                  />
               </span>
                <input
                  type="range"
                  min="0"
                  max="222"
                  step="0.5"
                  value={spectreKnockoutOutline}
                  aria-label="Knockout outline in pixels"
                  onChange={event => setSpectreKnockoutOutline(Number(event.target.value))}
                  style={{ ...sliderStyle, width: '100%', height: 24, cursor: 'pointer' }}
                />
             </div>
            <label style={labelStyle}>
              <span>{diskPackingMode ? 'Disc Pack Zoom' : 'Patch Zoom'}: <b>{spectreZoom.toFixed(3)}×</b></span>
              <input
                type="range"
                min={diskPackingMode ? 0.001 : SPECTRE_PATCH_MIN_ZOOM}
                max={SPECTRE_PATCH_MAX_ZOOM}
                step={diskPackingMode ? 0.001 : 0.01}
                value={spectreZoom}
                style={sliderStyle}
                onChange={e => setSpectreZoom(parseFloat(e.target.value))}
              />
            </label>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => { setSpectreZoom(diskPackingMode ? 1 : SPECTRE_PATCH_MIN_ZOOM); setSpectrePanX(0); setSpectrePanY(0); }}
                style={{ ...btnBase, background: '#831843' }}
              >
                {diskPackingMode ? 'FIT DISC CLUSTER' : 'Fit Whole Patch'}
              </button>
              <button
                onClick={() => {
                  setSpectreZoom(SPECTRE_PATCH_DEFAULT_ZOOM);
                  setSpectrePanX(0);
                  setSpectrePanY(0);
                  setSpectreCamera(IDENTITY_QUAT);
                   setSpectreProjection(2);
                }}
                style={{ ...btnBase, background: '#831843' }}
              >
                Reset View
              </button>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => setSpectreRotationDeg(0)}
                style={{ ...btnBase, background: '#831843' }}
              >
                Reset XY
              </button>
              <button
                onClick={() => setSpectreRotationDeg(value => value + 30)}
                style={{ ...btnBase, background: '#831843' }}
              >
                +30°
              </button>
              <button
                onClick={() => setSpectreRotationDeg(value => value - 30)}
                style={{ ...btnBase, background: '#831843' }}
              >
                −30°
              </button>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
              <input
                type="checkbox"
                checked={spectreShowLabels}
                onChange={e => setSpectreShowLabels(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              Show edge / vertex labels
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
              <input
                type="checkbox"
                checked={spectreShowHudText}
                onChange={e => setSpectreShowHudText(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              Show text overlay
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
              <input
                type="checkbox"
                checked={spectreShowCrosshair}
                onChange={e => setSpectreShowCrosshair(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              Show crosshairs
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: 10 }}>
              <input
                type="checkbox"
                checked={spectreShowAxes}
                onChange={e => setSpectreShowAxes(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              Show XYZ arrows
            </label>
            <label style={{ display: 'block', color: '#cbd5e1', fontSize: 10 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span>Frame ghost trail</span>
                <b>{spectreMotionTrailAmount === 0 ? 'OFF' : `${Math.round(spectreMotionTrailAmount * 100)}%`}</b>
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={spectreMotionTrailAmount}
                onChange={e => setSpectreMotionTrailAmount(parseFloat(e.target.value))}
                style={sliderStyle}
              />
            </label>
            <div style={{ borderTop: '1px solid rgba(244,114,182,0.22)', marginTop: 4, paddingTop: 8 }}>
              <span style={{ display: 'block', color: '#f9a8d4', fontSize: 9, fontWeight: 800, letterSpacing: '0.08em', marginBottom: 5 }}>
                FRAME FORMAT
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <label style={{ ...btnBase, display: 'flex', alignItems: 'center', gap: 4, flex: 1, cursor: 'pointer', background: spectreFrameFormat === 'square' ? '#831843' : '#1e293b' }}>
                  <input
                    type="radio"
                    name="spectre-frame-format"
                    checked={spectreFrameFormat === 'square'}
                    onChange={() => setSpectreFrameFormat('square')}
                    style={{ width: 13, height: 13 }}
                  />
                  SQUARE 1:1
                </label>
                <label style={{ ...btnBase, display: 'flex', alignItems: 'center', gap: 4, flex: 1, cursor: 'pointer', background: spectreFrameFormat === 'hdtv' ? '#831843' : '#1e293b' }}>
                  <input
                    type="radio"
                    name="spectre-frame-format"
                    checked={spectreFrameFormat === 'hdtv'}
                    onChange={() => setSpectreFrameFormat('hdtv')}
                    style={{ width: 13, height: 13 }}
                  />
                  HDTV 16:9
                </label>
              </div>
            </div>
          </div>
        )}

        {!spectreMode && (<>
        {/* Refresh */}
        <button onClick={() => markActiveRef.current?.()} style={{
          background: '#1a1a1a', color: '#94a3b8', border: '1px solid #334155',
          padding: '6px 12px', fontSize: 10, fontFamily: 'monospace', cursor: 'pointer',
          borderRadius: 4, width: '100%', letterSpacing: '0.05em',
        }}>↺ Refresh</button>

        {/* RD Lattice debug defaults — always visible, resets everything cleanly */}
        <button onClick={() => {
          setShaderMode(1);
          setShapeType(6);
          setLatticeMode(0);
          setLatticeIntensity(0);
          setChaos(0);
          setTempSlider(0);
          setRecursion(0);
          setGridExtent(5.0);
          setCellInches(1.0);
          setLineWidthPx(1.5);
          setShowMicro(0);
          setFog(0.05);
          setBlend(0.0);
          setSolidity(0.0);
          setCornerSolidity(0.0);
          setRandomSolidity(0.0);
          setCoherence(0.0);
          setWireOpacity(1.0);
          setOpacity(1.0);
          setWireColor('#000000');
          setSkyColor('#ffffff');
          setCamPanX(0); setCamPanY(0); setCamPanZ(0);
          setCamYaw(0); setCamPitch(0); setCamZoom(4.0);
          setCamMode(3);
          camQuatRef.current = { x: 0, y: 0, z: 0, w: 1 };
          setGridExtent(6.0);
          setPalette(0);
          setMacroAltMode(0);
          setMicroSubdiv(3.0);
          setMicroLineRatio(0.5);
          markActiveRef.current?.(); registerInteraction();
        }} style={{
          width: '100%', padding: '7px 0', borderRadius: 4, cursor: 'pointer',
          background: '#1a1a2e', color: '#f59e0b',
          border: '1px dashed #f59e0b', fontSize: 10, fontWeight: 700,
          letterSpacing: '0.08em',
        }}>⚙ RD LATTICE DEBUG DEFAULTS</button>

        {/* Wire + sky colours */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>COLOURS</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Wire</label>
            <input type="color" value={wireColor} onChange={e => { setWireColor(e.target.value); markActiveRef.current?.(); registerInteraction(); }}
              style={{ width: 36, height: 24, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Sky / Background</label>
            <input type="color" value={skyColor} onChange={e => { setSkyColor(e.target.value); markActiveRef.current?.(); registerInteraction(); }}
              style={{ width: 36, height: 24, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none' }} />
          </div>
        </div>

        {/* Cell geometry — Classic mode */}
        {shaderMode === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>CELL SHAPE</span>
            <select value={shapeType} onChange={e => { setShapeType(parseInt(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
              style={{ background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, padding: '6px 8px', fontSize: 11, cursor: 'pointer', width: '100%' }}>
              <option value={0}>0 — Cube / Box Grid</option>
              <option value={1}>1 — Rhombic Dodecahedron</option>
              <option value={2}>2 — Kelvin Truncated Octahedron</option>
              <option value={3}>3 — Penta-Shape</option>
              <option value={4}>4 — Alt Square Pyramids</option>
              <option value={5}>5 — Octopus-Hedron</option>
            </select>
          </div>
        )}

        {/* Crystal mode controls */}
        {shaderMode === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 10, color: '#2dd4bf', fontWeight: 600, letterSpacing: '0.06em' }}>CRYSTAL SHAPE</span>
              <select value={shapeType} onChange={e => { setShapeType(parseInt(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
                style={{ background: '#0f2420', color: '#2dd4bf', border: '1px solid #0f766e', borderRadius: 4, padding: '6px 8px', fontSize: 11, cursor: 'pointer', width: '100%' }}>
                <option value={0}>0 — Maltese Cross (Voronoi)</option>
                <option value={1}>1 — Voronoi Foam + Recursion</option>
                <option value={2}>2 — Industrial Cubic Grid</option>
                <option value={3}>3 — Rhombic Dodecahedron</option>
                <option value={4}>4 — Truncated Octahedron</option>
                <option value={5}>5 — Square-Bottom Pyramids</option>
                <option value={6}>6 — RD Dodecahedron (FCC)</option>
                <option value={7}>7 — Icosahedral Shell ⚠️</option>
              </select>
            </div>
            <label style={labelStyle}>
              <span style={{ color: '#94a3b8' }}>Recursion Depth: <b style={{ color: '#2dd4bf' }}>{recursion.toFixed(2)}</b>{recursion === 0 ? ' (off)' : ''}</span>
              <input type="range" min="0" max="3" step="0.05" value={recursion} style={sliderStyle}
                onChange={e => { setRecursion(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 10, color: '#2dd4bf', fontWeight: 600, letterSpacing: '0.06em' }}>COLOUR PALETTE</span>
              <select value={palette} onChange={e => { setPalette(parseInt(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
                style={{ background: '#0f2420', color: '#2dd4bf', border: '1px solid #0f766e', borderRadius: 4, padding: '6px 8px', fontSize: 11, cursor: 'pointer', width: '100%' }}>
                <option value={0}>0 — Wire Colour (flat)</option>
                <option value={1}>1 — Rainbow Spectrum</option>
                <option value={2}>2 — Organic / Mineral</option>
                <option value={3}>3 — High-Contrast Stripe</option>
              </select>
            </div>
          </div>
        )}

        {/* Micro wire color + toggle */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>MICRO GRID</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Show Subdivision</label>
            <input type="checkbox" checked={showMicro === 1} onChange={e => { setShowMicro(e.target.checked ? 1 : 0); markActiveRef.current?.(); registerInteraction(); }}
              style={{ width: 16, height: 16, cursor: 'pointer' }} />
          </div>
          <label style={labelStyle}>
            <span>Micro Line Weight: <b>{microLineRatio.toFixed(2)}×</b>{microLineRatio >= 0.99 ? ' (= macro)' : ''}</span>
            <input type="range" min="0.1" max="1.0" step="0.05" value={microLineRatio} style={sliderStyle}
              onChange={e => { setMicroLineRatio(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Micro Wire Color</label>
            <input type="color" value={microWireColor} onChange={e => { setMicroWireColor(e.target.value); markActiveRef.current?.(); registerInteraction(); }}
              style={{ width: 36, height: 24, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none' }} />
          </div>
          <span style={{ fontSize: 10, color: '#94a3b8' }}>Micro Palette</span>
          <select value={microPaletteMode} onChange={e => { setMicroPaletteMode(parseInt(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
            style={{ background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, padding: '4px 6px', fontSize: 11, cursor: 'pointer', width: '100%' }}>
            <option value={0}>0 — Flat Tint (color picker)</option>
            <option value={1}>1 — Engineering Blue</option>
            <option value={2}>2 — Monochrome Stripe</option>
            <option value={3}>3 — Rainbow Hash</option>
            <option value={4}>4 — Harmonised Hash</option>
          </select>

          {/* Micro subdivision density — slider + text input + presets */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, color: '#94a3b8' }}>Grid Density (subdiv)</span>
              <input
                type="number" min="0.05" max="20" step="0.05"
                value={Math.round(microSubdiv * 1000) / 1000}
                onChange={e => { const v = parseFloat(e.target.value); if (!isNaN(v) && v >= 0.05) { setMicroSubdiv(v); markActiveRef.current?.(); registerInteraction(); } }}
                style={{ width: 58, background: '#0f172a', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 3, padding: '2px 4px', fontSize: 11, fontFamily: 'monospace', textAlign: 'right' }}
              />
            </div>
            <input type="range" min="1.0" max="5.0" step="0.05" value={Math.min(Math.max(microSubdiv, 1.0), 5.0)}
              onChange={e => { setMicroSubdiv(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
              style={{ ...sliderStyle, width: '100%' }} />
            {/* Quick-access presets */}
            <div style={{ display: 'flex', gap: 3 }}>
              {[['1.0','1'], ['√2','1.4142'], ['φ','1.6180'], ['2','2'], ['3','3']].map(([lbl, val]) => (
                <button key={lbl} onClick={() => { setMicroSubdiv(parseFloat(val)); markActiveRef.current?.(); registerInteraction(); }}
                  style={{ flex: 1, background: Math.abs(microSubdiv - parseFloat(val)) < 0.001 ? '#7c3aed' : '#1e293b', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 3, color: '#94a3b8', fontSize: 9, padding: '3px 2px', cursor: 'pointer', fontFamily: 'monospace' }}>
                  {lbl}
                </button>
              ))}
            </div>
            {microSubdiv < 1.0 && <span style={{ fontSize: 9, color: '#f59e0b', fontStyle: 'italic' }}>Moiré zone — interference patterns active</span>}
          </div>

          {/* Macro checkerboard parity */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Checkerboard Parity</label>
              <input type="checkbox" checked={macroAltMode === 1}
                onChange={e => { setMacroAltMode(e.target.checked ? 1 : 0); markActiveRef.current?.(); registerInteraction(); }}
                style={{ width: 16, height: 16, cursor: 'pointer' }} />
            </div>
            {macroAltMode === 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: 10, color: '#94a3b8', flex: 1 }}>Alt Wire Color</label>
                <input type="color" value={macroAltColor}
                  onChange={e => { setMacroAltColor(e.target.value); markActiveRef.current?.(); registerInteraction(); }}
                  style={{ width: 36, height: 24, border: 'none', borderRadius: 3, cursor: 'pointer', background: 'none' }} />
              </div>
            )}
          </div>
        </div>

        {/* Lattice mode */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>LATTICE MODE</span>
          <select value={latticeMode} onChange={e => { setLatticeMode(parseInt(e.target.value)); markActiveRef.current?.(); registerInteraction(); }}
            style={{ background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, padding: '6px 8px', fontSize: 11, cursor: 'pointer', width: '100%' }}>
            <option value={0}>0 — Std Cubic  ·  RD: Single Object</option>
            <option value={1}>1 — 45° Shear  ·  RD: Cubic Grid</option>
            <option value={2}>2 — 60° Shear  ·  RD: FCC Crystal</option>
            <option value={3}>3 — Golden Brick (PHI Scale)</option>
            <option value={4}>4 — Sine-Wave Undulating</option>
            <option value={5}>5 — Smooth Harmonic Wave</option>
            <option value={6}>6 — Hyperbolic Pinch</option>
            <option value={7}>7 — Harmonic Nodal Shift</option>
            <option value={8}>8 — PHI Nodal Angle Skew</option>
            <option value={9}>9 — PHI Spiral Twist</option>
          </select>
        </div>

        {/* Lattice intensity */}
        <label style={labelStyle}>
          <span>Lattice Intensity: <b>{latticeIntensity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.01" value={latticeIntensity} style={sliderStyle}
            onChange={e => { setLatticeIntensity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        {/* Grid extent (performance sphere) */}
        <label style={labelStyle}>
          <span>Grid Extent: <b>{gridExtent === 0 ? '∞ Infinite' : gridExtent.toFixed(1)}</b></span>
          <input type="range" min="0" max="20" step="0.5" value={gridExtent} style={sliderStyle}
            onChange={e => { setGridExtent(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Cell Size: <b>{cellInches.toFixed(2)}"</b></span>
          <input type="range" min="0.25" max="4.0" step="0.25" value={cellInches} style={sliderStyle}
            onChange={e => { setCellInches(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Wireframe Stroke: <b>{lineWidthPx.toFixed(1)} px</b></span>
          <input type="range" min="1.0" max="222.0" step="0.5" value={lineWidthPx} style={sliderStyle}
            onChange={e => { setLineWidthPx(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        {/* BLOCK G — Logarithmic temperature slider */}
        <label style={labelStyle}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Temperature</span>
            <span style={{ fontFamily: 'monospace', color: '#94a3b8' }}>{tempDisplay}</span>
          </span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={tempSlider}
            style={sliderStyle}
            onChange={e => {
              const val = parseFloat(e.target.value);
              setTempSlider(val);
              tempSliderRef.current = val;
              markActiveRef.current?.();
              registerInteraction();
            }}
          />
        </label>

        {/* Node controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>NODES</span>
        </div>

        <label style={labelStyle}>
          <span>Central Node: <b>{solidity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.05" value={solidity} style={sliderStyle}
            onChange={e => { setSolidity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Corner Node: <b>{cornerSolidity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.05" value={cornerSolidity} style={sliderStyle}
            onChange={e => { setCornerSolidity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Stochastic Node: <b>{randomSolidity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.05" value={randomSolidity} style={sliderStyle}
            onChange={e => { setRandomSolidity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Solid Opacity: <b>{opacity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.05" value={opacity} style={sliderStyle}
            onChange={e => { setOpacity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Wire Opacity: <b>{wireOpacity.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.05" value={wireOpacity} style={sliderStyle}
            onChange={e => { setWireOpacity(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Line Coherence: <b>{coherence === 0 ? 'NATURAL' : coherence === 1 ? 'SOLID' : coherence.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.01" value={coherence} style={sliderStyle}
            onChange={e => {
              const val = parseFloat(e.target.value);
              setCoherence(val);
              uniformsRef.current = { ...uniformsRef.current, coherence: val };
              markActiveRef.current?.();
              registerInteraction();
            }} />
        </label>

        <label style={labelStyle}>
          <span>Edge Blend: <b>{blend <= 0.15 ? '◆ Vector Sharp' : blend >= 0.85 ? '● Organic Soft' : blend.toFixed(2)}</b></span>
          <input type="range" min="0.0" max="1.0" step="0.01" value={blend} style={sliderStyle}
            onChange={e => { setBlend(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        <label style={labelStyle}>
          <span>Lattice Chaos: <b>{chaos.toFixed(3)}</b></span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button onClick={() => { setChaos(c => parseFloat(Math.max(0, c - 0.01).toFixed(3))); markActiveRef.current?.(); registerInteraction(); }}
              style={{ background: '#1e293b', color: '#94a3b8', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 3, width: 22, height: 22, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0, flexShrink: 0 }}>‹</button>
            <input type="range" min="0" max="1" step="0.001" value={Math.sqrt(chaos / 5)} style={{ flex: 1 }}
              onChange={e => { const v = parseFloat((5 * Math.pow(parseFloat(e.target.value), 2)).toFixed(3)); setChaos(v); markActiveRef.current?.(); registerInteraction(); }} />
            <button onClick={() => { setChaos(c => parseFloat(Math.min(5, c + 0.01).toFixed(3))); markActiveRef.current?.(); registerInteraction(); }}
              style={{ background: '#1e293b', color: '#94a3b8', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 3, width: 22, height: 22, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0, flexShrink: 0 }}>›</button>
          </div>
        </label>

        <label style={labelStyle}>
          <span>Fog: <b>{fog.toFixed(2)}</b></span>
          <input type="range" min="0.01" max="0.5" step="0.01" value={fog} style={sliderStyle}
            onChange={e => { setFog(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
        </label>

        {/* Camera mode */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>CAMERA</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={() => { setCamMode(0); markActiveRef.current?.(); }} style={{ ...btnBase, background: camMode === 0 ? '#3b82f6' : '#1e293b' }}>Euler</button>
            <button onClick={() => { setCamMode(1); markActiveRef.current?.(); }} style={{ ...btnBase, background: camMode === 1 ? '#3b82f6' : '#1e293b' }}>Face-on</button>
            <button onClick={() => { setCamMode(2); markActiveRef.current?.(); }} style={{ ...btnBase, background: camMode === 2 ? '#3b82f6' : '#1e293b' }}>Iso</button>
            {/* BLOCK H — Free Orbit button */}
            <button
              onClick={() => {
                setCamMode(3);
                camQuatRef.current = { x: 0, y: 0, z: 0, w: 1 };
                markActiveRef.current?.();
              }}
              style={{ ...btnBase, background: camMode === 3 ? '#3b82f6' : '#1e293b' }}
            >
              Orbit
            </button>
          </div>
        </div>

        {/* Euler camera controls — only visible in Mode 0 */}
        {camMode === 0 && (<>
          <label style={labelStyle}>
            <span>Yaw: <b>{(camYaw * 180 / Math.PI).toFixed(1)}°</b></span>
            <input type="range" min="-3.14159" max="3.14159" step="0.05" value={camYaw} style={sliderStyle}
              onChange={e => { setCamYaw(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
          </label>
          <label style={labelStyle}>
            <span>Pitch: <b>{(camPitch * 180 / Math.PI).toFixed(1)}°</b></span>
            <input type="range" min="-1.5" max="1.5" step="0.05" value={camPitch} style={sliderStyle}
              onChange={e => { setCamPitch(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
          </label>
        </>)}

        {/* Camera reset buttons */}
        <div style={{ display: 'flex', gap: 4 }}>
          <button onClick={() => { setCamPanX(0); setCamPanY(0); setCamPanZ(0); markActiveRef.current?.(); }}
            style={{ ...btnBase, background: '#1e293b' }}>
            Reset Pan
          </button>
          <button onClick={() => { setCamYaw(0); setCamPitch(0); setCamZoom(2.2); setCamPanX(0); setCamPanY(0); setCamPanZ(0); camQuatRef.current = { x: 0, y: 0, z: 0, w: 1 }; markActiveRef.current?.(); }}
            style={{ ...btnBase, background: '#7c3aed' }}>
            Reset View
          </button>
        </div>

        {/* 6-axis navigation D-pad */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>NAVIGATE</span>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {/* XY cross — arrows show which direction the scene pans */}
            {(() => {
              const nb = { background: '#1e293b', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, color: '#94a3b8', width: 26, height: 26, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', userSelect: 'none' as const, padding: 0 };
              const ph = (setter: React.Dispatch<React.SetStateAction<number>>, delta: number, step: number) => ({
                onMouseDown: () => startPan(setter, delta, step),
                onMouseUp: stopPan, onMouseLeave: stopPan,
                onTouchStart: (e: React.TouchEvent) => { e.preventDefault(); startPan(setter, delta, step); },
                onTouchEnd: stopPan,
              });
              return (<>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 26px)', gridTemplateRows: 'repeat(3, 26px)', gap: 2 }}>
                  <div/><button style={nb} {...ph(setCamPanY, -1, 0.12)}>↑</button><div/>
                  <button style={nb} {...ph(setCamPanX, 1, 0.12)}>←</button>
                  <div style={{ width: 26, height: 26, background: 'rgba(255,255,255,0.04)', borderRadius: 4 }}/>
                  <button style={nb} {...ph(setCamPanX, -1, 0.12)}>→</button>
                  <div/><button style={nb} {...ph(setCamPanY, 1, 0.12)}>↓</button><div/>
                </div>
                {/* Z depth: ⊕ fly in, ⊖ pull back */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                  <button style={nb} {...ph(setCamPanZ, 1, 0.25)}>⊕</button>
                  <span style={{ fontSize: 8, color: '#475569', textAlign: 'center', lineHeight: 1 }}>depth</span>
                  <button style={nb} {...ph(setCamPanZ, -1, 0.25)}>⊖</button>
                </div>
                <span style={{ fontSize: 9, color: '#475569', fontFamily: 'monospace' }}>Z {camPanZ.toFixed(1)}</span>
              </>);
            })()}
          </div>
        </div>

        {/* Zoom available in Euler + Iso + Orbit modes */}
        {camMode !== 1 && (
          <label style={labelStyle}>
            <span>Zoom / Distance: <b>{camZoom.toFixed(1)}</b></span>
            <input type="range" min="0.5" max="20.0" step="0.1" value={camZoom} style={sliderStyle}
              onChange={e => { setCamZoom(parseFloat(e.target.value)); markActiveRef.current?.(); registerInteraction(); }} />
          </label>
        )}

        {/* Tile preview */}
        <div style={{ display: 'flex', gap: 5 }}>
          <button onClick={() => setTileMode(0)} style={{ ...btnBase, background: tileMode === 0 ? '#7c3aed' : '#1e293b' }}>1:1</button>
          <button onClick={() => setTileMode(1)} style={{ ...btnBase, background: tileMode === 1 ? '#7c3aed' : '#1e293b' }}>3×3 Preview</button>
        </div>

        {/* Draft mode toggle */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <button
            onClick={() => {
              const next = !isDraftMode;
              isDraftModeRef.current = next;
              setIsDraftMode(next);
              markActiveRef.current?.();
            }}
            style={{ ...btnBase, background: isDraftMode ? '#b45309' : '#1e293b', flex: 1 }}>
            {isDraftMode ? '⚡ Draft Mode ON' : 'Draft Mode'}
          </button>
        </div>

        {/* Photo + export */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600, letterSpacing: '0.06em' }}>PHOTO TEXTURE</span>
          <input type="file" accept="image/*" onChange={handleImageUpload} style={{ fontSize: 10, color: '#cbd5e1' }} />
          <button onClick={clearPhoto}
            style={{ background: '#374151', color: '#94a3b8', border: '1px solid rgba(255,255,255,0.1)', padding: '6px', borderRadius: 4, cursor: 'pointer', fontSize: 10, fontWeight: 600 }}>
            Clear Photo (grid mode)
          </button>
          <button onClick={exportStandard}
            disabled={exportStatus === 'running' || export4KStatus === 'running' || export8KStatus === 'running'}
            style={{ background: exportStatus === 'done' ? '#16a34a' : exportStatus === 'error' ? '#dc2626' : '#059669', color: '#fff', border: 'none', padding: '9px', borderRadius: 4, cursor: exportStatus === 'running' ? 'wait' : 'pointer', fontWeight: 700, fontSize: 11, letterSpacing: '0.04em', transition: 'background 0.2s' }}>
            {exportStatus === 'running' ? 'Exporting…' : exportStatus === 'done' ? '✓ Saved' : exportStatus === 'error' ? '✗ Failed' : 'Export JPEG (screen)'}
          </button>
          <button onClick={exportAs4K}
            disabled={exportStatus === 'running' || export4KStatus === 'running' || export8KStatus === 'running'}
            style={{ background: export4KStatus === 'done' ? '#16a34a' : export4KStatus === 'error' ? '#dc2626' : export4KStatus === 'running' ? '#1d4ed8' : '#2563eb', color: '#fff', border: 'none', padding: '9px', borderRadius: 4, cursor: export4KStatus === 'running' ? 'wait' : 'pointer', fontWeight: 700, fontSize: 11, letterSpacing: '0.04em', transition: 'background 0.2s' }}>
            {export4KStatus === 'running' ? 'Rendering 4K…' : export4KStatus === 'done' ? '✓ 4K Saved' : export4KStatus === 'error' ? '✗ 4K Failed' : '⬆ Export 4K (3840×2160)'}
          </button>
          <button onClick={exportAs8K}
            disabled={exportStatus === 'running' || export4KStatus === 'running' || export8KStatus === 'running'}
            style={{ background: export8KStatus === 'done' ? '#16a34a' : export8KStatus === 'error' ? '#dc2626' : export8KStatus === 'running' ? '#6b21a8' : '#7c3aed', color: '#fff', border: 'none', padding: '9px', borderRadius: 4, cursor: export8KStatus === 'running' ? 'wait' : 'pointer', fontWeight: 700, fontSize: 11, letterSpacing: '0.04em', transition: 'background 0.2s' }}>
            {export8KStatus === 'running' ? 'Rendering 8K…' : export8KStatus === 'done' ? '✓ 8K Saved' : export8KStatus === 'error' ? '✗ 8K Failed' : '⬆ Export 8K (7680×4320)'}
          </button>
        </div>
        </>)}
      </HeisenbergControlWindow>
      {contourPanelOpen && (
        <div
          role="region"
          aria-label="Contour Helper menu"
          data-testid="contour-helper-extra-menu"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 11 }}
        >
          {(
            <Suspense fallback={<div style={{
              position: 'absolute', top: contourPanelPosition.top, left: contourPanelPosition.left,
              width: 'min(380px, calc(100vw - 20px))', padding: 18, color: '#d9ffe1',
              background: '#102117', font: '600 14px system-ui', pointerEvents: 'auto',
            }}>Loading the Contour Helper menu…</div>}>
              <ContourHelperChild
                seedSources={(contourChildSeed ?? emptyContourSeed).sources}
                seedTriangleGuides={(contourChildSeed ?? emptyContourSeed).triangleGuides}
                sourceFrame={(contourChildSeed ?? emptyContourSeed).sourceFrame}
                sourceLabel={(contourChildSeed ?? emptyContourSeed).sourceLabel}
                onApplyViewport={applyVisibleContours}
                panelPosition={contourPanelPosition}
                onPanelPositionChange={setContourPanelPosition}
                onOverlayChange={setContourOverlay}
                onClose={closeContourHelper}
              />
            </Suspense>
          )}
        </div>
      )}
    </div>
    </HeisenbergVectorProvider>
  );
}
