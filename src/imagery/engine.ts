import * as T from 'three'
import spectrumURL from '../assets/spectrum.png'
import elevationURL from '../assets/elevation.png'
import chartURL from '../assets/satellite.webp'
import { initialTime } from '../geo'
import type { Stage } from '../range/stage'
import type { Entity } from '../model'
import { makeOcean } from './ocean'
import { makeTerrain } from './terrain'
import { makeEncoder } from './grade'
import { disposeObject } from './fabrication'
import { makeVessel } from './vessel'
import { frame, hfov, radians, degrees, type Frame, type Optics } from './simulation'

export type DroneFactory = () => { root: T.Group; animate: (t: number, az: number, dep: number) => void }

export async function createEngine(
  canvas: HTMLCanvasElement,
  droneFactory?: DroneFactory,
  exporting = false,
  stage?: Stage,
) {
  const loader = new T.TextureLoader()
  const [spectrum, relief, chart] = await Promise.all(
    [spectrumURL, elevationURL, chartURL].map((path) => loader.loadAsync(path)),
  )
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: exporting,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.setClearColor('#b3c8d7', 1)
  renderer.outputColorSpace = T.SRGBColorSpace
  function makeOutput(samples: number) {
    const target = new T.WebGLRenderTarget(4, 4, { samples, colorSpace: T.SRGBColorSpace, depthBuffer: true })
    return { target, encode: makeEncoder(target.texture) }
  }
  const primary = makeOutput(exporting ? 4 : 2)
  // One additional, small render target is reused for both synchronized previews.
  // All cameras share the model, textures, simulation time and a single GL context.
  let secondary: ReturnType<typeof makeOutput> | null = null
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 16 / 9, 1, 60000)
  const ambient = new T.HemisphereLight('#ecf3fe', '#a9b6cc', 1.83)
  const sunDirection = new T.Vector3(0.865, 0.889, 0.403).normalize()
  const sun = new T.DirectionalLight('#fff1d9', 2.25)
  sun.position.copy(sunDirection).multiplyScalar(600)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(exporting ? 4096 : 2048)
  sun.shadow.radius = 1.7
  sun.shadow.bias = -0.00009
  sun.shadow.normalBias = 0.071
  sun.shadow.camera.near = 45
  sun.shadow.camera.far = 1000
  const ocean = makeOcean(spectrum, sunDirection),
    terrain = makeTerrain(chart, relief)
  scene.add(ambient, sun, sun.target, ocean.mesh, terrain.mesh)
  const drone = droneFactory?.()
  const turret = drone?.root.getObjectByName('gimbal:elevation')
  const opticalCenter = new T.Vector3(),
    inverseAttitude = new T.Quaternion()
  if (drone) scene.add(drone.root)
  if (stage) scene.add(stage.root)
  let vessel: T.Group | undefined
  let activeId = ''
  function load(e: Entity, f: Frame) {
    if (e.id === activeId) return
    if (vessel) disposeObject(vessel)
    vessel = stage ? stage.make() : makeVessel(e)
    scene.add(vessel)
    activeId = e.id
    const span = f.size.length * 0.58 + 12
    const c = sun.shadow.camera
    c.left = -span
    c.right = span
    c.top = span
    c.bottom = -span
    c.updateProjectionMatrix()
    sun.shadow.normalBias = f.size.length < 50 ? 0.019 : 0.084
  }
  const center = new T.Vector3(),
    axisX = new T.Vector3(1, 0, 0),
    axisY = new T.Vector3(0, 1, 0)
  const temp = new T.Vector3(),
    dir = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3()
  function render(
    e: Entity,
    t: number,
    opt: Optics,
    width: number,
    height: number,
    preview?: CanvasRenderingContext2D,
  ) {
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
    const { target, encode } = preview ? (secondary ??= makeOutput(0)) : primary
    const ratio = preview ? Math.min(1, width / preview.canvas.width, height / preview.canvas.height) : 1
    const w = preview ? Math.max(1, Math.round(preview.canvas.width * ratio)) : width
    const h = preview ? Math.max(1, Math.round(preview.canvas.height * ratio)) : height
    if (target.width !== w || target.height !== h) target.setSize(w, h)
    const f = frame(e, t)
    const secs = t - initialTime
    const orbital = opt.mode === 'orbital',
      ext = opt.mode === 'external'
    const { drone: d, orbital: s, size } = f
    load(e, f)
    const factor = Math.min(3, 124 / size.length)
    vessel!.rotation.set(
      Math.sin(secs * 0.815) * 0.0027 * factor,
      -f.course,
      (0.006 * Math.sin(secs * 0.617 + 0.8) + 0.0018 * Math.sin(secs * 1.13)) * factor,
      'YXZ',
    )
    vessel!.position.y = 0.127 * Math.sin(secs * 0.823) + 0.068 * Math.cos(secs * 0.417)
    opticalCenter.set(d.x, d.y, d.z)
    if (drone) {
      drone.root.position.set(d.x, d.y, d.z)
      drone.root.rotation.set(d.pitch, -d.heading, -d.bank, 'YXZ')
      // Transform the desired line of sight into the banked airframe. The lens
      // is at the actual model's turret pivot, forward and below the airframe CG.
      turret?.getWorldPosition(opticalCenter)
      inverseAttitude.copy(drone.root.quaternion).invert()
      dir.set(0, size.aim, 0).sub(opticalCenter).normalize().applyQuaternion(inverseAttitude)
      drone.animate(t, Math.atan2(dir.x, -dir.z), -Math.asin(dir.y))
      drone.root.visible = ext || orbital
    }
    const aspect = w / h
    const horizontal = hfov(f, opt, aspect)
    const slopeX = Math.tan(horizontal * 0.5),
      slopeY = slopeX / aspect
    camera.aspect = aspect
    camera.fov = (2 * Math.atan(slopeY)) / radians
    camera.up.set(0, 1, 0)
    center.set(0, size.aim, 0)
    if (orbital) {
      camera.position.set(s.x, s.y, s.z)
      camera.up.set(0, 0, -1)
      const dist = camera.position.distanceTo(center)
      camera.near = Math.max(dist - 265000, 1000)
      camera.far = dist + 345000
      camera.lookAt(center)
    } else {
      camera.near = ext ? 0.48 : 4
      camera.far = 88000
      camera.position.copy(opticalCenter)
      if (ext) {
        camera.position.set(d.x, d.y, d.z)
        // Offset toward starboard and above the model. The airframe and the
        // onboard camera share their origin and bearing in both views.
        dir.copy(center).sub(camera.position).normalize()
        right.crossVectors(dir, axisY).normalize()
        up.crossVectors(right, dir).normalize()
        const boom = 17.8 / Math.min(1, Math.max(0.8, aspect))
        const phase = opt.orbit
        const back = boom * Math.cos(phase),
          across = boom * Math.sin(phase)
        const spread = aspect < 1 ? 0.49 : Math.min(1, aspect / 1.6)
        camera.position
          .addScaledVector(dir, -back)
          .addScaledVector(right, across + 7.31 * spread)
          .addScaledVector(up, 5.23 / Math.max(1, aspect / 1.94))
        if (Math.abs(phase) > 0.0001) {
          temp.set(d.x, d.y, d.z)
          center.lerp(temp, Math.min(1, Math.abs(phase) * 3.5))
        }
      }
      camera.lookAt(center)
      if (ext && !opt.orbit) {
        camera.rotateY(0.137 * Math.min(1, aspect))
        camera.rotateX(-0.095)
      }
      if (!ext) {
        // Stabilization residuals stay within a few pixels on the recorded sensor.
        camera.rotateY(0.00056 * Math.sin(secs * 1.42) + 0.00019 * Math.sin(secs * 7.84))
        camera.rotateX(0.0004 * Math.sin(secs * 1.93) + 0.00015 * Math.sin(secs * 8.7))
        camera.rotateZ(0.00138 * Math.cos(secs * 1.01))
      }
    }
    camera.rotateY(-Math.atan(opt.pan * slopeX))
    camera.rotateX(Math.atan(opt.tilt * slopeY))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const span = camera.position.distanceTo(center) * slopeX * 2
    const gsd = span / w
    stage?.paint(f)
    ocean.update(f, slopeX, slopeY, gsd)
    terrain.update(f, span)
    encode.update(w, h, t, opt.sensor, orbital)
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.setViewport(0, 0, w, h)
    renderer.render(encode.scene, encode.camera)
    // The GL viewport starts at bottom left. Copy the thumbnail immediately,
    // then the next angle (the full view is last) may reuse the canvas.
    if (preview)
      preview.drawImage(canvas, 0, height - h, w, h, 0, 0, preview.canvas.width, preview.canvas.height)
    camera.getWorldDirection(dir)
    const azimuth = degrees(Math.atan2(dir.x, -dir.z))
    const depression = -Math.asin(dir.y) / radians
    const projected = (x: number, y: number, z: number) => {
      temp.set(x, y, z).project(camera)
      return [(1 + temp.x) * 0.5, (1 - temp.y) * 0.5, temp.z] as const
    }
    const ship = projected(0, size.aim, 0)
    const droneScreen = opt.mode === 'drone' ? ([0.5, 0.5, 2] as const) : projected(d.x, d.y, d.z)
    const end = (k: number) =>
      projected(k * Math.sin(f.course) * size.length * 0.5, 0, -k * Math.cos(f.course) * size.length * 0.5)
    // +screen right / +screen up components of compass north.
    const north = Math.atan2(
      -right.copy(axisX).applyQuaternion(camera.quaternion).z,
      -up.copy(axisY).applyQuaternion(camera.quaternion).z,
    )
    const lens = [opticalCenter.x, opticalCenter.y, opticalCenter.z]
    return {
      f,
      lens,
      gsd,
      span,
      hfov: horizontal / radians,
      azimuth,
      depression,
      ship,
      droneScreen,
      bow: end(1),
      stern: end(-1),
      north,
      aspect,
    }
  }
  function dispose() {
    stage?.dispose()
    disposeObject(scene)
    disposeObject(primary.encode.scene)
    if (secondary) {
      disposeObject(secondary.encode.scene)
      secondary.target.dispose()
    }
    spectrum.dispose()
    chart.dispose()
    relief.dispose()
    primary.target.dispose()
    sun.shadow.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { render, dispose }
}
export type Engine = Awaited<ReturnType<typeof createEngine>>
export type Readout = ReturnType<Engine['render']>
