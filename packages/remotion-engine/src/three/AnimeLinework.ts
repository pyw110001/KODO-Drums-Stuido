import * as THREE from 'three';
import type { AnimeStyleConfig, Scene3DId } from '@kodo/shared';

interface EdgeMeshProfile {
  thresholdDeg: number;
  inkColor: string;
  weight: number;
  fadeStart: number;
  fadeEnd: number;
  farFade: number;
  isPrimaryStructure: boolean;
}

const STEEL_INK = '#35414D'; // Cool warm-slate ink for steel trusses, railings, hoops & teal surfaces
const WOOD_INK = '#463A31';  // Warm brown-grey ink for wood, cream walls, stage & warm props
const MIXED_INK = '#3E4042'; // Balanced architectural ink for window mullions & doors
const COASTAL_SLATE_INK = '#2E3E4E'; // Crisp coastal slate-blue ink for train, poles, crossbucks & railings
const COASTAL_WARM_INK = '#403832';  // Warm charcoal-brown ink for stone wall, house eaves & timber

function classifyKamakuraEdgeProfile(meshName: string): EdgeMeshProfile | null {
  const lower = (meshName || '').toLowerCase();

  // Exclude ocean, sky dome, thin catenary wires (avoid shimmer), foliage, distant Enoshima,
  // glowing signal lenses, flat asphalt/ballast, and transparent glass panes
  if (
    lower.includes('ocean') ||
    lower.includes('water') ||
    lower.includes('sky') ||
    lower.includes('catenary') ||
    lower.includes('wire') ||
    lower.includes('cable') ||
    lower.includes('tree') ||
    lower.includes('hydrangea') ||
    lower.includes('shrub') ||
    lower.includes('foliage') ||
    lower.includes('leaf') ||
    lower.includes('flower') ||
    lower.includes('bush') ||
    lower.includes('enoshima') ||
    lower.includes('seacandle') ||
    lower.includes('anim_signalred') ||
    lower.includes('anim_signalarrow') ||
    lower.includes('glass') ||
    lower.includes('asphalt') ||
    lower.includes('crosswalk') ||
    lower.includes('ballast') ||
    lower.includes('staticenv_road')
  ) {
    return null;
  }

  // Hero Enoden 356/305 train body, window frames, doors, pantograph & bogies
  if (
    lower.includes('enoden') ||
    lower.includes('train') ||
    lower.includes('pantograph') ||
    lower.includes('bogie')
  ) {
    return {
      thresholdDeg: 20,
      inkColor: COASTAL_SLATE_INK,
      weight: 0.82,
      fadeStart: 10.0,
      fadeEnd: 38.0,
      farFade: 0.36,
      isPrimaryStructure: true,
    };
  }

  // Crossing crossbucks, signal poles, gate arms, gate housings, guardrails, convex mirror & signs
  if (
    lower.includes('crossbuck') ||
    lower.includes('gatearm') ||
    lower.includes('gatehousing') ||
    lower.includes('signal') ||
    lower.includes('guardrail') ||
    lower.includes('wallfence') ||
    lower.includes('fence') ||
    lower.includes('mirror') ||
    lower.includes('noparking') ||
    lower.includes('utilitypole') ||
    lower.includes('pole')
  ) {
    return {
      thresholdDeg: 21,
      inkColor: COASTAL_SLATE_INK,
      weight: 0.78,
      fadeStart: 8.5,
      fadeEnd: 32.0,
      farFade: 0.32,
      isPrimaryStructure: true,
    };
  }

  // Cut-stone retaining wall, coastal seawall, curbs & Japanese house eaves/roof
  if (
    lower.includes('retainingwall') ||
    lower.includes('stonewall') ||
    lower.includes('seawall') ||
    lower.includes('house') ||
    lower.includes('roof') ||
    lower.includes('eave') ||
    lower.includes('curb')
  ) {
    return {
      thresholdDeg: 24,
      inkColor: COASTAL_WARM_INK,
      weight: 0.72,
      fadeStart: 10.0,
      fadeEnd: 36.0,
      farFade: 0.34,
      isPrimaryStructure: false,
    };
  }

  // Steel rails & timber sleepers (subtle distance-attenuated ink to prevent moire)
  if (lower.includes('rail') || lower.includes('sleeper') || lower.includes('plank')) {
    return {
      thresholdDeg: 26,
      inkColor: COASTAL_WARM_INK,
      weight: 0.54,
      fadeStart: 7.0,
      fadeEnd: 24.0,
      farFade: 0.22,
      isPrimaryStructure: false,
    };
  }

  return {
    thresholdDeg: 25,
    inkColor: COASTAL_SLATE_INK,
    weight: 0.62,
    fadeStart: 8.5,
    fadeEnd: 30.0,
    farFade: 0.28,
    isPrimaryStructure: false,
  };
}

