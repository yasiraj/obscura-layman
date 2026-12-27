"""Bake the diffuse room light for False Passage. Run from the project root.

    node --import tsx scripts/strike/rooms.mjs
    # In a Python 3.11 venv with bpy 4.5.3, numpy 1.26 and Pillow
    python scripts/strike/bake-rooms.py work/qa/rooms/*.json
    python scripts/strike/clean-light.py work/qa/rooms work/qa/rooms/raw src/strike/raids/light

The sky, lamp positions, surface normals, and UV charts match the playable
plans. Cycles integrates multiple bounces on the CPU. Direct directional
light and moving objects stay dynamic in WebGL.
"""
import argparse
import json
import math
import time
from pathlib import Path

import bpy
import mathutils
import numpy as np

albedo = {
    "asphalt": (.135,.122,.106), "slab": (.28,.26,.23), "tile": (.39,.4,.39),
    "snow": (.79,.83,.88), "steel": (.16,.19,.19), "soil": (.16,.105,.065),
    "oak": (.33,.18,.079), "plaster": (.66,.60,.51), "stone": (.41,.4,.37),
    "siding": (.24,.26,.27), "roof": (.38,.37,.34), "prop": (.22,.186,.133)
}
skies = {
    "night": (.029,.051,.095), "dusk": (.31,.38,.55),
    "day": (.56,.69,.86), "storm": (.27,.36,.45)
}

def axis(p):
    return p[0], -p[2], p[1]

def material(name, image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    diffuse = nodes.new('ShaderNodeBsdfDiffuse')
    diffuse.inputs['Color'].default_value = (*albedo[name],1)
    mat.node_tree.links.new(diffuse.outputs[0],out.inputs['Surface'])
    if image:
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
    return mat

def mesh(name,verts,faces):
    geo=bpy.data.meshes.new(name)
    geo.from_pydata(verts,[],faces)
    geo.update()
    obj=bpy.data.objects.new(name,geo)
    bpy.context.collection.objects.link(obj)
    return obj

def bake(source, args):
    start=time.monotonic()
    data=json.loads(source.read_text())
    name=data['id']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.render.threads_mode='FIXED'
    scene.render.threads=args.threads
    scene.cycles.device='CPU'
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=4
    scene.cycles.samples=args.samples
    scene.cycles.use_adaptive_sampling=False
    scene.cycles.use_denoising=False
    scene.cycles.seed=967
    scene.world=bpy.data.worlds.new('Sky')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (*skies[data['weather']],1)
    for a in data['lights']:
        lamp=bpy.data.lights.new(name='Practical',type='AREA')
        lamp.energy=a['power']
        lamp.color=a['rgb']
        lamp.shape='RECTANGLE'
        lamp.size=a['size']
        lamp.size_y=a['wide']
        obj=bpy.data.objects.new('Fixture',lamp)
        obj.location=axis([a['x'],a['y'],a['z']])
        bpy.context.collection.objects.link(obj)
    verts=[]
    faces=[]
    for b in data['stuff']:
        x,y,z=b['x'],b['y'],b['z']
        w,h,d=b['w']*.43,b['h']*.91,b['d']*.43
        k=len(verts)
        for dy in [0,h]:
            for i,j in [(-1,1),(1,1),(1,-1),(-1,-1)]:
                verts.append(axis((x+w*i,y+dy,z+d*j)))
        faces.extend([(k+i,k+(i+1)%4,k+4+(i+1)%4,k+4+i) for i in range(4)])
        faces.append((k+4,k+5,k+6,k+7))
    stuff=mesh('Furniture proxies',verts,faces)
    stuff.data.materials.append(material('prop'))
    size=data['resolution']
    target=bpy.data.images.new('Indirect',width=size,height=size,alpha=False,float_buffer=True,is_data=True)
    quads=data['faces']
    obj=mesh('Shell',[axis(p) for f in quads for p in f['p']],[tuple(range(i*4,i*4+4)) for i in range(len(quads))])
    geo=obj.data
    uv=geo.uv_layers.new(name='Irradiance')
    for mat in albedo:
        geo.materials.append(material(mat,target))
    for poly,face in zip(geo.polygons,quads):
        poly.material_index=list(albedo).index(face['m'])
        for index,coords in zip(poly.loop_indices,face['uv']):
            uv.data[index].uv=coords
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    def pass_of(filters):
        bpy.ops.object.bake(type='DIFFUSE',pass_filter=filters,use_clear=True,margin=2,margin_type='EXTEND',target='IMAGE_TEXTURES')
        px=np.empty(size*size*4,dtype=np.float32)
        target.pixels.foreach_get(px)
        return px.reshape(size,size,4)[::-1,:,:3].copy()
    rgb=pass_of({'INDIRECT','DIRECT'})
    sun=data.get('sun')
    if sun:
        # The sun alone, and only what it throws back: its direct light is drawn live.
        for obj_ in bpy.context.scene.objects:
            if obj_.type=='LIGHT': obj_.hide_render=True
        scene.world.node_tree.nodes['Background'].inputs[1].default_value=0
        ray=bpy.data.lights.new(name='Sun',type='SUN')
        ray.energy=sun['power'];ray.angle=.01
        code=sun['colour'].lstrip('#')
        ray.color=[((int(code[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)]
        b,u=math.radians(sun['bearing']),math.radians(sun['up'])
        way=mathutils.Vector(axis((math.cos(b)*math.cos(u),math.sin(u),math.sin(b)*math.cos(u))))
        lamp=bpy.data.objects.new('Sun',ray)
        lamp.rotation_mode='QUATERNION';lamp.rotation_quaternion=way.to_track_quat('Z','Y')
        bpy.context.collection.objects.link(lamp)
        rgb+=pass_of({'INDIRECT'})
    finite=rgb[np.isfinite(rgb) & (rgb>0)]
    if len(finite)<size*size*.1:
        raise ValueError('Invalid bake for '+name)
    # 0..4 as plain numbers. clean-light.py takes out the grain and writes the picture the game loads.
    path=args.out/(name+'.npy')
    np.save(path,np.clip(rgb*.25,0,1).astype(np.float16))
    print('Baked',name,'in',round(time.monotonic()-start,1),'s | KiB',path.stat().st_size//1024,'| P10 P50 P95 P99',np.round(np.percentile(finite,[10,50,95,99]),3),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('inputs',nargs='+',type=Path)
    parser.add_argument('--out',type=Path,default=Path('work/qa/rooms/raw'))
    parser.add_argument('--threads',type=int,default=3)
    parser.add_argument('--samples',type=int,default=48)
    opts=parser.parse_args()
    opts.out.mkdir(parents=True,exist_ok=True)
    for source in opts.inputs:
        bake(source,opts)
