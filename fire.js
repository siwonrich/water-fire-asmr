const canvas=document.querySelector('#hearth'),ctx=canvas.getContext('2d');
const layer=document.createElement('canvas'),brush=layer.getContext('2d');
layer.width=176;layer.height=134;
const pixels=brush.createImageData(layer.width,layer.height);
const noiseSize=128,field=new Float32Array(noiseSize*noiseSize);
for(let i=0;i<field.length;i++)field[i]=Math.random();
function noise(x,y){
 const a=Math.floor(x),b=Math.floor(y),ix=a&127,iy=b&127;
 let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
 const top=field[iy*128+ix]*(1-u)+field[iy*128+((ix+1)&127)]*u;
 const bottom=field[((iy+1)&127)*128+ix]*(1-u)+field[((iy+1)&127)*128+((ix+1)&127)]*u;
 return top+(bottom-top)*v;
}
let time=0,last=0,paused=false,embers=[],carry=0;
const freeze=document.querySelector('#freeze'),wood=document.querySelector('#wood'),crackle=document.querySelector('#crackle'),sound=document.querySelector('#sound');
const meter=document.querySelector('#level'),percent=document.querySelector('#powerText');
let fuel=0,heat=.08,litLogs=[],drag=null,soundOn=false;
let nextLog=5;
const volume=window.hearthVolume;
const bag=[];
let previous=-1;
function nextVariant(){
 if(!bag.length){
  for(let i=0;i<10;i++)bag.push(i);
  for(let i=9;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
  if(bag[9]===previous)[bag[9],bag[0]]=[bag[0],bag[9]];
 }
 previous=bag.pop();
 return previous;
}
const preview=wood.querySelector('.log-shape');
let upcoming=nextVariant();
function displayNext(){preview.style.backgroundImage='url(logs/'+upcoming+'.webp)'}
displayNext();
const logLife=144;
const ashBed=document.createElement('canvas');
ashBed.width=900;ashBed.height=160;
const ashBrush=ashBed.getContext('2d');
const {Engine, Bodies, Body, Composite, Vertices}=Matter;
const physics=Engine.create({positionIterations:8,velocityIterations:6});
physics.gravity.y=1.4;
const groundY=58, wallX=420;
Composite.add(physics.world,[
 Bodies.rectangle(0,groundY+35,1200,70,{isStatic:true,friction:1}),
 ...[-1,1].map(side=>Bodies.rectangle(side*(wallX+30),-400,60,1100,{isStatic:true,friction:.65}))
]);
let accumulator=0;
function makeLog(index,x,y,length,tilt,age,front,variant=index%10){
 const points=oakHulls[variant].map(([u,v])=>({x:u*length*1000,y:v*length*1000}));
 const centre=Vertices.centre(points);
 const body=Bodies.fromVertices(x*1000,y*1000,[points],{friction:.78,frictionStatic:1.1,restitution:.13,frictionAir:.012,density:.00085});
 Body.setAngle(body,tilt);Composite.add(physics.world,body);
 return {index,x,y,length,tilt,age,front,variant,shed:0,body,centre,size:1};
}
litLogs=[
 makeLog(0,-.16,0,.34,-.10,22,false),makeLog(1,.16,-.03,.31,.13,35,true),
 makeLog(2,-.08,-.16,.29,-.22,16,false),makeLog(3,.10,-.26,.32,.31,12,true),
 makeLog(4,-.03,-.34,.28,.14,6,false)
];
for(let i=0;i<145;i++)Engine.update(physics,1000/90);
function stepWood(dt){
 accumulator+=dt;
 while(accumulator>=1/90){Engine.update(physics,1000/90);accumulator-=1/90}
 for(const log of litLogs){
  log.x=log.body.position.x/1000;log.y=log.body.position.y/1000;log.tilt=log.body.angle;
 }
}
function feed(u,v=.31){
 const automatic=u===undefined;
 if(automatic)u=.5;
 if(paused)return;
 const w=canvas.clientWidth,h=canvas.clientHeight,span=Math.min(w*.83,h*1.26);
 const base=photoFrame.y+photoFrame.height*.802;
 if(volume){
  volume.drop(upcoming,u,v,w,h,base,span,automatic);fuel=Math.min(1.8,fuel+.36);
  upcoming=nextVariant();displayNext();return;
 }
 const length=.22+Math.random()*.095;
 const x=Math.max(-wallX/1000+length/2,Math.min(wallX/1000-length/2,(u-.5)*w/span));
 let y=Math.min(-.045,(v*h-base)/span);
 for(const log of litLogs){
  if(Math.abs(log.x-x)<(log.length+length)*.5)y=Math.min(y,log.body.bounds.min.y/1000-length*.17);
 }
 const log=makeLog(nextLog++,x,y,length,(Math.random()-.5)*.65,0,nextLog%2===0,upcoming);
 Body.setAngularVelocity(log.body,(Math.random()-.5)*.036);
 litLogs.push(log);fuel=Math.min(1.8,fuel+.36);
 upcoming=nextVariant();displayNext();
}
function burn(dt){
 fuel=Math.max(0,fuel-dt*.0025);
 const target=.08+.92*Math.min(1,fuel);
 heat+=(target-heat)*(1-Math.exp(-dt*(target>heat?.76:.12)));
 crackle.volume=.14+.60*heat;
}
let indicated=0;
function updateStrength(output,dt){
 const target=100*(1-Math.exp(-Math.max(0,output)/3.2));
 indicated+=(target-indicated)*(1-Math.exp(-dt*2.2));
 const value=Math.round(indicated);
 if(meter.value!==value){meter.value=value;percent.value=value+'%'}
}

wood.onpointerdown=e=>{
 if(paused||e.button!==0)return;
 wood.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
};
wood.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.hypot(dx,dy)>6)drag.moved=true;
 if(drag.moved){wood.classList.add('dragging');wood.style.transform='translate('+dx+'px,'+dy+'px)'}
};
function clearDrag(){drag=null;wood.classList.remove('dragging');wood.style.transform=''}
wood.onpointerup=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 const b=canvas.getBoundingClientRect(),u=(e.clientX-b.left)/b.width,v=(e.clientY-b.top)/b.height;
 if(!drag.moved)feed();else if(u>.17&&u<.83&&v>.25&&v<.9)feed(u,v);
 clearDrag();
};
wood.onpointercancel=wood.onlostpointercapture=clearDrag;
wood.onclick=e=>{if(e.detail===0)feed()};
function audioUi(){sound.textContent=soundOn?'장작불 ASMR 끄기':'장작불 ASMR 켜기';sound.setAttribute('aria-pressed',String(soundOn))}
async function playCrackle(){
 try{await crackle.play();document.querySelector('#audioMsg').textContent=''}
 catch(e){if(e.name==='AbortError')return;soundOn=false;audioUi();document.querySelector('#audioMsg').textContent='음원을 재생하지 못했습니다. 다시 눌러 주세요.'}
}
sound.onclick=()=>{soundOn=!soundOn;audioUi();if(soundOn&&!paused)playCrackle();else crackle.pause()};