function classifyEdgeProfile(
  meshName: string,
  sceneId: Scene3DId = 'shohoku_gym'
): EdgeMeshProfile | null {
  if (sceneId === 'kamakura_crossing') {
    return classifyKamakuraEdgeProfile(meshName);
  }
  const lower = (meshName || '').toLowerCase();

  // Skip transparent glass, exterior sky, glowing bulbs, woven nets, floor decals,
  // dark ebony piano (avoids lighter wireframe lines) & thin wire ball carts
  if (
    lower.includes('windowglass') ||
    lower.includes('backboard_glass') ||
    lower.includes('exteriorsky') ||
    lower.includes('sky') ||
    lower.includes('lampbulb') ||
    lower.includes('woven_net') ||
    lower.includes('courtfloor') ||
    lower.includes('props_basketballs') ||
    lower.includes('props_ballcart') ||
    lower.includes('stage_piano') ||
    lower.includes('clock_face') ||
    lower.includes('scroll_face') ||
    lower.includes('scoreboard_face') ||
    lower.includes('banner_zenkoku') ||
    lower.includes('curtain')
  ) {
    return null;
  }

  // Primary structural steel roof trusses, gusset plates, C-purlins & X-bracing
  if (lower.includes('rooftrusses') || lower.includes('truss')) {
    return {
      thresholdDeg: 20,
      inkColor: STEEL_INK,
      weight: 0.78,
      fadeStart: 8.5,
      fadeEnd: 30.0,
      farFade: 0.36,
      isPrimaryStructure: true,
    };
  }

  // Ceiling-suspended hoop rigging & backboard trim/frame
  if (lower.includes('hoop_structure') || lower.includes('hoop_backboard_trim')) {
    return {
      thresholdDeg: 20,
      inkColor: STEEL_INK,
      weight: 0.80,
      fadeStart: 7.5,
      fadeEnd: 26.0,
      farFade: 0.36,
      isPrimaryStructure: true,
    };
  }

  // 2nd-floor balcony steel railings & vertical balusters (extra distance softening to prevent far shimmer)
  if (lower.includes('railing')) {
    return {
      thresholdDeg: 22,
      inkColor: STEEL_INK,
      weight: 0.78,
      fadeStart: 7.5,
      fadeEnd: 24.0,
      farFade: 0.30,
      isPrimaryStructure: true,
    };
  }

  // Recessed 3x3 window mullions & doors / vents
  if (lower.includes('windowmullion') || lower.includes('vents_and_doors')) {
    return {
      thresholdDeg: 19,
      inkColor: MIXED_INK,
      weight: 0.84,
      fadeStart: 9.0,
      fadeEnd: 30.0,
      farFade: 0.36,
      isPrimaryStructure: true,
    };
  }

  // Walls, pilasters & balcony concrete fascia slab
  if (lower.includes('staticenv_walls') || lower.includes('staticenv_balcony')) {
    return {
      thresholdDeg: 26,
      inkColor: WOOD_INK,
      weight: 0.78,
      fadeStart: 10.0,
      fadeEnd: 34.0,
      farFade: 0.40,
      isPrimaryStructure: false,
    };
  }

  // Pitched timber roof deck structural joints
  if (lower.includes('roofdeck')) {
    return {
      thresholdDeg: 22,
      inkColor: WOOD_INK,
      weight: 0.68,
      fadeStart: 10.0,
      fadeEnd: 34.0,
      farFade: 0.34,
      isPrimaryStructure: false,
    };
  }

  // Stage & wooden steps framing
  if (lower.includes('staticenv_stage')) {
    return {
      thresholdDeg: 22,
      inkColor: WOOD_INK,
      weight: 0.78,
      fadeStart: 8.0,
      fadeEnd: 30.0,
      farFade: 0.34,
      isPrimaryStructure: false,
    };
  }

  // Folding chairs, scorer tables, stall bars, ceiling lamps & clock bezel
  if (
    lower.includes('chairs_tables') ||
    lower.includes('stallbars') ||
    lower.includes('lampfixture') ||
    lower.includes('clock_bezel')
  ) {
    const isMetal = lower.includes('lampfixture') || lower.includes('clock_bezel');
    return {
      thresholdDeg: 24,
      inkColor: isMetal ? STEEL_INK : WOOD_INK,
      weight: 0.68,
      fadeStart: 6.5,
      fadeEnd: 23.0,
      farFade: 0.26,
      isPrimaryStructure: false,
    };
  }

  return {
    thresholdDeg: 26,
    inkColor: WOOD_INK,
    weight: 0.65,
    fadeStart: 8.0,
    fadeEnd: 26.0,
    farFade: 0.30,
    isPrimaryStructure: false,
  };
}

