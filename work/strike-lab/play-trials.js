// Drive the real input listeners. The pilot reads only the current waypoint, aircraft and next bend.
const ok=(x,msg)=>{if(!x)throw new Error(msg)}
const click=async name=>p.getByRole('button',{name,exact:true}).click({timeout:6000})
const city=process.env.CITY||'caldera'
const hz=Number(process.env.RATE||30)
const photos=process.env.PHOTOS!=='0'
const next=async(label)=>{if(photos)await snap(label)}
const step=(n=1)=>p.evaluate(([n,dt])=>{
 const st=bench.flight.stage.state
 for(let i=0;i<n;i++){st.quiet=i<n-1;bench.step(dt)}
 st.quiet=false
},[n,1/hz])
const press=async k=>{await p.keyboard.press(k);await step()}
await p.setViewportSize({width:1440,height:900})
await p.evaluate(()=>document.fonts.ready)
if(process.env.QUALITY){await click('Settings');await click(process.env.QUALITY)}
await click('Free play')
await click('Kite 6 · Lifter')
await p.getByLabel('City',{exact:true}).selectOption(city)
if(process.env.WEATHER)await click(process.env.WEATHER)
await next('00-menu')
if(photos){
 await p.setViewportSize({width:970,height:615})
 await next('00-compact')
 await click('Open flight')
 await next('00-roam')
 await p.setViewportSize({width:1440,height:900})
 await click('Flight trials')
}
await click('Stage time trial')
await p.waitForFunction(()=>window.bench?.flight?.debug?.kite&&over()==='play',null,{timeout:120000})
const read=()=>p.evaluate(()=>{
 const {kite,stage,explore}=bench.flight.debug,{pilot}=kite,{state:s}=pilot
 return {phase:s.phase,time:pilot.time(),gate:s.gate,count:pilot.course.gates.length,loc:[s.x,s.y,s.z],active:kite.active,first:kite.view.first,photo:explore.active,
 visible:!!document.querySelector('.kt-hud:not([hidden])'),shots:bench.tools.mission.state.shots,units:stage.units.length,
 assist:s.assist,weather:stage.sky.state.name,mode:over(),obstacle:s.obstacle,status:kite.view.saved}
})
await step(3)
ok((await read()).phase==='ready','missing stage')
log('staged',city,await read())
await next('01-stage')
await press('Enter')
await step(hz)
await next('02-countdown')
await step(hz*2)
await next('03-start')
if(photos){
 await press('p');await next('04-pause')
 ok((await read()).mode==='pause','pause failed')
 await click('Resume');await step()
}
await p.evaluate(([hz,easy])=>{
 const {kite,stage}=bench.flight.debug, pilot=kite.pilot,s=pilot.state
 const held=new Set()
 const key=(code,down)=>{
   if(down===held.has(code))return
   dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
   if(down)held.add(code)
   else held.delete(code)
 }
 let touch=0
 window.flyToCheckpoint=(goal)=>{
   const started=pilot.time()
   for(let i=0;i<hz*16&&s.phase==='racing'&&s.gate<goal;i++){
     const n=pilot.next(),dx=n.x-s.x,dz=n.z-s.z,d=Math.hypot(dx,dz)
     const other=pilot.course.gates[s.gate+1]
     const angle=other?Math.acos(Math.max(-1,Math.min(1,(dx*(other.x-n.x)+dz*(other.z-n.z))/(Math.max(.02,d)*Math.hypot(other.x-n.x,other.z-n.z))))):0
     const err=n.y-s.y-s.vy*.42
     key('KeyW',true);key('KeyE',err>1);key('KeyQ',err< -1)
     key('Space',!easy&&d<32&&angle>1.04&&s.speed>17)
     key('ShiftLeft',!easy&&(d>55||angle<.6||s.speed<21))
     stage.state.quiet=true
     bench.step(1/hz)
     if(s.obstacle>0)touch++
   }
   stage.state.quiet=false
   if(s.phase!=='racing')for(const k of held)key(k,false)
   bench.step(0)
   return [s.gate,s.phase,+pilot.time().toFixed(2),touch,+(pilot.time()-started).toFixed(2)]
 }
},[hz,process.env.EASY==='1'])
const total=(await read()).count
for(let i=1;i<=total;i++){
 const [gate,phase,time,hits]=await p.evaluate(g=>flyToCheckpoint(g),i)
 if([1,6,9].includes(i))await next('05-gate-'+i)
 if(i===1&&photos){await press('c');await next('06-fpv')}
 if(i===4&&photos){await press('c');await press('m');await next('07-map');await press('m')}
 if(gate!==i){log('missed',await read());await snap('missed-'+i);throw Error('missed '+i)}
 if(i===total)log('finish',city,{time,hits,phase})
}
const done=await read()
await next('08-finish')
ok(done.phase==='finish'&&done.shots===0&&done.status.includes('saved'),'finish, weapon safety or save failed')
await press('Enter');await step(hz*3+5)
ok(await p.evaluate(()=>!!bench.flight.debug.kite.view.best),'no personal best after retry')
await step(hz*2);await next('09-ghost')
ok(await p.evaluate(()=>bench.flight.debug.kite.rig.ghost.visible),'ghost failed to appear')
await press('r')
ok(await p.evaluate(()=>bench.flight.debug.kite.pilot.state.penalty===3),'no time penalty')
await press('g')
ok((await read()).phase==='roam','open flight unavailable')
if(photos){
 await p.keyboard.down('w');await p.keyboard.down('e');await step(hz*2);await p.keyboard.up('w');await p.keyboard.up('e')
 await next('10-open')
 await press('o');await step(8)
 ok((await read()).photo,'photo missing')
 await next('11-photo')
 await press('o')
 ok(!(await read()).photo,'photo not dismissed')
 await press('h')
 ok(!(await read()).visible,'HUD still visible')
 await next('12-clean')
 await press('h')
}
await press('y');await step(3)
const patrol=await read()
ok(!patrol.active&&patrol.units===done.units-1&&patrol.shots===0,'airframe leaked or fired')
await next('13-patrol')
await press('y');await step(3)
ok((await read()).active,'aircraft not available from patrol')
await press('p')
await click('Quit to title')
ok(await p.locator('.kt-hud').count()===0,'trial UI leaked')
await p.reload()
await p.waitForFunction('window.ready')
await click('Free play');await click('Kite 6 · Lifter')
await p.getByLabel('City',{exact:true}).selectOption(city)
await next('14-best')
ok(!(await p.locator('.fp-tip').innerText()).includes('No time yet'),'time did not survive reload')
log('OK',city,done.status)
