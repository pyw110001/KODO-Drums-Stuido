import * as THREE from 'three';

// Each drawing has its own registration point. In particular the sword and
// tail move independently of the saddle, so centering by bounding box jitters.
export const LION_ART = ['field', 'gallop', 'action', 'guard', 'standards', 'crests', 'status'] as const;
export const HD_VALLEY = '/sprites/lion-hd/field.png';
type Art = typeof LION_ART[number];
type Atlas = 'gallop' | 'action' | 'guard' | 'standards';
export type LionArt = Record<Art, THREE.Texture>;

// Top-left and bottom-right image coordinates, horizontal pivot, local scale.
type Cell = [number, number, number, number, number, number?];
export const LION_CELLS: Record<Atlas, Cell[]> = {
  gallop: [
    [16,16,412,251,218], [458,16,855,273,666], [899,16,1296,273,1105], [1348,16,1742,273,1553],
    [19,309,413,559,213], [462,309,857,570,655], [903,310,1301,574,1099], [1345,305,1743,574,1541],
    [15,602,410,874,211], [459,602,856,862,656], [900,602,1302,862,1102], [1343,602,1752,843,1552],
  ],
  action: [
    [27,36,330,337,166], [373,33,684,336,520], [734,50,1059,335,874], [1092,1,1415,337,1238],
    [15,361,317,645,163,1.11], [342,406,691,645,512,1.12],
    [705,415,1062,641,880,1.12], [1094,415,1436,640,1263,1.12],
    [43,685,331,1050,188,.87], [411,685,659,1050,539,.87],
    [759,685,1014,1049,882,.87], [1113,685,1394,1042,1259,.87],
  ],
  guard: [
    [66,31,320,301,193], [406,38,660,309,537], [752,33,1032,301,891], [1125,31,1377,311,1251],
    [81,393,305,666,192], [420,433,669,668,543],
    [765,392,1026,670,899], [1113,388,1408,627,1261],
    [25,863,351,1024,197], [409,803,684,1025,542],
    [774,781,1039,1025,903], [1144,751,1385,1025,1260],
  ],
  standards: [
    [11,61,427,384,401], [451,70,872,390,842], [897,77,1317,391,1288], [1344,71,1763,391,1734],
    [16,484,420,829,45], [460,489,873,832,490], [903,491,1318,832,932], [1347,492,1754,832,1378],
  ],
};

export async function loadLionArt(resolveUrl: (raw: string) => string): Promise<LionArt> {
  const loader = new THREE.ImageLoader();
  const images = await Promise.all(LION_ART.map(key =>
    loader.loadAsync(resolveUrl('/sprites/lion-hd/' + key + '.png')).catch(() => {
      throw new Error('无法加载冲锋画面 / ' + key);
    })
  ));
  const art = {} as LionArt;
  LION_ART.forEach((key, i) => {
    const tex = new THREE.Texture(images[i]);
    tex.name = 'Lion HD / ' + key;
    tex.colorSpace = THREE.SRGBColorSpace;
    // BattleFrame reads portrait windows in the old GLTFLoader convention.
    tex.flipY = key !== 'status';
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    art[key] = tex;
  });
  return art;
}

// Both the real sprite and the trail use the exact same cell registration.
// The trail has its own material, so it can never inherit the rider's colors.
export class AtlasPlane<M extends THREE.Material> {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, M>;
  private cell?: Cell;
  constructor(private readonly art: LionArt, parent: THREE.Object3D, material: M) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    parent.add(this.mesh);
  }
  protected place(sheet: Atlas, frame: number, x: number, foot: number, scale: number,
                  facing: number, layer: number, tilt = 0) {
    const { mesh } = this;
    const map = this.art[sheet];
    const cell = LION_CELLS[sheet][frame];
    const [left, top, right, bottom, pivot, size = 1] = cell;
    const w = right - left, h = bottom - top;
    if (cell !== this.cell) {
      this.cell = cell;
      const { width, height } = map.image;
      const uv = mesh.geometry.attributes.uv;
      for (let i = 0; i < 4; i++) {
        uv.setXY(i, (i % 2 ? right : left) / width, 1 - (i < 2 ? top : bottom) / height);
      }
      uv.needsUpdate = true;
    }
    const k = scale * size;
    mesh.position.set(x + ((left + right) * .5 - pivot) * k * facing, -foot + h * .5 * k, 0);
    mesh.scale.set(facing * w * k, h * k, 1);
    mesh.rotation.z = tilt;
    mesh.renderOrder = layer;
    return map;
  }
  dispose() {
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}

export class Actor extends AtlasPlane<THREE.MeshBasicMaterial> {
  constructor(art: LionArt, parent: THREE.Object3D) {
    super(art, parent, new THREE.MeshBasicMaterial({
      transparent: true, alphaTest: .18, depthTest: false, depthWrite: false, toneMapped: false,
    }));
  }
  pose(sheet: Atlas, frame: number, x: number, foot: number, scale: number,
       facing: number, layer: number, light: number, tilt = 0) {
    this.mesh.material.map = this.place(sheet, frame, x, foot, scale, facing, layer, tilt);
    this.mesh.material.color.setScalar(light);
  }
}