const STRUCTURAL_INK_VERT = /* glsl */ `
uniform float uViewPullScale;
uniform float uViewPullMax;
varying float vViewDist;

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewDist = max(0.01, -mvPos.z);
  // Tiny physical view-space pull-forward (strictly 1-4 mm) BEFORE projection:
  // Eliminates coplanar z-fighting while guaranteeing ZERO X-ray bleed through solid front geometry!
  float pull = min(uViewPullMax, uViewPullScale * vViewDist);
  mvPos.xyz += normalize(-mvPos.xyz) * pull;
  gl_Position = projectionMatrix * mvPos;
}
`;

const STRUCTURAL_INK_FRAG = /* glsl */ `
uniform vec3 uInkColor;
uniform float uOpacity;
uniform float uFadeStart;
uniform float uFadeEnd;
uniform float uFarFade;

varying float vViewDist;

void main() {
  float distFade = mix(1.0, uFarFade, smoothstep(uFadeStart, uFadeEnd, vViewDist));
  float alpha = clamp(uOpacity * distFade, 0.0, 0.88);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uInkColor, alpha);
}
`;

export interface AnimeStructuralEdgeRig {
  setVisible: (visible: boolean) => void;
  updateFromStyle: (style: AnimeStyleConfig) => void;
  dispose: () => void;
}

/**
 * Extracts 3D architectural crease linework (steel trusses, gussets, railings,
 * window mullions, hoop frames, doors, walls, stage & props) with material-matched
 * warm slate / brown-grey ink and smooth distance attenuation for shimmer-free 360° orbit.
 */
