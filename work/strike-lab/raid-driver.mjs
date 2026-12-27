/** Test operator. Reads the level/map, only acts via normal player inputs.
 * No teleports, inventory edits, collision overrides or damage exemptions. */
export function operator(game,{extra=true,peaceful=false}={}){
 const {player,eye,actors,state,plan,nav}=game
 const dir=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
 const dist=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
 const wrap=(x)=>Math.atan2(Math.sin(x),Math.cos(x))
 const chest=a=>({x:a.x,y:1.25,z:a.z})
 let path=[],last='-',nextRoute=0,lastPoint=0,prevPos={...player},wiggle=0
 return function think(){
  const use=game.interaction()
  const res={}
  
  const target=extra&&game.evac()&&!state.bonus?plan.items.at(-1):game.target()
  const goal=target===plan.exit?'exit':target.at||state.objective
  function aim(p,y=1.33){
   const yaw=wrap(dir(eye,p)-player.yaw)
   const pitch=Math.atan2(y-eye.y,dist(eye,p))-player.pitch
   res.yaw=Math.max(-.25,Math.min(.25,yaw));res.pitch=Math.max(-.18,Math.min(.18,pitch))
   return Math.abs(yaw)<.042&&Math.abs(pitch)<.042
  }
  const seen=actors.filter(a=>a.active&&['guard','officer'].includes(a.role)&&!['bound','down','yield','stunned'].includes(a.status)&&dist(a,player)<21&&nav.visible(eye,chest(a))).sort((a,b)=>dist(a,player)-dist(b,player))
  const a=seen[0]
  if(a){
   const on=aim(a,1.31)
   const risk=actors.some(b=>{
    if(a===b||!b.active||b.status==='down')return false
    const d=dist(player,b)
    return d<dist(player,a)&&Math.abs(wrap(dir(player,b)-dir(player,a)))<Math.asin(Math.min(1,.43/d))
   })
   if(risk&&on){
    res.aim=true
    if(!player.shout&&dist(a,player)<9.9)res.shout=true
    if(use?.kind==='arrest')res.use=true
    res.right=Math.sin(state.time*2.45)>0?1:-1
    return res
   }
   const force=peaceful||a.role==='officer'||dist(a,player)<4.3&&a.status!=='fight'
   res.aim=true
   if(force){
    if(dist(a,player)>7.7&&Math.abs(res.yaw)<.11)res.forward=1
    if(on&&!player.shout&&dist(a,player)<9.7)res.shout=true
    if(on&&a.status==='fight'&&player.stuns&&dist(a,player)>4&&dist(a,player)<8&&!state.grenade)res.stun=true
   }else if(on&&!risk){
    if(!game.equipment().ammo)res.reload=true
    else if(player.lift<.01)res.fire=res.tap=true
   }
   return res
  }
  if(player.health<=54&&player.meds){res.heal=true;return res}
  if(state.station){
   if(game.equipment().ammo<12)res.reload=true
   if(dist(target,player)<3.9&&nav.visible(eye,{...target,y:1.43},game.active().box))return res
  }
  if(use&&(use.kind==='free'||use.kind==='revive'||use.kind==='arrest'||use.kind==='leave'||use.kind==='item'&&(extra||use.id<game.intel.length))){
   res.use=true;return res
  }
  if(use?.kind==='door'&&Math.abs(wrap(dir(player,plan.doors[use.id])-player.yaw))<1.04){
   res.use=true;return res
  }
  if(state.time>lastPoint+.66){
   wiggle=dist(prevPos,player)<.16?wiggle+1:0
   prevPos={...player};lastPoint=state.time
  }
  if(player.reload>=0||player.healing>0)return res
  if(game.equipment().ammo<6&&game.equipment().reserve)res.reload=true
  if(goal!==last||state.time>=nextRoute||!path.length){
   path=nav.route(player,target);last=goal;nextRoute=state.time+.67
  }
  while(path.length>1&&dist(player,path[0])<.28)path.shift()
  const toward=path[0]||target
  if(dist(player,target)<1.88&&nav.visible(eye,chest(target),target.box)){
   aim(target)
   if(!state.station&&dist(player,target)<1&&game.evac()&&target===plan.exit)return res
   if(!state.station&&use?.kind!=='blocked'&&dist(player,target)>.8)res.forward=.5
  }else {
   aim(toward,1.635)
   res.forward=Math.abs(res.yaw)<.24?1:0
   if(wiggle)res.right=Math.sin(wiggle*2)*.93
  }
  return res
 }
}