const burnSheets=Array.from({length:10},(_,i)=>{
 const img=new Image();img.src='logs/'+i+'-burn.webp';return img;
});
// The material coordinates stay attached to the rigid body when it turns.
const thermalCols=17,thermalRows=7,materialCache=[];
function oakMaterial(variant){
 if(materialCache[variant])return materialCache[variant];
 const sheet=burnSheets[variant];if(!sheet.naturalWidth)return null;
 const width=Math.min(270,sheet.naturalWidth/3),height=Math.max(1,Math.round(width*sheet.naturalHeight/sheet.naturalWidth));
 const atlas=document.createElement('canvas');atlas.width=3*width;atlas.height=3*height;
 const painter=atlas.getContext('2d');painter.drawImage(sheet,0,0,atlas.width,atlas.height);
 const data=painter.getImageData(0,0,atlas.width,atlas.height).data;
 const grain=new Float32Array(width*height),crack=new Float32Array(grain.length);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x,warp=noise(x*.041+variant,y*.064);
  grain[i]=noise(x*.029+variant,y*.15+warp);
  const u=x/24+warp*.56,v=y/11+noise(x*.04,y*.06+variant)*.77;
  let near=10,second=10;
  for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
   const gx=Math.floor(u)+k,gy=Math.floor(v)+j;
   const dx=gx+.5+.8*(noise(gx*3.4+variant,gy*2.9)-.5)-u;
   const dy=gy+.5+.8*(noise(gx*7.3,gy*6.2+variant)-.5)-v;
   const dist=dx*dx+dy*dy;
   if(dist<near){second=near;near=dist}else if(dist<second)second=dist;
  }
  crack[i]=Math.max(0,1-(second-near)*10);
 }
 return materialCache[variant]={width,height,data,grain,crack};
}
function charSurface(log,dt,span,fh){
 const mat=oakMaterial(log.variant);if(!mat)return;
 if(!log.skin){
  const tile=document.createElement('canvas');tile.width=mat.width;tile.height=mat.height;
  const painter=tile.getContext('2d');
  log.skin={tile,painter,image:painter.createImageData(mat.width,mat.height),dose:new Float32Array(thermalCols*thermalRows),elapsed:0};
  for(let j=0;j<thermalRows;j++)for(let i=0;i<thermalCols;i++){
   log.skin.dose[j*thermalCols+i]=log.age/logLife*(.45+.55*j/(thermalRows-1));
  }
 }
 const skin=log.skin,co=Math.cos(log.tilt),si=Math.sin(log.tilt);
 const aspect=mat.height/mat.width;
 for(let j=0;j<thermalRows;j++)for(let i=0;i<thermalCols;i++){
  const lx=((i/(thermalCols-1)-.5)*log.length-log.centre.x/1000)*log.size;
  const ly=((j/(thermalRows-1)-.5)*aspect*log.length-log.centre.y/1000)*log.size;
  const x=log.x+lx*co-ly*si,y=log.y+lx*si+ly*co;
  const fx=Math.round((x/.94+.5)*175),fy=Math.round((1-(.065-y)*span/fh)*133);
  const flame=(fx>=0&&fx<176&&fy>=0&&fy<134)?pixels.data[(fy*176+fx)*4+3]/255:0;
  const bed=Math.exp(-Math.abs(y-.055)*11-x*x*12);
  const facing=.5+.5*Math.max(-1,Math.min(1,2*ly/(aspect*log.length*log.size)*co));
  skin.dose[j*thermalCols+i]+=dt*(.0028+.009*bed*facing+.023*flame);
 }
 skin.elapsed+=dt;
 if(skin.ready && skin.elapsed<.22)return;
 skin.elapsed=0;skin.ready=true;
 const {width,height,data,grain,crack}=mat,out=skin.image.data;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x,d=i*4;
  const u=x*(thermalCols-1)/Math.max(1,width-1),v=y*(thermalRows-1)/Math.max(1,height-1);
  const ix=Math.min(thermalCols-2,Math.floor(u)),iy=Math.min(thermalRows-2,Math.floor(v)),off=iy*thermalCols+ix;
  const a=u-ix,b=v-iy,H=skin.dose;
  const dose=((1-a)*H[off]+a*H[off+1])*(1-b)+((1-a)*H[off+thermalCols]+a*H[off+thermalCols+1])*b;
  const age=log.age/logLife,coal=Math.max(0,Math.min(1,dose*(.74+.55*grain[i])));
  const ash=Math.max(0,Math.min(1,(age-.65)/.35));
  const phase=Math.min(8,coal*4.8+ash*(8-coal*4.8)),n=Math.min(7,Math.floor(phase)),f=phase-n;
  const at=k=>((Math.floor(k/3)*height+y)*width*3+k%3*width+x)*4;
  const p=at(n),q=at(n+1);
  const line=crack[i]*coal*(1-ash),warm=line*Math.max(0,grain[i]-.57)*Math.min(1,dose)*heat;
  const toast=Math.sin(Math.PI*coal)*.20*(1-ash);
  for(let ch=0;ch<3;ch++){
   const tone=data[p+ch]+f*(data[q+ch]-data[p+ch]);
   out[d+ch]=tone*(1-line*.55)*(1-toast*ch*.55)+warm*[210,75,11][ch];
  }
  out[d+3]=data[p+3]*(1-f)+data[q+3]*f;
 }
 skin.painter.putImageData(skin.image,0,0);
}
function shedAsh(log){
 const along=(Math.random()-.5)*log.length*.85;
 const x=(log.x+along+.5)*ashBed.width;
 const y=(.60+groundY/1000*2+Math.sin(log.tilt)*along*.2+(Math.random()-.5)*.14)*ashBed.height;
 const shade=56+Math.floor(Math.random()*78);
 ashBrush.fillStyle='rgba('+shade+','+(shade-3)+','+(shade-9)+',.84)';
 ashBrush.beginPath();ashBrush.ellipse(x,y,1+Math.random()*6,1+Math.random()*2.6,log.tilt,0,Math.PI*2);ashBrush.fill();
}
function ageWood(dt){
 for(let i=litLogs.length-1;i>=0;i--){
  const log=litLogs[i];log.age+=dt;
  const decay=Math.max(0,(log.age/logLife-.66)/.34);
  const flakes=log.age>=logLife?230:Math.floor(decay*230);
  while(log.shed<flakes){shedAsh(log);log.shed++}
  const size=1-.73*Math.min(1,decay);
  if(log.size-size>.004){Body.scale(log.body,size/log.size,size/log.size);log.size=size}
  if(log.age>=logLife){Composite.remove(physics.world,log.body);litLogs.splice(i,1)}
 }
}
function drawWood(front,cx,base,span){
 for(const log of litLogs){
  if(log.front!==front)continue;
  const t=Math.min(1,log.age/logLife);
  if(!log.skin)continue;
  const length=span*log.length*log.size,tile=log.skin.tile;
  const thick=length*tile.height/tile.width;
  ctx.save();ctx.translate(cx+log.x*span,base+log.y*span);ctx.rotate(log.tilt);
  ctx.translate(-log.centre.x*span*log.size/1000,-log.centre.y*span*log.size/1000);
  ctx.globalAlpha=Math.min(1,(1-t)*18);
  ctx.drawImage(tile,-length/2,-thick/2,length,thick);
  ctx.restore();
 }
}
const hearthPhoto=new Image();
hearthPhoto.src='stone-hearth.webp';
let firebox,photoFrame;
function buildFireplace(w,h){
 // Place the arch and grate on the same crop as the photographic plate.
 const scale=Math.max(w/1536,h/1024),width=1536*scale,height=1024*scale;
 const x=(w-width)/2,y=(h-height)*.53;
 photoFrame={x,y,width,height};
 const px=u=>x+width*u,py=v=>y+height*v;
 firebox=new Path2D();firebox.moveTo(px(.16),py(.866));firebox.lineTo(px(.165),py(.46));
 firebox.bezierCurveTo(px(.17),py(.34),px(.32),py(.239),px(.50),py(.24));
 firebox.bezierCurveTo(px(.66),py(.236),px(.806),py(.34),px(.817),py(.46));
 firebox.lineTo(px(.829),py(.864));firebox.closePath();
}
function paint(dt){
 burn(dt);
 const w=canvas.clientWidth,h=canvas.clientHeight,base=photoFrame.y+photoFrame.height*.802,span=Math.min(w*.83,h*1.26),level=heat;
 ctx.fillStyle='#201a18';ctx.fillRect(0,0,w,h);
 if(hearthPhoto.naturalWidth)ctx.drawImage(hearthPhoto,photoFrame.x,photoFrame.y,photoFrame.width,photoFrame.height);
 ctx.fillStyle='rgba(13,14,18,.21)';ctx.fillRect(0,0,w,h);
 ctx.save();ctx.translate(w*.5,base+span*.047);ctx.scale(1,.13);
 const shadow=ctx.createRadialGradient(0,0,0,0,0,span*.39);
 shadow.addColorStop(0,'rgba(16,11,10,.93)');shadow.addColorStop(.61,'rgba(19,14,12,.54)');shadow.addColorStop(1,'rgba(19,14,12,0)');
 ctx.fillStyle=shadow;ctx.fillRect(-span*.39,-span*.39,span*.78,span*.78);ctx.restore();
 ctx.save();ctx.clip(firebox);
 const glow=ctx.createRadialGradient(w*.5,base,2,w*.5,base,span*.76);
 const flicker=(.21+.58*level)*(.93+.032*Math.sin(time*.78)+.018*Math.sin(time*1.71+.45));
 glow.addColorStop(0,'rgba(255,126,47,'+flicker+')');glow.addColorStop(.48,'rgba(217,79,30,'+flicker*.48+')');glow.addColorStop(1,'rgba(180,68,28,0)');
 ctx.globalCompositeOperation='screen';ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='source-over';
 if(volume){const output=volume.render(ctx,w,h,base,span,dt,time,level);updateStrength(output,dt);ctx.restore();return}
 ageWood(dt);stepWood(dt);
 // Project each resting billet into the flame field. Turbulence bends hot gas as it rises.
 const fw=span*.94,fh=Math.min(h*.68,photoFrame.height*.60);
 const roots=new Float32Array(176),heights=new Float32Array(176);
 for(let i=0;i<176;i++)roots[i]=.52*Math.exp(-((i-88)**2)/115);
 const bottom=base+span*.065;
 for(let x=0;x<176;x++){
  const wx=(x/175-.5)*.94;
  for(const log of litLogs){
   const ignition=Math.min(1,log.age*.45)*Math.min(1,(logLife-log.age)/22);
   const reach=log.length*log.size*.53;
   const distance=(wx-log.x)/reach;
   if(Math.abs(distance)>=1||ignition<=0)continue;
   const strength=(1-distance*distance)*ignition;
   const top=(.065-log.y-Math.sin(log.tilt)*(wx-log.x))*span/fh;
   roots[x]=Math.max(roots[x],strength);heights[x]=Math.max(heights[x],top*strength);
  }
 }
 let transmittedLight=0;
 for(let y=0;y<134;y++){
  const up=1-y/133;
  for(let x=0;x<176;x++){
   const i=(y*176+x)*4;
   const eddy=noise(x*.034,y*.028+time*2.8)-.5;
   const source=Math.max(0,Math.min(175,Math.round(x+eddy*(5+up*31)+Math.sin(up*9-time*2)*up*4)));
   const rise=up-heights[source],root=roots[source];
   const tongues=noise(source*.105+eddy*1.3,y*.035+time*3.5);
   const detail=noise(x*.19,y*.09+time*5.3);
   const height=(.08+.83*level)*(.38+.83*tongues)*(.48+.52*root);
   const hot=Math.max(0,Math.min(1,(1-Math.max(0,rise)/height)*root+(tongues-.5)*.29+(detail-.5)*.16));
   const density=root>.005&&rise>-.10?Math.min(1,hot*2.8)*Math.min(1,(rise+.1)*15):0;
   pixels.data[i]=165+140*hot;pixels.data[i+1]=34+212*hot**1.18;pixels.data[i+2]=6+136*hot**3;
   pixels.data[i+3]=255*density*(.65+.35*hot);
   transmittedLight+=pixels.data[i+3]*(.3*pixels.data[i]+.6*pixels.data[i+1]+.1*pixels.data[i+2]);
  }
 }
 updateStrength(transmittedLight/(255*255*176*134)*(fw/span)*(fh/span)*8.5**2,dt);
 for(const log of litLogs)charSurface(log,dt,span,fh);
 const cx=w*.5;
 // The back wall, ember bed, flames and front wall overlap in depth.
 ctx.drawImage(ashBed,cx-span*.5,base-span*.054,span,span*.18);
 drawWood(false,cx,base,span);
 const bed=ctx.createRadialGradient(cx,base,1,cx,base,span*.21);
 bed.addColorStop(0,'rgba(255,131,32,'+(.30+.60*level)+')');
 bed.addColorStop(.55,'rgba(238,63,14,'+(.20+.35*level)+')');bed.addColorStop(1,'rgba(130,29,12,0)');
 ctx.save();ctx.translate(0,base*.73);ctx.scale(1,.27);ctx.fillStyle=bed;
 ctx.fillRect(cx-span*.23,base-span*.22,span*.46,span*.44);ctx.restore();
 brush.putImageData(pixels,0,0);
 ctx.drawImage(layer,cx-fw/2,bottom-fh,fw,fh);
 drawWood(true,cx,base,span);
 carry+=dt*level*20;
 while(carry>=1){carry--;const origin=litLogs[Math.floor(Math.random()*litLogs.length)];if(!origin)continue;embers.push({x:origin.x+(Math.random()-.5)*origin.length*.5,y:-origin.y*span/h,v:.09+Math.random()*.22,t:0,life:1+Math.random()*2.4,seed:Math.random()*8})}
 for(let i=embers.length-1;i>=0;i--){const e=embers[i];e.t+=dt;if(e.t>=e.life){embers.splice(i,1);continue}
  e.y+=dt*e.v;e.x+=dt*.05*Math.sin(time*2+e.seed);
  ctx.fillStyle='rgba(255,181,97,'+(1-e.t/e.life)+')';ctx.fillRect(w*.5+span*e.x,base-h*e.y,1.5,2.3);
 }
 ctx.restore();
}
function resize(){const ratio=Math.min(devicePixelRatio||1,2);canvas.width=canvas.clientWidth*ratio;canvas.height=canvas.clientHeight*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);buildFireplace(canvas.clientWidth,canvas.clientHeight);paint(0)}
function frame(now){if(!paused && now-last>=32){const dt=Math.min(.08,(now-last)/1000);time+=dt;paint(dt);last=now}requestAnimationFrame(frame)}
freeze.onclick=()=>{paused=!paused;wood.disabled=paused;if(paused)crackle.pause();else if(soundOn)playCrackle();freeze.textContent=paused?'계속 재생':'일시정지';document.querySelector('#statusText').textContent=paused?'Ⅱ 관측 정지':'● 실시간 관측';last=performance.now()};
resize();new ResizeObserver(resize).observe(canvas);requestAnimationFrame(frame);
