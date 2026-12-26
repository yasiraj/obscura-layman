// Walk through the actual game with keyboard input and a fixed step. The lab skips rasterisation between checkpoints.
const dispatch=process.env.MODE==='dispatch'
const calls=process.env.MODE==='calls'
const ids = process.env.OPERATIONS?.split(',') ?? (calls ? ['caldera','saffron'] : await p.evaluate(async d => (d?(await import('/src/strike/operations/dispatch.ts')).dispatches:(await import('/src/strike/operations/briefs.ts')).operations).map(op=>op.id),dispatch))
const start=+(process.env.FROM||1),end=+(process.env.TO||ids.length),difficulty=process.env.DIFFICULTY||'normal'
const pictures=process.env.PHOTOS?.split(',').map(Number)??[1,4,11,30]
let wins=0,failures=[]
for(const [i,id] of ids.entries()){
 if(i+1<start||i+1>end)continue
 const photo=pictures.includes(i+1)
 await p.evaluate(([id,difficulty,dispatch,calls,weather])=>{
   Object.assign(hud.settings,{mode:calls?'free':dispatch?'dispatch':'campaign',craft:'drone',quality:'high', [calls?'city':dispatch?'dispatch':'operation']:id,difficulty,weather})
   delete hud.settings.kite
   begin(hud.settings)
 },[id,difficulty,dispatch,calls,process.env.WEATHER??'day'])
 await p.waitForFunction(([id,calls])=>{
   const op=window.bench?.flight?.debug?.op
   return (calls?op?.city.id:op?.id)===id&&over()==='play'
 },[id,calls],{timeout:120000})
 const meta=await p.evaluate(async ([dt,photo,style,calls,total])=>{
   const {flight,step}=bench,d=flight.debug,{stage,run,kit,gimbal:cam,defence,field,director,op,observation:o}=d,s=run.state
   const initial=stage.units.length
   const expected=calls?(total||((await import('/src/strike/operations/lifeline.ts')).hasHarbour(op.city.id)?7:6)):0
   const callsSeen=[]
   const held=new Set()
   const key=(code,down)=>{dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}));down?held.add(code):held.delete(code)}
   const tap=k=>{key(k,true);key(k,false)}
   let beat=-1,age=0,film=0,lastTry=-1,action=0,locked='',cool=0
   const history=[],pics=new Set()
   const save=(pic)=>{if(!photo||pics.has(pic))return false;pics.add(pic);stage.state.quiet=false;step(dt);return true}
   const data=()=>({index:s.index+1,kind:run.current().kind,time:Math.round(s.time),left:Math.round(s.left),defended:s.defended,jammed:s.jammed,leaks:s.leaks,vehicles:s.fleet,misses:s.misses,distance:+s.travel.toFixed(3),signal:Math.round(s.signal)})
   window.walkFlight=()=>{
    stage.state.quiet=true
    for(let n=0;n<1000;n++) {
     if(over()!=='play')return {done:true,history,summary:data(),result:(()=>{const {won,rating,reason,replay}=flight.debrief();return {won,rating,reason,events:replay?.events.length,samples:replay?.frames.length}})(),frames:bench.renderer.info.memory,screen:over()}
     if(calls && !s.onCall){
       for(const k of held)key(k,false)
       if(d.completed!==callsSeen.length||stage.state.crew.length||stage.units.length!==initial||stage.world.root.userData.rescueWater||bench.tools.mission.state.shots)throw Error('Call, equipment, or ammo issue '+JSON.stringify({callsSeen,done:d.completed,crew:stage.state.crew.length,units:stage.units.length,initial,shots:bench.tools.mission.state.shots}))
       if(d.completed===expected){
         stage.state.quiet=false
         step(dt)
         return {done:true,screen:over(),result:{won:true},summary:{callsSeen},frames:bench.renderer.info.memory}
       }
       tap('KeyI');step(dt)
       if(!s.onCall||!d.incident||kit.active())throw Error('No safe call')
       callsSeen.push(d.incident.name)
       beat=-1
       continue
     }
     if(calls&&kit.active())throw Error('Weapons enabled while rescuing')
     const b=run.current()
     const keep=new Set()
     if(director.active){
       film+=dt
       const name=s.outcome!=='active'?s.outcome:s.index===0?'intro':'turn'
       if(film>1.4&&save(name))return {pic:name}
       if(name==='intro'&&film>5.7&&save('intro-2'))return {pic:'intro-2'}
       if(film>(photo?(name==='intro'?6:1.7):.48))tap('Space')
     } else {
       film=0
       if(beat!==s.index){beat=s.index;history.push(data());age=0;lastTry=-1;action=0;cool=0}
       age+=dt;cool-=dt
       if(age>1.35&&save(beat+'-'+b.kind))return {pic:beat+'-'+b.kind}
       if('sensor' in b && b.sensor!==stage.look.sensor)tap('KeyV')
       if((b.kind==='drive'||b.kind==='watch')&&!s.moving&&s.travel+0.00001<b.to&&age>1.55)tap('KeyC')
       if(b.kind==='choice'&&age>1.6)tap('Digit2')
       if(b.kind==='airlift'&&!s.launched&&o.aligned&&age>1.6)tap('KeyE')
       if(b.kind==='locate' && age>1.6){
         const pos=field.focus().position,dx=pos.x-cam.aim.x,dz=pos.z-cam.aim.z
         if(Math.hypot(dx,dz)<39){
           if(cam.current()!==field.focus()&&cool<=0){tap('KeyT');cool=.4}
           if(o.aligned&&s.visible>.4)keep.add('KeyE')
         }else{
           if(Math.abs(dx)>12)keep.add(dx>0?'KeyD':'KeyA')
           if(Math.abs(dz)>12)keep.add(dz>0?'KeyS':'KeyW')
         }
       }
       if(b.kind==='lifeline' && age>1.6) {
         const f=s.lifeline.state, swimmer=f.people[f.selected]
         const dx=swimmer.x-f.x-f.windX*.95,dz=swimmer.z-f.z-f.windZ*.95
         if(f.saved<b.count && !f.pack.active){
           if(Math.hypot(dx,dz)<9)keep.add('ShiftLeft')
           for(const [d,l,r] of [[dx-f.vx*.19,'KeyA','KeyD'],[dz-f.vz*.19,'KeyW','KeyS']]){
             if(Math.abs(d)>.55)keep.add(d>0?r:l)
           }
           if(f.ready&&Math.hypot(swimmer.x-f.aimX,swimmer.z-f.aimZ)<f.radius*.45)tap('KeyE')
         }
         if(f.pack.active && f.pack.age>.8 && save(beat+'-float'))return {pic:beat+'-float'}
         if(f.saved && !f.pack.active && f.cooldown>.55 && save(beat+'-secured'))return {pic:beat+'-secured'}
       }
       if(b.kind==='winch' && age>1.6){
         const w=s.winch.state
         for(const [d,l,r] of [[w.x+.33*w.vx,'KeyA','KeyD'],[w.z+.33*w.vz,'KeyW','KeyS']]){
           if(Math.abs(d)>.6)keep.add(d>0?l:r)
         }
         keep.add('KeyE')
         if(w.height<3&&save(beat+'-winch-final'))return {pic:beat+'-winch-final'}
       }
       if(b.kind==='inspect'||b.kind==='search'||b.kind==='signal'){
         const pin=field.pins.find(p=>cam.current()===p.target)
         if(age>1.6&&s.visible>.37&&o.aligned){
          if((b.kind==='search'&&pin?.code!==b.code)||(b.kind==='signal'&&pin?.code!==b.pattern)){if(cool<=0){tap('KeyT');cool=.55}}
          else keep.add('KeyE')
         }
       }
       if((b.kind==='link'||b.kind==='drop')&&age>1.6&&o.aligned&&!s.packageTime&&age-lastTry>.6&&Math.abs(run.meter().offset)<.085){tap('KeyE');lastTry=age}
       const all=defence.active(),aim=defence.selected()
       if(all.length){
        if(!aim){if(cool<=0){tap('KeyT');cool=.38}}
        else {
         if(kit.lock>=1&&save('threat'))return {pic:'threat'}
         if(defence.quiet()||style==='jam'||(!kit.ammo[1]||aim.duration-aim.time<3.5)&&!defence.jamWait) keep.add('KeyJ')
         else if(kit.lock>=1&&kit.display().weapons[1].ready>=1&&!stage.combat.shots.find(h=>h.alive&&h.target===aim.u.target))tap('Space')
        }
       }else if((b.kind==='drive'||b.kind==='watch'||b.kind==='airlift'&&s.launched)&&cam.current()!==field.anchor()&&cool<=0){tap('KeyG');cool=.2}
     }
     for(const code of [...held])if(!keep.has(code))key(code,false)
     for(const code of keep)if(!held.has(code))key(code,true)
     step(dt)
    }
    return {done:false,summary:data()}
   }
   return {n:op.number,label:op.name,length:Math.round(d.convoy.length),time:run.total}
 },[1/+(process.env.RATE||20),photo,process.env.STYLE,calls,Number(process.env.TOTAL||0)])
 let result
 for(let n=0;n<150;n++){
  result=await p.evaluate(()=>walkFlight())
  if(result.pic){await snap(String(i+1).padStart(2,'0')+'-'+result.pic);continue}
  if(result.done)break
 }
 if(photo)await snap(String(i+1).padStart(2,'0')+'-end')
 if(process.env.REPLAY&&result.screen==='result'){
  const replay=p.locator('.rv-open'),panel=p.locator('.rv-panel'),event=p.locator('.rv-event')
  await replay.click({timeout:4000})
  await panel.waitFor({state:'visible'})
  const count=await event.count()
  const id=String(i+1).padStart(2,'0')
  if(!count||count!==result.result.events)throw Error('No replay')
  await p.locator('.rv-play').click()
  await p.waitForFunction(()=>+document.querySelector('.rv-seek').value>.45)
  await p.locator('.rv-play').click()
  await snap(id+'-replay')
  await event.nth(Math.floor(count/2)).click()
  await p.locator('.rv-follow').click()
  await p.locator('.rv-speed').click()
  await snap(id+'-zoom')
  const pos=p.locator('.rv-seek')
  await pos.focus()
  const before=+(await pos.inputValue())
  await p.keyboard.press('ArrowLeft')
  if(before>0&&+(await pos.inputValue())>=before)throw Error('No seek')
  await event.last().click()
  if(Math.abs(+await pos.inputValue() - result.summary.time)>1)throw Error('Replay duration')
  await p.keyboard.press('Escape')
  await panel.waitFor({state:'hidden',timeout:4000})
  log('REPLAY',id,count+' moments',result.result.samples+' samples')
 }
 const good=result?.result?.won&&result.screen===(calls?'play':'result')
 if(good)wins++;else failures.push(id)
 log(good?'WON':'FAILED',id,JSON.stringify({meta,summary:result.summary,rating:result?.result?.rating,reason:result?.result?.reason,frames:result.frames,...(!good?{history:result?.history}:{})}))
 await p.evaluate(()=>{window.walkFlight=null;hud.on.quit()})
}
log('TOTAL',difficulty,wins,failures)
if(failures.length)process.exitCode=1
