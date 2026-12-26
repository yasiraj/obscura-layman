// Walk through the actual game with keyboard input and a fixed step. The lab skips rasterisation between checkpoints.
const ids = process.env.OPERATIONS?.split(',') ?? await p.evaluate(async () => (await import('/src/strike/operations/briefs.ts')).operations.map(op=>op.id))
const start=+(process.env.FROM||1),end=+(process.env.TO||ids.length),difficulty=process.env.DIFFICULTY||'normal'
const pictures=process.env.PHOTOS?.split(',').map(Number)??[1,4,11,30]
let wins=0,failures=[]
for(const [i,id] of ids.entries()){
 if(i+1<start||i+1>end)continue
 const photo=pictures.includes(i+1)
 await p.evaluate(([id,difficulty])=>{Object.assign(hud.settings,{mode:'campaign',craft:'drone',quality:'high',operation:id,difficulty});begin(hud.settings)},[id,difficulty])
 await p.waitForFunction(id=>window.bench?.flight?.debug?.op?.id===id&&over()==='play',id,{timeout:60000})
 const meta=await p.evaluate(([dt,photo,style])=>{
   const {flight,step}=bench,d=flight.debug,{stage,run,kit,gimbal:cam,defence,field,director,op,observation:o}=d,s=run.state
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
     if(over()!=='play')return {done:true,history,summary:data(),result:flight.debrief(),frames:bench.renderer.info.memory,screen:over()}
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
       if(b.kind==='inspect'||b.kind==='search'){
         const pin=field.pins.find(p=>cam.current()===p.target)
         if(age>1.6&&s.visible>.37&&o.aligned){
          if(b.kind==='search'&&pin?.code!==b.code){if(cool<=0){tap('KeyT');cool=.55}}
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
 },[1/+(process.env.RATE||20),photo,process.env.STYLE])
 let result
 for(let n=0;n<150;n++){
  result=await p.evaluate(()=>walkFlight())
  if(result.pic){await snap(String(i+1).padStart(2,'0')+'-'+result.pic);continue}
  if(result.done)break
 }
 if(photo)await snap(String(i+1).padStart(2,'0')+'-end')
 const good=result?.result?.won&&result.screen==='result'
 if(good)wins++;else failures.push(id)
 log(good?'WON':'FAILED',id,JSON.stringify({meta,summary:result.summary,rating:result?.result?.rating,reason:result?.result?.reason,frames:result.frames,...(!good?{history:result?.history}:{})}))
 await p.evaluate(()=>{window.walkFlight=null;hud.on.quit()})
}
log('TOTAL',difficulty,wins,failures)
if(failures.length)process.exitCode=1
