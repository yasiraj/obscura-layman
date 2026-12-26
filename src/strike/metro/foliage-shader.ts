/** The leaf material: sprays face the viewer, and are lit by the sun and sky from their baked normals. */
import * as T from 'three'

export type Shared = {
  treeTime: { value: number }
  /** Camera position, also while the shadows are drawn */
  treeEye: { value: T.Vector3 }
  /** Cotangent of half the field of view */
  treeFocal: { value: number }
  treeSun: { value: T.Vector3 }
  /** Share of the sprays a tree keeps per unit of its size in the picture, and the least it ever keeps */
  treeFine: { value: T.Vector2 }
  treeNor: { value: T.Texture | null }
}

/** Sprays beyond this share are shrunk away: fewer and slightly larger ones far off, without any jump. */
export const KEEP = /* glsl */ `clamp(treeFocal*treeFine.x/max(1.,d),treeFine.y,1.)`

const vertexHead = /* glsl */ `
attribute vec2 card;
attribute vec4 info;
uniform float treeTime,treeFocal;
uniform vec3 treeEye,treeSun;
uniform vec2 treeFine;
`
/** Leaves `transformed` as the local point and `spray` as the corner offset in view metres. */
const vertexBody = /* glsl */ `
vec3 transformed=vec3(position);
vec2 spray=vec2(0.);
float seed=0.;
#ifdef USE_INSTANCING
vec3 at=instanceMatrix[3].xyz;
seed=fract(sin(dot(at.xz,vec2(12.9898,78.233)))*43758.5453);
if(info.z>.5&&info.z<1.5){
  float d=distance(at,treeEye),keep=${KEEP};
  float show=clamp((keep-info.y)*8.+step(info.y,treeFine.y-.02),0.,1.);
  spray=card*show*length(instanceMatrix[0].xyz)*inversesqrt(mix(1.,keep,.85));
}
// Wind: the whole crown leans, and every spray or frond tip trembles a little on its own.
float gust=sin(treeTime*1.3+at.x*.07+at.z*.11)*.014+sin(treeTime*2.7+at.x*.23)*.006;
transformed.xz+=gust*info.w*position.y;
transformed.xy+=info.w*.05*vec2(sin(treeTime*3.1+position.x*3.+seed*6.),sin(treeTime*2.3+position.z*3.));
#endif
`

/** Coverage that does not thin out as the picture gets smaller. */
const alphaHead = /* glsl */ `
float coverage(vec4 t,vec2 uv){
  vec2 s=uv*vec2(2048.,1024.),x=dFdx(s),y=dFdy(s);
  float level=max(0.,.5*log2(max(dot(x,x),dot(y,y))));
  return t.a*(1.+level*.32);
}
`

export function leafMaterial(map: T.Texture, shared: Shared) {
  const material = new T.MeshLambertMaterial({ map, side: T.DoubleSide })
  material.alphaToCoverage = true
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${vertexHead}varying vec4 vInfo;varying vec3 vCrown;varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `${vertexBody}
vInfo=info;vSeed=seed;
vCrown=normal;
#ifdef USE_INSTANCING
vCrown=normalize(mat3(instanceMatrix)*vCrown);
#endif
vCrown=normalize(mat3(viewMatrix)*vCrown);`,
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nmvPosition.xy+=spray;gl_Position=projectionMatrix*mvPosition;',
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
#ifdef USE_SHADOWMAP
// The shadow is looked up a little towards the sun, or each spray would shade itself.
worldPosition.xyz+=transpose(mat3(viewMatrix))*vec3(spray,0.)+treeSun*(info.z>.5?1.6:.5);
#endif`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D treeNor;varying vec4 vInfo;varying vec3 vCrown;varying float vSeed;\n${alphaHead}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec4 leaf=texture2D(map,vMapUv);
float a=coverage(leaf,vMapUv);
if(vInfo.z<.5)a=1.;
a=clamp((a-.42)/max(fwidth(a),.001)+.5,0.,1.);
if(a<.02)discard;
vec3 albedo=leaf.rgb;
// Flowers are the pale parts of their sprays: they take the city's blossom colour.
float petal=smoothstep(.22,.45,dot(albedo,vec3(.33)));
float lum=dot(albedo,vec3(.2126,.7152,.0722));
#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)||defined(USE_INSTANCING_COLOR)
albedo=mix(albedo*mix(vec3(1.),vColor.rgb,vInfo.z<.5?0.:1.),lum*1.25*vColor.rgb,petal);
#endif
// Young, old and dry leaves differ from tree to tree.
if(vInfo.z>.5)albedo*=mix(vec3(.82,.94,1.02),vec3(1.22,1.06,.8),fract(vSeed*7.31))*(.82+.36*fract(vSeed*3.17));
// Leaves seen from far off are greyer than one in the hand; old palm fronds are straw brown.
if(vInfo.z>.5)albedo=mix(albedo,vec3(dot(albedo,vec3(.2126,.7152,.0722))),.14*(1.-petal));
if(vInfo.z>1.5)albedo=mix(albedo,dot(albedo,vec3(.2126,.7152,.0722))*vec3(2.3,1.55,.8),vInfo.y);
diffuseColor.rgb=albedo*vInfo.x;
diffuseColor.a=a;`,
      )
      // The tint is applied above, to leaves only.
      .replace('#include <color_fragment>', '')
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 bumps=texture2D(treeNor,vMapUv).rgb*2.-1.;
if(vInfo.z>.5&&vInfo.z<1.5){
  vec3 face=vec3(bumps.xy,sqrt(max(.05,1.-dot(bumps.xy,bumps.xy))));
  normal=normalize(vCrown*1.25+face*.75);
}else normal=normalize(vCrown);`,
      )
      // Light wraps round the leaves and comes through them.
      .replace(
        '#include <lights_lambert_pars_fragment>',
        T.ShaderChunk.lights_lambert_pars_fragment.replace(
          'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
          `float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + .45 ) / 1.45 );
  dotNL = dotNL * 1.15 + pow( saturate( -dot( geometryViewDir, directLight.direction ) ), 3. ) * .9;`,
        ),
      )
  }
  material.customProgramCacheKey = () => 'foliage'
  return material
}

export function leafShadow(map: T.Texture, shared: Shared) {
  const material = new T.MeshDepthMaterial({ side: T.DoubleSide, map })
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead}varying float vKind;`)
      .replace('#include <begin_vertex>', `${vertexBody}vKind=info.z;`)
      // In the shadow pass the view is the sun's, so every spray turns its full face to the light.
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nmvPosition.xy+=spray*1.2;gl_Position=projectionMatrix*mvPosition;',
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vKind;\n${alphaHead}`)
      .replace('#include <map_fragment>', 'if(vKind>.5&&coverage(texture2D(map,vMapUv),vMapUv)<.45)discard;')
  }
  material.customProgramCacheKey = () => 'foliage-shadow'
  return material
}
