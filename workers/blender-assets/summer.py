"""Build the summer editions from the editable originals in an isolated Blender process.
blender -b --factory-startup --python-exit-code 1 -P summer.py -- [--bake] [kamakura|shohoku]
"""
import sys
import json
import math
import random
import shutil
import struct
from pathlib import Path
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = [ROOT / folder / 'models' for folder in
       ('apps/web/public', 'packages/remotion-engine/public', 'data/assets')]
sys.path.insert(0, str(HERE))
import build_kamakura_crossing as coast
import build_shohoku_gym_v3 as gym

def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*rgb, 1)
    m.diffuse_color = (*rgb, 1)
    return m

def mesh(name, pts, faces, mats, indices):
    data = bpy.data.meshes.new(name)
    data.from_pydata(pts, [], faces)
    for m in mats:
        data.materials.append(m)
    for i, poly in enumerate(data.polygons):
        poly.material_index = indices[i]
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj

def boxes(name, items, mat):
    pts, faces = [], []
    for (x,y,z), (w,d,h) in items:
        i = len(pts)
        pts.extend((x+dx*w/2,y+dy*d/2,z+dz*h/2)
                   for dz in (-1,1) for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)])
        faces.extend(tuple(i+k for k in face) for face in
                     [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    return mesh(name, pts, faces, [mat], [0]*len(faces))

def summer_tree(name, branches, scale=1.0, exterior=False):
    """Tapered limbs and clusters of hand-shaped, two-sided leaves batched by colour."""
    rng = random.Random(name)
    pts, faces, ids = [], [], []
    colors = [(0.033,0.051,0.064),(0.009,0.058,0.074),(0.018,0.120,0.091),
              (0.093,0.244,0.080),(0.36,0.50,0.067),(0.84,0.71,0.105)]
    mats = [material(name+str(i), c) for i,c in enumerate(colors)]
    def face(v, color):
        n = len(pts)
        pts.extend(v)
        faces.append(tuple(range(n,n+len(v))))
        ids.append(color)
    def limb(a,b,r,tip):
        v = (b-a).normalized()
        u = v.orthogonal().normalized()
        t = v.cross(u)
        ring = [u*math.cos(k*math.pi/4)+t*math.sin(k*math.pi/4) for k in range(8)]
        for i,p in enumerate(ring):
            q = ring[(i+1)%8]
            face([a+r*p,a+r*q,b+tip*q,b+tip*p],0)
    for start,end,r in branches:
        a,b = Vector(start),Vector(end)
        limb(a,b,r,r*.42)
        for j in range(12):
            origin = a.lerp(b,rng.uniform(.12,1))
            center = origin + Vector((rng.uniform(-.50,.68),rng.uniform(-.63,.64),rng.uniform(-.24,.64)))*scale
            limb(origin,center,r*.22,.009*scale)
            for k in range(145):
                dx,dy,dz = (rng.gauss(0,.29) for _ in range(3))
                p = center + Vector((dx,dy,dz*.65))*scale
                angle = rng.uniform(-3.14,3.14)
                size = rng.uniform(.040,.102)*scale
                u = Vector((math.cos(angle),rng.uniform(-.55,.55),math.sin(angle)*.68))*size
                v = Vector((-math.sin(angle),rng.uniform(-1,1),math.cos(angle)))*size*.53
                idx = max(1,min(5,round(2.2+dz*3.8+rng.uniform(-.82,.91)+.4*dx)))
                face([p-u,p-u*.46-v*.73,p+u*.19-v*.86,p+u,p+u*.21+v*.74,p-u*.55+v*.69],idx)
    obj = mesh(name, pts, faces, mats, ids)
    obj.visible_shadow = not exterior
    return obj

def seaside():
    for name in ('StaticEnv_Enoshima','Arch_EnoshimaDetails'):
        obj = bpy.data.objects[name]
        obj.location.x += 121
    # Carry the existing eaves and frames outwards together, leaving the street wall in place.
    house = bpy.data.objects['StaticEnv_House_Right']
    for v in house.data.vertices:
        if (house.matrix_world @ v.co).x > 4.10:
            v.co.x += 0.94
    for name in ('Arch_HouseWindows','Arch_HouseDetails'):
        bpy.data.objects[name].location.x += 0.94
    base = material('SummerStonePlinth',(.19,.148,.145))
    boxes('Summer_HouseFoundation', [((9,-15.2,-.10),(6.75,14.49,2.80)),
        ((8.55,-14.5,-.59),(9.24,22.6,1.49)), ((14,-14,-1.04),(22,23,1.95))],base)
    # Close the narrow wedge behind the sloping wall, hidden under the hedgerow.
    blocks = [((5.1,-i,coast.road_z(-i)-.63),(2.22,1.06,1.6)) for i in range(5,25)]
    boxes('Summer_GardenBank',blocks,base)
    crown = summer_tree('SummerTree_Crown',[
        ((-5.1,-12.4,2.65),(-4.22,-12.2,5.34),.34),
        ((-4.22,-12.2,5.34),(-2.35,-12.15,6.33),.17),
        ((-2.35,-12.15,6.33),(-.84,-12.01,6.84),.084),
        ((-4.35,-12.25,4.99),(-3.03,-11.45,5.35),.105),
        ((-4.12,-12.25,5.56),(-3.27,-13.76,6.63),.18),
        ((-3.27,-13.76,6.63),(-1.22,-13.24,6.71),.09),
        ((-4.56,-9.92,2.44),(-4.22,-9.45,4.66),.24),
        ((-4.22,-9.45,4.66),(-3.46,-9.71,5.37),.14)])
    crown.location = (-.93, .4, .18)
    bpy.data.objects['Props_OverhangTree_Foliage'].location.x -= 1.28
    bpy.data.objects['Props_OverhangTree_Trunk'].location.x -= 1.28
    summer_tree('SummerTree_Garden', [((4.57,-j,coast.road_z(-j)+.26),
        (4.07,-j-.44,coast.road_z(-j)+1.29),.054) for j in (5,6,7,8,9,11,13,15)],.76)
    town = random.Random(12)
    cottages = []
    for i in range(112):
        x=town.uniform(-78,16)
        h=town.uniform(1,3.25)
        cottages.append(((x,town.uniform(235,244),-.95+h*.5),(town.uniform(.8,2.7),1.8,h)))
    boxes('Arch_Enoshima_Harbour',cottages,material('SummerHarbour',(.83,.67,.53)))
    # Dense uneven skyline with several strata of coastal pines.
    rng = random.Random(211)
    verts, faces, ids = [], [], []
    for i in range(390):
        x = rng.uniform(-80,23)
        y = rng.uniform(258,274)
        z = 1+9.6*math.exp(-((x+24)/31)**2)+rng.uniform(-1.6,2)
        w = rng.uniform(.9,3.8)
        n = len(verts)
        verts.extend([(x-w,y,-1.7),(x-w,y,z-w),(x-w*.6,y,z),(x+.42*w,y,z+.23*w),(x+w,y,z-.64*w),(x+w,y,-1.7)])
        faces.append(tuple(reversed(range(n,n+6))))
        ids.append(rng.randrange(3))
    mesh('Arch_Enoshima_SummerPines',verts,faces,
        [material('SummerIsland'+str(i),c) for i,c in enumerate([(.047,.18,.185),(.056,.145,.23),(.09,.203,.174)])],ids)

def hall():
    # Slender oak sill returns catch the light. Campus foliage sits outside the clerestory.
    sills = [((x,sy*8.38,4.726),(3.10,.32,.055)) for sy in (-1,1) for x in (j*3.5+1.75 for j in range(-4,4))]
    boxes('Summer_WindowSills',sills,material('SummerSill',(.53,.25,.08)))
    for side in (-1,1):
        trees = [((x,side*10.8,2.2),(x+.91,side*10.64,5.85+.72*math.sin(x)),.16)
                 for x in (-13,-9,-7,-1,2,6,11,13)]
        summer_tree('SummerTree_Exterior'+str(side),trees,1.36,True)
    # Extra warm edge on the metal rims. Retain original rig, nets and court registration.
    for m in bpy.data.materials:
        if 'RimOrange' in m.name:
            m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.99,.082,.013,1)

def build(key):
    is_coast = key=='kamakura'
    stem = 'kamakura_crossing' if is_coast else 'shohoku_gym'
    source = stem if is_coast else stem+'_v3'
    bpy.ops.wm.open_mainfile(filepath=str(HERE/(source+'.blend')),load_ui=False)
    scene = bpy.context.scene
    print('SOURCE',source, [o.name for o in scene.objects if o.type=='CAMERA'])
    (seaside if is_coast else hall)()
    cameras = json.loads((ROOT/'packages/shared/src/presets/summerCameras.json').read_text(encoding='utf8'))[key]
    for cam, pose in zip(sorted((o for o in scene.objects if o.type=='CAMERA'),key=lambda o:o.name), cameras):
        def convert(p):
            return Vector((p[0],-p[2],p[1]))
        cam.location = convert(pose[:3])
        cam.rotation_euler = (convert(pose[3:6])-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens = cam.data.sensor_width / (2*math.tan(math.radians(pose[6]*.5))*16/9)
        cam.data.clip_end = 720 if is_coast else 120
    scene.render.resolution_x, scene.render.resolution_y = 1920,1080
    bpy.context.preferences.filepaths.save_version = 0
    for img in bpy.data.images:
        if img.source=='FILE' and not img.packed_file and not Path(bpy.path.abspath(img.filepath)).is_file():
            found = HERE / ('kamakura_textures' if is_coast else 'textures') / Path(img.filepath).name
            if found.is_file():
                img.filepath=str(found)
                img.reload()
            else:
                raise FileNotFoundError(img.filepath)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/(stem+'_summer.blend')))
    dest=OUT[0]/(stem+'_summer.glb')
    bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_image_format='AUTO' if is_coast else 'JPEG',
        export_jpeg_quality=92,export_texcoords=True,export_normals=True,export_materials='EXPORT',
        export_lights=False,export_cameras=False,export_yup=True,export_apply=True)
    with dest.open('rb') as fp:
        fp.seek(12)
        size, _ = struct.unpack('<II',fp.read(8))
        glb=json.loads(fp.read(size))
    assert any('TEXCOORD_1' in p['attributes'] for m in glb['meshes'] for p in m['primitives'])
    if is_coast:
        coast.verify_glb_contract(str(dest))
    light = OUT[0]/(key+'_summer_lightmap.png')
    if '--bake' in sys.argv or not light.exists():
        builder = coast if is_coast else gym
        builder.LIGHTMAP_OUT=str(light)
        builder.configure_cycles_gpu()
        if is_coast:
            coast.DYNAMIC_BAKE_HIDE_ROOTS[:] = [o for o in scene.objects if o.name.startswith(('Anim_EnodenTrain','Anim_GateArm'))]
        static = [o for o in scene.objects if o.type=='MESH' and o.data.uv_layers.get('UVMap_Light')]
        assert len(static) >= 4
        builder.bake_cycles_lightmap(static)
    for target in OUT[1:]:
        target.mkdir(parents=True,exist_ok=True)
        for file in (dest,light):
            shutil.copy2(file,target/file.name)
    print('Summer assets ready',dest,len(glb['meshes']))

for key in ('kamakura','shohoku'):
    if key in sys.argv or not {'kamakura','shohoku'}.intersection(sys.argv):
        build(key)