export function buildAnimeStructuralEdgeRig(
  arenaScene: THREE.Object3D,
  sceneId: Scene3DId = 'shohoku_gym'
): AnimeStructuralEdgeRig {
  const edgeLines: THREE.LineSegments[] = [];
  const edgeGeos: THREE.BufferGeometry[] = [];
  const edgeMats: Array<{
    mat: THREE.ShaderMaterial;
    profile: EdgeMeshProfile;
  }> = [];

  const meshes: THREE.Mesh[] = [];
  arenaScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i];
    if (!mesh.geometry) continue;

    // Never attach 3D EdgesGeometry wireframes to alpha-cutout / transparent foliage cards!
    if (sceneId === 'kamakura_crossing' && mesh.material) {
      const mList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const isAlphaCard = mList.some((mt) => {
        const std = mt as THREE.MeshStandardMaterial | undefined;
        return Boolean(std && (std.alphaTest > 0 || std.alphaMap || std.transparent));
      });
      if (isAlphaCard) continue;
    }

    const profile = classifyEdgeProfile(mesh.name || '', sceneId);
    if (!profile) continue;

    const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, profile.thresholdDeg);
    if (!edgesGeo.attributes.position || edgesGeo.attributes.position.count === 0) {
      edgesGeo.dispose();
      continue;
    }

    const inkMat = new THREE.ShaderMaterial({
      vertexShader: STRUCTURAL_INK_VERT,
      fragmentShader: STRUCTURAL_INK_FRAG,
      uniforms: {
        uInkColor: { value: new THREE.Color(profile.inkColor) },
        uOpacity: { value: 0.62 },
        uViewPullScale: { value: 0.00042 },
        uViewPullMax: { value: 0.0045 },
        uFadeStart: { value: profile.fadeStart },
        uFadeEnd: { value: profile.fadeEnd },
        uFarFade: { value: profile.farFade },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });

    const line = new THREE.LineSegments(edgesGeo, inkMat);
    line.name = `AnimeInkEdge_${mesh.name || i}`;
    line.renderOrder = 2;
    line.frustumCulled = mesh.frustumCulled;
    mesh.add(line);

    edgeGeos.push(edgesGeo);
    edgeMats.push({ mat: inkMat, profile });
    edgeLines.push(line);
  }

  return {
    setVisible(visible: boolean) {
      for (let i = 0; i < edgeLines.length; i++) {
        edgeLines[i].visible = visible;
      }
    },

    updateFromStyle(style: AnimeStyleConfig) {
      const outlineStr = THREE.MathUtils.clamp(style.outlineStrength, 0, 2);
      const internalStr = THREE.MathUtils.clamp(style.internalEdgeStrength, 0, 2);
      const widthBoost = THREE.MathUtils.clamp(0.76 + (style.outlineWidth - 1.0) * 0.16, 0.55, 1.25);

      for (let i = 0; i < edgeMats.length; i++) {
        const { mat, profile } = edgeMats[i];
        // Blend outlineStrength & internalEdgeStrength smoothly so both sliders have clear artistic control
        const combinedStrength = profile.isPrimaryStructure
          ? internalStr * 0.68 + outlineStr * 0.32
          : internalStr * 0.82 + outlineStr * 0.18;
        const opacity = THREE.MathUtils.clamp(
          profile.weight * combinedStrength * 0.68 * widthBoost,
          0,
          0.86
        );
        mat.uniforms.uOpacity.value = opacity;
      }
    },

    dispose() {
      for (let i = 0; i < edgeLines.length; i++) {
        const line = edgeLines[i];
        if (line.parent) {
          line.parent.remove(line);
        }
      }
      for (let i = 0; i < edgeGeos.length; i++) {
        edgeGeos[i].dispose();
      }
      for (let i = 0; i < edgeMats.length; i++) {
        edgeMats[i].mat.dispose();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Screen-Space Environment-Only Normal + Linear Depth Prepass Override Material
//   rgb = normalize(viewNormal) * 0.5 + 0.5
//   a   = clamp(-viewPos.z / uFar, 0.0, 1.0)
// ---------------------------------------------------------------------------
const ENV_NORMAL_DEPTH_VERT = /* glsl */ `
varying vec3 vViewNormal;
varying float vLinearDepth;

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vLinearDepth = -mvPos.z;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const ENV_NORMAL_DEPTH_FRAG = /* glsl */ `
uniform float uFar;
varying vec3 vViewNormal;
varying float vLinearDepth;

void main() {
  vec3 n = normalize(vViewNormal);
  if (!gl_FrontFacing) {
    n = -n;
  }
  float d = clamp(vLinearDepth / max(uFar, 1.0), 0.0, 1.0);
  gl_FragColor = vec4(n * 0.5 + 0.5, d);
}
`;

export function createEnvNormalDepthMaterial(far = 120): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ENV_NORMAL_DEPTH_VERT,
    fragmentShader: ENV_NORMAL_DEPTH_FRAG,
    uniforms: {
      uFar: { value: far },
    },
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
  });
}
