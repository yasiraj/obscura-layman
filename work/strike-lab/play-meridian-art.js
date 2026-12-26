// Capture the city selection stills from the actual game. Run with the Playwright lab.
const cities=['caldera','narrows','saffron','lumen','delta','vesta','ferrum','selene','cedar','axis']
const lighting=['dusk','day','dusk','night','day','day','dusk','day','storm','dusk']
for(const [i,city] of cities.entries()){
 if(process.env.CITY && !process.env.CITY.includes(city)) continue
 await p.evaluate(([city,weather])=>{Object.assign(hud.settings,{mode:'free',craft:'drone',quality:'high',city,weather});begin(hud.settings)},[city,lighting[i]])
 await p.waitForFunction(id=>window.bench?.flight?.stage?.world?.plan?.spec?.id===id&&over()==='play',city,{timeout:90000})
 const meta=await p.evaluate(()=>{
   const d=bench.flight.debug,s=d.stage,pc=s.world.plan
   const a=s.world.targets.find(t=>t.id==='landmark')
   hud.show('none')
   window.frameCity=(height,radius,angle,focus,fov)=>{
     const eye=s.camera.position
     const dest=a.position.clone();dest.y=pc.plaza.y+focus
     eye.set(dest.x+Math.sin(angle)*radius,pc.plaza.y+height,dest.z+Math.cos(angle)*radius)
     const cam=s.camera;cam.up.set(0,1,0);cam.lookAt(dest);cam.fov=fov;cam.near=1.25;cam.updateProjectionMatrix()
     s.look.sensor='colour'
     bench.renderer.info.reset()
     s.draw(.016,dest,radius*1.9)
     return [Math.round(s.surface(eye.x,eye.z)),bench.renderer.info.render.calls,bench.renderer.info.render.triangles]
   }
   return [pc.lots.length, pc.plaza, a.half.y*2]
 })
 log(city,meta)
 const h=meta[2]
 for (const [j,shot] of [
   [Math.max(128,h*.84),Math.max(247,h*1.75),-.7,h*.4,44],
   [Math.max(153,h*1.12),Math.max(346,h*2.1),2.28,h*.35,40],
   [365,570,.63,43,48],
   [Math.max(92,h*.71),Math.max(218,h*1.45),-2.14,h*.37,39],
   [Math.max(105,h*.86),Math.max(285,h*1.8),1.26,h*.31,40],
 ].entries()){
  const r=await p.evaluate(shot=>frameCity(...shot),shot);await snap(city+'-'+j);if(!j)log(city+' / draw',r)
 }
 await p.evaluate(()=>hud.on.quit())
}
