/** Camera-centred sea with wind waves, shoals, surf and image-based reflections. */
import * as T from 'three'
import type { Assets } from './assets'
import type { Sky } from './weather'
// The vertex shader displaces the sea with the blue channel of the wave atlas.
// Read this channel once, only for flights with objects riding the waves.
const swell = new WeakMap<HTMLImageElement, (u: number, v: number) => number>()
function sampleHeights(image: HTMLImageElement) {
  const cached = swell.get(image)
  if (cached) return cached
  const cv = document.createElement('canvas')
  const w = (cv.width = image.naturalWidth),
    h = (cv.height = image.naturalHeight)
  const ctx = cv.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const rgba = ctx.getImageData(0, 0, w, h).data
  const blue = new Float32Array(w * h)
  for (let i = 0; i < blue.length; i++) blue[i] = rgba[i * 4 + 2] / 255 - 0.5
  const read = (u: number, v: number) => {
    const x = (u - Math.floor(u)) * w - 0.5,
      y = (1 - v + Math.floor(v)) * h - 0.5
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j
    const i0 = (i + w) % w,
      i1 = (i + 1) % w,
      j0 = ((j + h) % h) * w,
      j1 = ((j + 1) % h) * w
    return (
      (1 - b) * ((1 - a) * blue[j0 + i0] + a * blue[j0 + i1]) +
      b * ((1 - a) * blue[j1 + i0] + a * blue[j1 + i1])
    )
  }
  swell.set(image, read)
  return read
}
/** `town`: rivers and harbours. Smaller waves, little surf, and a share of the open sea's colour. */
export function makeSea(assets: Assets, shore: T.Texture, extent: number, town?: number) {
  const rings = 150,
    spokes = 160
  const pos: number[] = [0, 0, 0],
    index: number[] = []
  for (let r = 1; r <= rings; r++) {
    const d = 1.2 * r + Math.pow(r / rings, 6.5) * 60000
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2
      pos.push(Math.cos(a) * d, 0, Math.sin(a) * d)
      const i = 1 + (r - 1) * spokes + s,
        j = 1 + (r - 1) * spokes + ((s + 1) % spokes)
      if (r === 1) index.push(0, j, i)
      else index.push(i - spokes, j, i, i - spokes, j - spokes, j)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  )
  geometry.setIndex(index)
  // Waves need little stretch filtering; the full amount costs more than the rest of the water together.
  const waves = assets.spectrum.clone()
  waves.anisotropy = 4
  const u = {
    // xy is the lifter's position, zw is the searchlight centre.
    rescueLight: { value: new T.Vector4() },
    launch: { value: new T.Vector4() },
    boatSpeed: { value: -1 },
    waves: { value: waves },
    shore: { value: shore },
    extent: { value: extent },
    seconds: { value: 0 },
    wind: { value: 1 },
    surfs: { value: town === undefined ? 1 : 0.42 },
    /** how far the water dissolves into haze at the horizon */
    mist: { value: 0.5 },
    deep: { value: new T.Color() },
    shallow: { value: new T.Color() },
  }
  const material = new T.MeshPhysicalMaterial({
    color: '#0a2c40',
    roughness: 0.1,
    metalness: 0,
    ior: 1.33,
    envMapIntensity: 1.15,
  })
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    const common = `uniform sampler2D waves,shore;uniform vec4 rescueLight,launch;uniform float boatSpeed;uniform float extent,seconds,wind,surfs;varying vec3 vSea;
vec3 wv(vec2 p,float d,vec2 v){return (texture2D(waves,(p+v*seconds)/d).rgb-.5);}
vec3 wg(vec2 p,float d,vec2 v,vec2 x,vec2 y){return textureGrad(waves,(p+v*seconds)/d,x/d,y/d).rgb-.5;}
float bed(vec2 p){vec2 q=p/extent+.5;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 1.;return textureLod(shore,q,0.).r;}`
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + common).replace(
      '#include <begin_vertex>',
      `vec3 transformed=position;vec2 g=position.xz+modelMatrix[3].xz;float far=1.-smoothstep(300.,1800.,length(position.xz));
float dp=smoothstep(.02,.4,bed(g));
transformed.y+=wind*dp*far*(wv(g,330.,vec2(3.1,-4.2)).b*2.3+wv(g,92.,vec2(-2.4,-1.8)).b*.95+wv(g,31.,vec2(1.2,.9)).b*.3);
vSea=vec3(g.x,transformed.y,g.y);`,
    )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 deep,shallow;uniform float mist;float seaFoam;\n' + common,
      )
      .replace(
        '#include <color_fragment>',
        `vec2 g=vSea.xz,gx=dFdx(g),gy=dFdy(g);float dist=length(cameraPosition-vSea);
#ifdef USE_FOG
// Water that is all haze needs no waves.
float slant=(cameraPosition.y-vSea.y)/dist;if(max(exp(-max(slant,0.)*24.)*smoothstep(150.,1900.,dist),smoothstep(3500.,24000.,vFogDepth))>.995){gl_FragColor=vec4(fogColor,1.);return;}
#endif
float depth=bed(g);
vec3 a=wv(g,330.,vec2(3.1,-4.2)),b=wv(g,92.,vec2(-2.4,-1.8)),c1=wv(g,31.,vec2(1.2,.9)),d1=vec3(0.),e1=wv(g,1900.,vec2(4.,-5.));
float nearMix=1.-smoothstep(120.,900.,dist);if(dist<1300.)d1=wg(g,9.7,vec2(-.7,.5),gx,gy)*smoothstep(1300.,800.,dist);
float clear=0.;if(depth<.999){float reef=wg(g,210.,vec2(0.),gx,gy).b+wg(g,57.,vec2(0.),gx,gy).r*.6;clear=1.-smoothstep(.0,.95,depth+reef*.42*smoothstep(.04,.3,depth)*smoothstep(1.,.85,depth));}
vec3 sandy=mix(shallow,shallow*1.35+vec3(.05,.06,.035),smoothstep(.2,.0,depth));
diffuseColor.rgb=mix(deep*(1.+e1.b*.7),sandy,clear*clear*.8);
float surf=0.;if(depth<.2)surf=(.45+.55*smoothstep(-.12,.3,b.b+c1.r*.6))*smoothstep(.1,.0,depth+.035*sin(depth*95.-seconds*1.1+b.r*7.)+c1.b*.05);
surf*=surfs;
float caps=smoothstep(.36,.62,(a.b+b.b*.9+c1.b*.6+d1.b*.35)*wind*.55+.06*wind)*smoothstep(.25,.6,depth)*mix(1.,.22,smoothstep(250.,1500.,dist));
seaFoam=0.;if(surf+caps>.002){float froth=0.;if(caps>.002&&dist<1300.)froth=wg(g,4.1,vec2(.3,-.2),gx,gy).g*1.6;seaFoam=clamp(surf*(.55+d1.b*1.6+c1.r)+caps*(.35+d1.r*2.2+froth),0.,1.);}
// The searchlight scatters in foam and catches the shadowed sides of waves.
// Work in metres, so the beam and the launch wake stay put in both camera feeds.
if(boatSpeed>=0.){
 vec2 mast=g-launch.xy;
 float wakeX=abs(dot(mast,vec2(-launch.w,launch.z))),aft=-dot(mast,launch.zw);
 vec2 q=g-rescueLight.xy;
 float r=length(q), cone=length(g-rescueLight.zw);
 vec3 n=wg(g,3.8,vec2(.38,-.23),gx,gy);
 float grain=clamp(.5+d1.r*.83+n.r*.63,0.,1.);
 float blade=sin((r+d1.r*1.36+n.b*1.97+c1.b)*6.2-9.4*seconds);
 float wash=exp(-.36*(r-3.85)*(r-3.85))*smoothstep(.49,.93,grain+.12*blade+.24*c1.r)*.43;
 float hull=exp(-6.*pow(abs(wakeX-1.03),2.))*smoothstep(4.8,2.,abs(aft));
 float trail=smoothstep(3.,5.,aft)*(1.-smoothstep(4.,18.,aft))*(1.-smoothstep(.4,max(1.,2.+.27*aft),wakeX));
 float froth=(hull*.32+trail*boatSpeed*.61)*smoothstep(.07,.78,grain);
 seaFoam=clamp(seaFoam+wash+froth,0.,1.);
 float beam=(.58*exp(-.05*cone*cone)+.42*smoothstep(8.,4.3,cone+.22*n.g+.36*c1.g));
 float lobe=smoothstep(-.54,.59,d1.g*.6+c1.r+n.g*.32+b.g*.37);
 float sheen=pow(max(0.,(lobe-.2)*1.25),4.);
 vec3 pool=vec3(.029,.119,.138)*(.55+.45*lobe)+vec3(.21,.29,.31)*sheen;
 totalEmissiveRadiance+=beam*(pool+seaFoam*vec3(.39,.44,.45));
 totalEmissiveRadiance+=(vec3(.009,.019,.032)+vec3(.019,.024,.025)*lobe)*(.78+sheen*.78)
  +vec3(.14,.18,.2)*(wash+froth);
}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.87),seaFoam);`,
      )
      .replace(
        '#include <fog_fragment>',
        '#ifdef USE_FOG\nfloat fogFactor=max(1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth),smoothstep(3500.,24000.,vFogDepth));// The last strip of water is pure haze, so it meets the sky without a line.\nfloat low=(cameraPosition.y-vSea.y)/dist;fogFactor=max(fogFactor,exp(-max(low,0.)*24.)*smoothstep(150.,1900.,dist));fogFactor=max(fogFactor,mist*(1.-smoothstep(.006,.10,low))*smoothstep(700.,4000.,dist));gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);\n#endif',
      )
      // A sunset is far brighter than the painted sky: hold its mirror image near the haze colour, or low water turns white.
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n#ifdef USE_FOG\nfloat roof=max(fogColor.r,max(fogColor.g,fogColor.b))*.8;vec3 im=reflectedLight.indirectSpecular;float top=max(im.r,max(im.g,im.b));if(top>roof)reflectedLight.indirectSpecular=im*(roof+(top-roof)/(1.+(top-roof)/roof))/top;im=reflectedLight.directSpecular;top=max(im.r,max(im.g,im.b));roof*=5.;if(top>roof)reflectedLight.directSpecular=im*(roof+(top-roof)/(1.+(top-roof)/roof))/top;\n#endif',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(mix(.17+.16*smoothstep(900.,9000.,dist),.085,nearMix),.75,seaFoam);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 tilt=a.rg*.34+b.rg*.42+c1.rg*.4*(.4+.6*nearMix)+d1.rg*.34*nearMix+e1.rg*.1;if(surfs<.9)tilt*=mix(1.,.4,smoothstep(150.,900.,dist));tilt*=(.42+.34*wind)*mix(.4,1.,smoothstep(0.,.3,depth));
// Facets that would mirror the underside of the sky are hidden behind nearer waves at grazing angles.
vec3 toEye=normalize(cameraPosition-vSea);tilt*=clamp(toEye.y*2.6+.2,.2,1.);float lean=dot(tilt,toEye.xz);lean+=toEye.y*.4;tilt-=toEye.xz*.5*(lean-sqrt(lean*lean+.02*toEye.y*toEye.y+.0002))/max(.2,dot(toEye.xz,toEye.xz));
normal=normalize((viewMatrix*vec4(normalize(vec3(-tilt.x,1.,-tilt.y)),0.)).xyz);`,
      )
  }
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  // After the land, ships and buildings, so hidden water is never shaded.
  mesh.renderOrder = 900
  material.addEventListener('dispose', () => waves.dispose())
  const murk = new T.Color()
  const update = (t: number, eye: T.Vector3, sky: Sky) => {
    mesh.position.set(Math.round(eye.x / 4) * 4, -0.4, Math.round(eye.z / 4) * 4)
    u.seconds.value = t
    u.wind.value = sky.state.preset.wind * (town === undefined ? 1 : 0.5)
    u.mist.value = { day: 0.4, dusk: 0.6, night: 0.6, storm: 0.94 }[sky.state.name]
    // The painted sky is darker than its light map in bad weather and at night; mirror what is seen.
    material.envMapIntensity = 0.6 + 0.55 * Math.min(1, sky.state.preset.sky_)
    u.deep.value.set(sky.state.preset.deep)
    u.shallow.value.set(sky.state.preset.shallow)
    if (town !== undefined)
      for (const c of [u.deep.value, u.shallow.value]) {
        // Silt and depth: towards the olive-grey of its own brightness
        const l = c.r * 0.25 + c.g * 0.6 + c.b * 0.15
        c.lerp(murk.setRGB(l * 0.98, l * 1.06, l * 0.92), 1 - town)
      }
  }
  let field: ReturnType<typeof sampleHeights> | undefined
  /** Open water, within the fine part of the sea mesh. Same wind, speeds and phases as above. */
  function waterline(x: number, z: number, t: number, wind: number) {
    const wave = (field ??= sampleHeights(assets.spectrum.image as HTMLImageElement))
    return (
      -0.4 +
      wind *
        (town === undefined ? 1 : 0.5) *
        (2.3 * wave((x + t * 3.1) / 330, (z - t * 4.2) / 330) +
          0.95 * wave((x - t * 2.4) / 92, (z - t * 1.8) / 92) +
          0.3 * wave((x + t * 1.2) / 31, (z + t * 0.9) / 31))
    )
  }
  return {
    mesh,
    update,
    waterline,
    rescueLight: u.rescueLight.value,
    launch: u.launch.value,
    boatSpeed: u.boatSpeed,
  }
}
