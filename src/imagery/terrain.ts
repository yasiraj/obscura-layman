import * as T from 'three'
import { width, height } from '../geo'
import { metres, type Frame } from './simulation'

// Terrain and chart originate from the same warped raster. The displacement map
// stores sqrt(elevation / 3400). The water mask opens the mesh over the sea.
export function makeTerrain(chart: T.Texture, relief: T.Texture) {
  chart.anisotropy = 4
  const origin = new T.Vector2()
  const region = new T.Vector2(width * metres, height * metres)
  const shader = new T.ShaderMaterial({
    uniforms: {
      chart: { value: chart },
      relief: { value: relief },
      origin: { value: origin },
      region: { value: region },
    },
    vertexShader: `
   uniform sampler2D relief;
   uniform vec2 region;
   uniform vec2 origin;
   varying vec2 groundUV;
   varying float elevation;
   void main(){
     groundUV=uv;
     float h=texture2D(relief,uv).r;
     elevation=h*h*3400.;
     vec2 p=vec2(uv.x,1.-uv.y)*region-origin;
     gl_Position=projectionMatrix*viewMatrix*vec4(p.x,elevation-1.,p.y,1.);
   }`,
    fragmentShader: `
   uniform sampler2D chart;
   uniform sampler2D relief;
   uniform vec2 origin;
   uniform vec2 region;
   varying float elevation;
   varying vec2 groundUV;
   void main(){
    vec3 rgb=texture2D(chart,groundUV).rgb;
    float el=texture2D(relief,groundUV).r;
    float dirt=smoothstep(-.076,-.006,rgb.r-rgb.b);
    float m=max(dirt, smoothstep(.018,.117,el));
    if(elevation<.005 || m<.03)discard;
    float shade=.94+el*.116;
    vec3 surface=rgb*rgb*vec3(1.34,1.63,1.16)*shade+vec3(.007,.013,.016);
    vec2 p=vec2(groundUV.x,1.-groundUV.y)*region-origin;
    float haze=smoothstep(1000.,29500.,length(p))*(1.-smoothstep(3000.,200000.,cameraPosition.y));
    vec3 light=mix(vec3(.029,.089,.135),surface,m);
    gl_FragColor=vec4(mix(light,vec3(.43,.552,.69),.63*haze),1.);
    #include <colorspace_fragment>
   }`,
    side: T.DoubleSide,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 560, 435), shader)
  mesh.frustumCulled = false
  mesh.name = 'Asteria · coastal relief'
  function update(f: Frame, span: number) {
    origin.set(f.point[0] * metres, f.point[1] * metres)
    mesh.visible = span > 1800
  }
  return { mesh, update }
}
