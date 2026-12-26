/** The chase camera, first-person view and virtual timing gates for the city trials. */
import * as T from 'three'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { angle, clamp } from '../util'
import type { Gate } from './courses'
import type { Pilot } from './pilot'
import { boom } from './explore'
import { ghostAt, type Pose, type TrialRecord } from './trialLog'

/** One draw for the live aperture. The luminous edge, sector marks and transparent
 * centre are on a plane in the city and are occluded by buildings. */
function makeGate(active: boolean) {
  const material = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, current: { value: active ? 1 : 0 } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `
    varying vec2 unit;
    void main(){
      unit=position.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    uniform float t,current;
    varying vec2 unit;
    void main(){
      float r=length(unit), a=atan(unit.y,unit.x)/6.28318531+.5;
      float aa=max(.002,fwidth(r)*.65);
      float stroke=1.-smoothstep(.013,.022+aa,abs(r-1.));
      float gap=smoothstep(.04,.065,abs(fract(a*4.+.5)-.5));
      float arc=(1.-smoothstep(.014,.023+aa,abs(r-.943)))*gap;
      float tick=step(.92,fract(a*36.))*(1.-smoothstep(.034,.04+aa,abs(r-1.06)));
      float cap=(1.-gap)*(1.-smoothstep(.034,.043+aa,abs(r-.97)));
      float glow=.28*exp(-abs(r-.99)*16.)*(.93+.07*sin(5.*t));
      float alpha=max(stroke,max(arc*.56,max(tick*.8,cap)))+glow;
      vec3 base=mix(vec3(.3,1.45,1.8),vec3(2.9,1.28,.23),current);
      vec3 color=mix(base,vec3(3.1,2.7,1.8),max(stroke*.63,cap));
      gl_FragColor=vec4(color,min(1.,alpha)*mix(.45,.96,current));
    }`,
  })
  const radius = 1.32
  const mesh = new T.Mesh(new T.PlaneGeometry(2 * radius, 2 * radius), material)
  mesh.name = active ? 'Timing gate' : 'Next gate'
  mesh.visible = false
  return {
    mesh,
    update(gate: Gate | undefined, time: number) {
      mesh.visible = !!gate
      if (!gate) return
      mesh.position.set(gate.x, gate.y, gate.z)
      mesh.rotation.y = Math.atan2(gate.fx, gate.fz)
      mesh.scale.setScalar(gate.radius)
      material.uniforms.t.value = time
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

/** A light outline of the best flight. No second set of vehicle textures, sounds or targets. */
function makeGhost() {
  const vertices: number[] = []
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3,
      x = 1.65 * Math.sin(a),
      z = -1.65 * Math.cos(a)
    vertices.push(0, 0, 0, x, 0, z)
    for (let j = 0; j < 20; j++) {
      const b = (j * Math.PI) / 10,
        c = ((j + 1) * Math.PI) / 10
      vertices.push(
        x + 0.74 * Math.sin(b),
        0,
        z + 0.74 * Math.cos(b),
        x + 0.74 * Math.sin(c),
        0,
        z + 0.74 * Math.cos(c),
      )
    }
  }
  vertices.push(-0.5, 0, 0.6, 0, 0.1, -1.2, 0, 0.1, -1.2, 0.5, 0, 0.6, 0.5, 0, 0.6, -0.5, 0, 0.6)
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  const wire = new T.LineBasicMaterial({
    color: new T.Color(0.17, 2.3, 2.9),
    opacity: 0.75,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.LineSegments(shape, wire)
  const pose: Pose = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0 }
  mesh.name = 'Personal best'
  mesh.visible = false
  return {
    mesh,
    update(time: number, from: T.Vector3, best?: TrialRecord) {
      mesh.visible = !!best && ghostAt(best.track, time, pose)
      if (!mesh.visible) return
      mesh.position.set(pose.x, pose.y, pose.z)
      mesh.rotation.set(pose.pitch, -pose.yaw, pose.roll, 'YXZ')
      const distance = mesh.position.distanceTo(from)
      wire.opacity = 0.84 * clamp((distance - 2.1) / 4)
      mesh.visible = distance > 2.1
    },
    dispose() {
      mesh.removeFromParent()
      shape.dispose()
      wire.dispose()
    },
  }
}

export function makeKiteRig(stage: Stage<MetroCity>, pilot: Pilot) {
  const { camera, scene } = stage
  const { state: s, course } = pilot
  const craft = stage.unit('lifter', 0, {
    id: 'city-pilot',
    kind: 'drone',
    name: 'Kite 6',
    side: 'friendly',
    hp: 180,
    aloft: true,
    nonCombat: true,
  })
  const root = craft.craft.root
  const gate = makeGate(true),
    after = makeGate(false),
    ghost = makeGhost()
  scene.add(gate.mesh, after.mesh, ghost.mesh)
  const aim = new T.Vector3(),
    ray = new T.Vector3(),
    dir = new T.Vector3()
  let yaw = 0,
    tilt = 0,
    arm = 0,
    zoom = 1,
    fresh = true
  function update(dt: number, firstPerson: boolean, record?: TrialRecord) {
    const survey = s.phase === 'roam',
      race = s.phase === 'racing'
    const t = stage.state.time
    const sway = Math.sin(t * 2.15) * 0.045 + Math.sin(t * 3.74) * 0.025
    craft.place(s.x, s.y + sway, s.z, s.yaw)
    root.rotation.set(s.pitch, -s.yaw, s.roll, 'YXZ')
    craft.state.throttle = s.throttle
    craft.state.lamps = 1
    const next = survey ? undefined : course.gates[s.gate]
    gate.update(next, t)
    after.update(survey ? undefined : course.gates[s.gate + 1], t)
    ghost.update(pilot.time(), root.position, race ? record : undefined)
    const approach = next ? Math.hypot(s.x - next.x, s.z - next.z) : 0
    const sight = s.assist && next ? Math.atan2(next.y - s.y, Math.max(45, approach)) : 0
    const facing = s.yaw,
      targetTilt = clamp(s.tilt + sight * 0.71 - (firstPerson ? 0.044 : 0.087), -1.14, 0.96)
    yaw = fresh || firstPerson ? facing : yaw + angle(facing - yaw) * (1 - Math.exp(-dt * 13))
    tilt = fresh ? targetTilt : tilt + (targetTilt - tilt) * (1 - Math.exp(-dt * 9))
    const top = clamp(s.speed / 38)
    zoom = fresh ? top : zoom + (top - zoom) * (1 - Math.exp(-dt * 4))
    dir.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.cos(yaw) * Math.cos(tilt))
    camera.up.set(0, 1, 0)
    root.visible = !firstPerson
    if (firstPerson) {
      camera.position.copy(root.position).addScaledVector(dir, 0.52)
      camera.position.y -= 0.26
      camera.fov = 81 + zoom * 6
    } else {
      // The arm follows orientation, never position. Shrink it immediately at
      // a wall and ease it out again. When very tight, use the nose camera.
      ray.copy(dir).negate()
      ray.y += 0.375
      ray.normalize()
      const goal = boom(root.position, ray, 13 + zoom * 3, 1.5, stage.surface, stage.world.obstacle)
      arm = fresh ? goal : Math.min(goal, arm + (goal - arm) * (1 - Math.exp(-dt * 5)))
      camera.position.copy(root.position).addScaledVector(ray, arm)
      if (arm < 4) {
        root.visible = false
        camera.position.copy(root.position)
      }
      camera.fov = 62 + zoom * 9
    }
    camera.near = firstPerson ? 0.15 : 0.34
    camera.lookAt(aim.copy(camera.position).addScaledVector(dir, 100))
    camera.rotateZ(s.roll * (firstPerson ? 0.17 : 0.072))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    stage.state.near = 340
    stage.state.limit = 1850
    stage.draw(dt, root.position, 142 + 96 * zoom)
    fresh = false
  }
  return {
    craft,
    ghost: ghost.mesh,
    update,
    reset() {
      fresh = true
    },
    dispose() {
      gate.dispose()
      after.dispose()
      ghost.dispose()
      stage.remove(craft)
    },
  }
}
export type KiteRig = ReturnType<typeof makeKiteRig>
