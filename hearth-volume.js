import * as T from './vendor/three.js';
import * as C from './vendor/cannon.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const hash=n=>{const f=Math.sin(n*127.1)*43758.5453;return f-Math.floor(f)};
const cells=11, sides=12, lifetime=144;
const vertex='varying vec2 vUv; varying vec3 vLocal; void main(){vUv=uv;vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const turbulence=`
float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);}
`;
function material(shaders,uniforms,blend=false){
 return new T.ShaderMaterial({vertexShader:vertex,fragmentShader:shaders,uniforms,transparent:blend,depthWrite:!blend,side:T.DoubleSide});
}
function ring(spec,i,j){
 const a=2*Math.PI*j/sides,t=i/cells,r=spec.r*(.91+.09*Math.sin(t*3.9+spec.seed)+.045*Math.sin(j*5.1+spec.seed));
 return new T.Vector3((t-.5)*spec.length,Math.max(-r*.71,Math.cos(a)*r)+spec.bend*Math.sin(Math.PI*t),
   Math.max(-r*(.46+.3*hash(spec.seed)),Math.sin(a)*r)+.032*Math.sin(t*4+spec.seed));
}
function geometry(spec,i){
 const positions=[],uv=[],surface=[],normals=[];
 function triangle(a,b,c,ta,tb,tc,cap){
  const n=new T.Vector3().crossVectors(new T.Vector3().subVectors(b,a),new T.Vector3().subVectors(c,a)).normalize();
  for(const [v,t] of [[a,ta],[b,tb],[c,tc]]){positions.push(v.x,v.y,v.z);uv.push(...t);surface.push(cap);normals.push(n.x,n.y,n.z)}
 }
 for(let j=0;j<sides;j++){
  const a=ring(spec,i,j),b=ring(spec,i+1,j),c=ring(spec,i+1,(j+1)%sides),d=ring(spec,i,(j+1)%sides);
  const u=i/cells,v=j/sides,un=(i+1)/cells,vn=(j+1)/sides;
  triangle(a,d,b,[u,v],[u,vn],[un,v],0);triangle(b,d,c,[un,v],[u,vn],[un,vn],0);
  for(const [k,p,q] of [[i,d,a],[i+1,b,c]]){
   const o=new T.Vector3((k/cells-.5)*spec.length,spec.bend*Math.sin(k/cells*Math.PI),.032*Math.sin(k/cells*4+spec.seed));
   triangle(o,p,q,[.5,.5],[.5+(p.y-o.y)/spec.r*.48,.5+(p.z-o.z)/spec.r*.48],[.5+(q.y-o.y)/spec.r*.48,.5+(q.z-o.z)/spec.r*.48],1);
  }
 }
 const geo=new T.BufferGeometry();
 for(const [key,array,size] of [['position',positions,3],['uv',uv,2],['cap',surface,1],['normal',normals,3]])geo.setAttribute(key,new T.Float32BufferAttribute(array,size));
 return geo;
}
const oakFrag=`varying vec2 vUv;varying vec3 vLocal,vN;varying float vCap;uniform float dose,loss,seed,lightLevel;uniform vec2 scorch;uniform sampler2D grain;
`+turbulence+`
void main(){
 vec2 p=vLocal.xy*20.+vLocal.z*vec2(7.,18.)+seed;
 float coarse=noise2(p*.41),fine=noise2(p*4.2);
 if(loss>0. && .55*coarse+.45*fine<loss)discard;
 vec3 wood=texture2D(grain,vec2(vUv.x,fract(vUv.y*2.))).rgb;
 if(vCap>.5){vec2 off=vUv-.51;float rings=sin(length(off)*94.+noise2(vUv*6.)*4.);wood=vec3(.57,.36,.20)*(.94+.13*rings+.22*fine);}
 float surfaceDose=dose+dot(scorch,normalize(vLocal.yz+vec2(.0001)));float charred=smoothstep(.08,.59,surfaceDose+.22*(coarse-.5));
 float crack=1.-smoothstep(.015,.10,abs(noise2(p*vec2(.55,2.))-.5));
 vec3 coal=vec3(.064,.052,.049)*(.52+fine+.5*wood.r)-.028*crack;
 vec3 color=mix(wood,coal,charred);
 color+=charred*crack*vec3(.59,.105,.009)*(.13+lightLevel)*smoothstep(.3,.67,coarse);
 color=mix(color,vec3(.46,.44,.405)*(.62+.67*fine),smoothstep(.64,1.,dose+.23*(coarse-.5)));
 color*=.67+.32*max(dot(normalize(vN),normalize(vec3(-.4,.7,.7))),0.);
 gl_FragColor=vec4(color,1.);
}`;
const fireFrag=`varying vec2 vUv;
uniform sampler2D atlas;
uniform float frame,opacity,mirrorU;
vec4 sampleFlame(float index){
 vec2 cell=vec2(mod(index,8.),7.-floor(index/8.));
 vec2 uv=vec2(mix(vUv.x,1.-vUv.x,mirrorU),vUv.y);
 uv=clamp(uv,vec2(.5/144.,.5/224.),vec2(1.-.5/144.,1.-.5/224.));
 return texture2D(atlas,(cell+uv)/8.);
}
void main(){
 vec4 a=sampleFlame(floor(frame)),b=sampleFlame(mod(floor(frame)+1.,64.));
 float blend=fract(frame),alpha=mix(a.a,b.a,blend);
 vec3 color=mix(a.rgb*a.a,b.rgb*b.a,blend)/max(alpha,.001);
 gl_FragColor=vec4(color,alpha*opacity);
}`;

export function createVolume(canvas){
 let renderer;try{renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(devicePixelRatio,1.65))}catch{renderer=null}
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-5,5,3,-3,.1,100);
 const world=new C.World({gravity:new C.Vec3(0,-9.81,0),allowSleep:true});
 world.solver.iterations=18;world.defaultContactMaterial.friction=.57;world.defaultContactMaterial.restitution=.16;
 function wall(x,y,z,dx,dy,dz){const body=new C.Body({mass:0,shape:new C.Box(new C.Vec3(dx,dy,dz)),position:new C.Vec3(x,y,z)});world.addBody(body)}
 wall(0,-.12,0,7,.12,3);wall(-3.95,3,0,.14,5,3);wall(3.95,3,0,.14,5,3);wall(0,3,-1.28,6,5,.12);wall(0,3,1.28,6,5,.12);
 const logs=[],loader=new T.TextureLoader(),woodTex=Array.from({length:10},(_,i)=>loader.load('logs/oak-side-'+i+'.webp'));
 const ashes=[],smoke=[],sparks=[];let currentW=0,currentH=0,smokeCarry=0,sparkCarry=0,serial=0;
 const sprite=document.createElement('canvas');sprite.width=sprite.height=64;const pen=sprite.getContext('2d'),grad=pen.createRadialGradient(32,32,0,32,32,32);
 grad.addColorStop(0,'rgba(255,255,255,.63)');grad.addColorStop(.35,'rgba(255,255,255,.44)');grad.addColorStop(1,'rgba(255,255,255,0)');pen.fillStyle=grad;pen.fillRect(0,0,64,64);
 const puffMap=new T.CanvasTexture(sprite);
 // Settled powder is baked into a transparent floor texture to keep the moving grain count bounded.
 const bed=document.createElement('canvas');bed.width=900;bed.height=300;const bp=bed.getContext('2d'),bedMap=new T.CanvasTexture(bed);
 const ashFloor=new T.Mesh(new T.PlaneGeometry(8,2.8),new T.MeshBasicMaterial({map:bedMap,transparent:true,depthWrite:false}));ashFloor.rotation.x=-Math.PI/2;ashFloor.position.y=.013;scene.add(ashFloor);
 const capacity=6400,positions=new Float32Array(capacity*3),colors=new Float32Array(capacity*3);
 const pg=new T.BufferGeometry();pg.setAttribute('position',new T.BufferAttribute(positions,3));pg.setAttribute('color',new T.BufferAttribute(colors,3));
 const points=new T.Points(pg,new T.PointsMaterial({size:2.2,sizeAttenuation:false,vertexColors:true}));points.frustumCulled=false;scene.add(points);
 const plane=new T.PlaneGeometry(1,1);
 let flameOutput=0;
 // Read each animation frame once. Weight the light by its visible opacity.
 function measureAtlas(texture){
  const sample=document.createElement('canvas');sample.width=sample.height=192;
  const brush=sample.getContext('2d');brush.drawImage(texture.image,0,0,192,192);
  const pixels=brush.getImageData(0,0,192,192).data,levels=new Float32Array(64);
  for(let y=0;y<192;y++)for(let x=0;x<192;x++){
   const p=(y*192+x)*4,frame=(y/24|0)*8+(x/24|0);
   levels[frame]+=(.30*pixels[p]+.60*pixels[p+1]+.10*pixels[p+2])*pixels[p+3]/(255*255*24*24);
  }
  texture.userData.lightLevels=levels;
 }
 const flameAtlases=Array.from({length:3},(_,i)=>{
  const texture=loader.load('hearth-flame-'+i+'.webp',measureAtlas);texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;return texture;
 });
 function flames(seed){
  return Array.from({length:3},(_,k)=>{
   const m=material(fireFrag,{atlas:{value:flameAtlases[(Math.floor(seed*7)+k)%3]},frame:{value:0},mirrorU:{value:hash(seed+k)>.5?1:0},opacity:{value:.8}},true);
   const mesh=new T.Mesh(plane,m);mesh.userData.phase=hash(seed+k*5.2)*64;mesh.userData.rate=10+hash(seed+k*2.5)*5;scene.add(mesh);return mesh;
  });
 }
 const pilot=flames(.72);
 function add(variant,x,y,z,angle,age=0,placement=null){
  const id=serial++,spec={length:1.65+.65*hash(variant+31),r:.21+.09*hash(variant+16),bend:.12*(hash(variant+44)-.5),seed:variant+1};
  if(placement){spec.length*=placement.lengthScale??1;spec.r*=placement.radiusScale??1}
  const body=new C.Body({mass:1.8+spec.r*4,position:new C.Vec3(x,y,z),linearDamping:.085,angularDamping:.13});
  if(placement){
   body.quaternion.setFromEuler(placement.roll,placement.yaw,angle,'YXZ');
   body.angularVelocity.set(.06,0,0);
  }else{
   body.quaternion.setFromEuler(.6+hash(id+20)*2.3,(hash(id+6)-.5)*.95,angle);
   body.angularVelocity.set((hash(id+5)-.5)*5,(hash(id+9)-.5)*1.8,(hash(id+11)-.5)*2);
  }
  const group=new T.Group();scene.add(group);const parts=[];
  for(let i=0;i<cells;i++){
   const offset=(i+.5)/cells-.5,shape=new C.Box(new C.Vec3(spec.length/(2*cells),spec.r*.77,spec.r*.79));
   body.addShape(shape,new C.Vec3(offset*spec.length,spec.bend*Math.cos(offset*Math.PI),0));
   const m=material(oakFrag,{grain:{value:woodTex[variant]},dose:{value:0},scorch:{value:new T.Vector2()},loss:{value:0},seed:{value:variant*3.1},lightLevel:{value:.3}});
   m.vertexShader='attribute float cap;varying float vCap;varying vec3 vN;'+vertex.replace('vUv=uv;','vCap=cap;vN=mat3(modelMatrix)*normal;vUv=uv;');
   const mesh=new T.Mesh(geometry(spec,i),m);group.add(mesh);
   parts.push({mesh,shape,i,dose:age/lifetime,threshold:.76+.22*hash(i+variant*19),released:0});
  }
  world.addBody(body);logs.push({body,group,parts,spec,age,id,flames:flames(id*.89)});
 }
 function updateCamera(w,h,base,span){
  if(w!==currentW||h!==currentH){renderer?.setSize(w,h,false);currentW=w;currentH=h}
  const scale=span/8.5;
  camera.left=-w/(2*scale);camera.right=-camera.left;camera.top=(base+span*.044)/scale;camera.bottom=camera.top-h/scale;
  camera.position.set(0,3.15,15);camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
 }
 const ray=new T.Raycaster();
 function pick(u,v){
  ray.setFromCamera(new T.Vector2(u*2-1,1-v*2),camera);
  const hit=ray.intersectObjects(logs.map(l=>l.group),true)[0];
  return hit&&logs.find(log=>log.group===hit.object.parent);
 }
 let turning=null;
 canvas.style.touchAction='pan-y';
 canvas.addEventListener('pointerdown',e=>{
  if(document.querySelector('#freeze').textContent==='계속 재생')return;
  const b=canvas.getBoundingClientRect(),log=pick((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height);if(!log)return;
  turning={log,id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
 });
 canvas.addEventListener('pointermove',e=>{
  if(!turning||turning.id!==e.pointerId)return;
  const {log,x,y}=turning;log.body.wakeUp();
  log.body.angularVelocity.set(clamp((e.clientY-y)*.35,-7,7),clamp((e.clientX-x)*.24,-6,6),clamp((e.clientX-x)*.08,-3,3));turning.x=e.clientX;turning.y=e.clientY;
 });
 const release=()=>{turning=null};canvas.addEventListener('pointercancel',release);canvas.addEventListener('pointerup',release);
 function placeFlames(list,x,y,z,width,height,t,intensity,log){
  list.forEach((m,k)=>{
   const phase=m.userData.phase;

   const root=new T.Vector3(x+(k-1)*width*.21,y,z+.035*k);
   if(log){
    const part=log.parts[Math.round((.19+k*.30)*(log.parts.length-1))];
    root.set(((part.i+.5)/cells-.5)*log.spec.length,0,0).applyQuaternion(log.group.quaternion).add(log.group.position);
    root.y+=log.spec.r*.32;root.z+=log.spec.r*.42;
   }
   // A shared silhouette keeps the centre lively while side flames hug the fuel.
   const hearthCentre=.16*Math.sin(t*.31)+.07*Math.sin(t*.63);
   const distance=root.x-hearthCentre;
   const core=Math.exp(-distance*distance/.70);
   const breathing=.93+.052*Math.sin(t*.78+phase*.08)+.018*Math.sin(t*1.71+phase);
   const main=k===1;
   const shoulder=log ? .32+.68*core : .82;
   const h=height*shoulder*(main?1:.53)*breathing;
   const breadth=width*(main?.92:.76)*(1+.11*(1-core));
   const lean=.036*Math.sin(t*.57+root.x*1.3);
   m.position.set(root.x+lean*h*.5,root.y+h*.5,root.z);
   m.rotation.set(0,.13*(k-1),-lean);
   m.scale.set(breadth,h,1);
   m.material.uniforms.frame.value=(phase+t*m.userData.rate)%64;
   m.material.uniforms.opacity.value=intensity*(main?.84:.48)*(.78+.22*core);
   const uniforms=m.material.uniforms,levels=uniforms.atlas.value.userData.lightLevels;
   if(levels){
    const frame=uniforms.frame.value,i=Math.floor(frame),mix=frame-i;
    const light=levels[i]*(1-mix)+levels[(i+1)%64]*mix;
    flameOutput+=breadth*h*uniforms.opacity.value*light;
   }

  });
 }
 function shed(log,part){
  const s=log.spec,j=Math.floor(Math.random()*sides),i=part.i;
  const a=ring(s,i,j),b=ring(s,i+1,j),p=a.lerp(b,Math.random());
  p.applyQuaternion(log.group.quaternion).add(log.group.position);
  ashes.push({x:p.x,y:p.y,z:p.z,vx:(Math.random()-.5)*.63,vy:.12+Math.random()*.38,vz:(Math.random()-.5)*.42,c:.27+Math.random()*.37});
 }
 function step(dt,t,heat){
  flameOutput=0;
  if(dt)world.step(1/90,dt,9);
  placeFlames(pilot,0,.018,.28,1.68+heat*.63,.38+heat*.47,t,.92);
  for(let n=logs.length-1;n>=0;n--){
   const l=logs[n];l.age+=dt;l.group.position.copy(l.body.position);l.group.quaternion.copy(l.body.quaternion);
   for(let k=l.parts.length-1;k>=0;k--){
    const p=l.parts[k],local=(p.i+.5)/cells-.5;
    const worldPos=l.group.localToWorld(new T.Vector3(local*l.spec.length,0,0));
    const doseRate=.0045+.003*Math.exp(-Math.abs(worldPos.x)*.6-Math.max(0,worldPos.y)*.85)+.002*heat;
    p.dose+=dt*doseRate;
    const progress=Math.max(l.age/lifetime,p.dose);
    const loss=clamp((progress-p.threshold)/.14,0,1);
    const uniforms=p.mesh.material.uniforms;uniforms.dose.value=p.dose;uniforms.loss.value=loss;uniforms.lightLevel.value=heat;
    const quota=Math.floor(95*loss);while(p.released<quota){shed(l,p);p.released++}
    const towardBed=new T.Vector3(0,-1,0).applyQuaternion(l.group.quaternion.clone().invert());
    uniforms.scorch.value.x+=dt*doseRate*.48*towardBed.y;uniforms.scorch.value.y+=dt*doseRate*.48*towardBed.z;
    if(loss>=1){l.body.removeShape(p.shape);l.body.wakeUp();l.group.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();l.parts.splice(k,1)}
   }
   if(!l.parts.length){
    world.removeBody(l.body);scene.remove(l.group);for(const f of l.flames){scene.remove(f);f.material.dispose()}logs.splice(n,1);continue;
   }
   const p=l.body.position,active=clamp(l.age*.6,.06,1)*clamp(l.parts.length/4,.16,1);
   placeFlames(l.flames,p.x,p.y+.015,p.z+.13,l.spec.length*.87,(1.10+heat*1.42)*active,t,active*.94,l);
  }
  const source=()=>logs.length?logs[Math.floor(Math.random()*logs.length)].body.position:{x:0,y:.04,z:0};
  smokeCarry+=dt*(2.1+heat*6);sparkCarry+=dt*(.36+heat*1.7);
  while(smokeCarry>=1){smokeCarry--;const p=source(),m=new T.Sprite(new T.SpriteMaterial({map:puffMap,color:0xafa8a3,transparent:true,depthWrite:false}));
   m.position.set(p.x+(Math.random()-.5)*.5,p.y+.26,p.z-.06);m.renderOrder=2;scene.add(m);smoke.push({m,age:0,seed:Math.random()*8,life:2.6+Math.random()*1.7});
  }
  for(let i=smoke.length-1;i>=0;i--){const s=smoke[i];s.age+=dt;const a=s.age/s.life;if(a>=1){scene.remove(s.m);s.m.material.dispose();smoke.splice(i,1);continue}
   s.m.position.y+=dt*(.44+.35*a);s.m.position.x+=dt*.21*Math.sin(t*1.3+s.seed);s.m.material.rotation=.4*Math.sin(t*.5+s.seed);
   s.m.scale.setScalar(.27+a*1.23);s.m.material.opacity=.27*Math.sin(Math.PI*a);
  }
  while(sparkCarry>=1){sparkCarry--;const p=source();sparks.push({x:p.x,y:p.y+.2,z:p.z,life:1+Math.random(),v:.6+Math.random()*.7})}
  let j=0;
  function point(p,r,g,b){if(j>=capacity)return;positions.set([p.x,p.y,p.z],j*3);colors.set([r,g,b],j*3);j++}
  for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.life-=dt;if(p.life<=0){sparks.splice(i,1);continue}p.y+=dt*p.v;p.x+=dt*.1*Math.sin(t*4+i);point(p,.96,.38,.08)}
  let dirty=false;
  for(let i=ashes.length-1;i>=0;i--){const p=ashes[i];p.vy-=dt*2.35;p.x+=dt*p.vx;p.y+=dt*p.vy;p.z+=dt*p.vz;
   if(p.y<=.017){const c=Math.round(p.c*205);bp.fillStyle='rgb('+c+','+(c-3)+','+(c-8)+')';bp.fillRect((p.x/8+.5)*900,(p.z/2.8+.5)*300,2.4,2.4);ashes.splice(i,1);dirty=true}else point(p,p.c,p.c*.98,p.c*.92);
  }
  if(dirty)bedMap.needsUpdate=true;pg.setDrawRange(0,j);pg.attributes.position.needsUpdate=true;pg.attributes.color.needsUpdate=true;
 }
 // CPU projection uses the same rigid bodies, mesh rings, depth and quaternions.
 const woodStages=new Map();
 function sheet(variant,stage){
  const key=variant*12+stage,img=woodTex[variant].image;
  if(!img||!img.width)return null;if(woodStages.has(key))return woodStages.get(key);
  const tile=document.createElement('canvas');tile.width=img.width;tile.height=img.height;
  const g=tile.getContext('2d');g.drawImage(img,0,0);const data=g.getImageData(0,0,tile.width,tile.height),v=data.data;
  for(let i=0;i<v.length;i+=4){
   const grain=(v[i]+v[i+1]+v[i+2])/765,k=clamp(stage/7+(grain-.5)*.32,0,1),gray=clamp((stage-6)/4,0,1);
   for(let c=0;c<3;c++)v[i+c]=(v[i+c]*(1-k)+(9+38*grain)*k)*(1-gray)+(78+89*grain)*gray;
  }
  g.putImageData(data,0,0);woodStages.set(key,tile);return tile;
 }
 function project(x,y,z,w,h){
  const v=new T.Vector3(x,y,z).project(camera);return {x:(v.x+1)*w*.5,y:(1-v.y)*h*.5,z:v.z};
 }
 function paintCPU(ctx,w,h,base,span,t,heat){
  scene.updateMatrixWorld(true);
  const sc=span/8.5,order=[];
  ctx.save();ctx.globalAlpha=.74;const bedFront=project(0,0,1.4,w,h),bedBack=project(0,0,-1.4,w,h);
  ctx.drawImage(bed,w*.5-4*sc,bedBack.y,8*sc,bedFront.y-bedBack.y);ctx.restore();
  for(const l of logs){
   const alive=new Set(l.parts.map(p=>p.i));
   const rings=Array.from({length:cells+1},(_,i)=>Array.from({length:sides},(_,j)=>{
    const v=ring(l.spec,i,j).applyQuaternion(l.group.quaternion).add(l.group.position);return project(v.x,v.y,v.z,w,h)}));
   for(const p of l.parts){
    const k=p.i,loss=p.mesh.material.uniforms.loss.value,degree=clamp(Math.round(p.dose*10),0,10);
    const scorch=p.mesh.material.uniforms.scorch.value;
    for(let j=0;j<sides;j++){
     const angle=(j+.5)*Math.PI/6;const img=sheet(l.spec.seed-1,clamp(Math.round(degree+10*(scorch.x*Math.cos(angle)+scorch.y*Math.sin(angle))),0,10));
     const a=rings[k][j],b=rings[k+1][j],c=rings[k+1][(j+1)%sides],d=rings[k][(j+1)%sides];
     if((b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x)<=0)continue;
     if(loss>hash(k*73+j+13))continue;
     const depth=(a.z+b.z+c.z+d.z)*.25;
     order.push({depth,draw(){
      ctx.save();ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.closePath();ctx.clip();
      ctx.transform(b.x-a.x,b.y-a.y,d.x-a.x,d.y-a.y,a.x,a.y);
      if(img){const tw=img.width/cells,th=img.height/6;ctx.drawImage(img,k*tw,j%6*th,tw,th,-.03,-.03,1.08,1.08)}
      else{ctx.fillStyle='#78553e';ctx.fillRect(-.1,-.1,1.2,1.2)}
      const normal=new T.Vector3(0,Math.cos((j+.5)*Math.PI/6),Math.sin((j+.5)*Math.PI/6)).applyQuaternion(l.group.quaternion);
      ctx.fillStyle='rgba(12,7,4,'+clamp(.22-.22*normal.y+.08*normal.x,0,.48)+')';ctx.fillRect(-.1,-.1,1.2,1.2);ctx.restore();
     }});
    }
    for(const end of [k,k+1]){
     if(end===k?alive.has(k-1):alive.has(k+1))continue;
     const rr=rings[end],cx=rr.reduce((v,q)=>v+q.x,0)/sides,cy=rr.reduce((v,q)=>v+q.y,0)/sides;
     order.push({depth:rr.reduce((v,q)=>v+q.z,0)/sides,draw(){
      const baseColor=degree<5?[148-degree*18,95-degree*12,57-degree*7]:[36+Math.max(0,degree-6)*16,31+Math.max(0,degree-6)*16,28+Math.max(0,degree-6)*15];
      ctx.fillStyle='rgb('+baseColor.join(',')+')';for(let r=1;r>.07;r-=.13){ctx.beginPath();
       rr.forEach((q,j)=>{const x=cx+(q.x-cx)*r,y=cy+(q.y-cy)*r;if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y)});ctx.closePath();
       if(r===1)ctx.fill();else{ctx.lineWidth=.7;ctx.strokeStyle='rgba(43,23,14,.34)';ctx.stroke()}}
     }});
    }
   }
  }
  {
   const drawTongue=m=>{
    const atlas=m.material.uniforms.atlas.value.image;if(!atlas?.width)return;
    const pos=m.position,screen=project(pos.x,pos.y,pos.z,w,h);
    const width=m.scale.x*sc,height=m.scale.y*sc*.979;
    const uniforms=m.material.uniforms,frame=uniforms.frame.value;
    order.push({depth:screen.z,draw(){
     ctx.save();ctx.translate(screen.x,screen.y);ctx.rotate(-m.rotation.z);
     if(uniforms.mirrorU.value)ctx.scale(-1,1);
     const n=Math.floor(frame),mix=frame-n;
     // Add the two premultiplied exposures in the same place.
     ctx.globalCompositeOperation='screen';
     for(let k=0;k<2;k++){
      const f=(n+k)%64;
      ctx.globalAlpha=uniforms.opacity.value*(k?mix:1-mix);
      ctx.drawImage(atlas,(f%8)*144,Math.floor(f/8)*224,144,224,-width/2,-height/2,width,height);
     }
     ctx.restore();
    }});
   };
   pilot.forEach(drawTongue);
   for(const log of logs)log.flames.forEach(drawTongue);
  }
  order.sort((a,b)=>b.depth-a.depth);for(const f of order)f.draw();
  for(const s of smoke){const q=s.m.position,v=project(q.x,q.y,q.z,w,h),size=s.m.scale.x*sc;
   ctx.save();ctx.globalAlpha=s.m.material.opacity*.6;ctx.drawImage(sprite,v.x-size/2,v.y-size/2,size,size);ctx.restore()}
  for(const p of ashes){const q=project(p.x,p.y,p.z,w,h),c=Math.round(p.c*225);ctx.fillStyle='rgb('+c+','+(c-3)+','+(c-8)+')';ctx.fillRect(q.x,q.y,1.8,1.5)}
  ctx.fillStyle='#ffa54d';for(const p of sparks){const q=project(p.x,p.y,p.z,w,h);ctx.fillRect(q.x,q.y,1.3,2.2)}
 }
 // Lay a pair of sleepers across the depth, then bridge them with lighter splits.
 const starter=[
  [-.65, .33,-.015,1.21,.035,1.09,1.25],
  [ .65, .33, .015,1.29,-.028,1.07,1.23],
  [-.04, .89,-.37,-.12,-.045,1.10,.88],
  [ .05, .89, .36,-.17, .033,1.06,.90],
  [-.10,1.34, .02, .96,-.035,.90,.76]
 ];
 starter.forEach(([x,y,z,yaw,tilt,lengthScale,radiusScale],i)=>{
  add(i,x,y,z,tilt,7+i*4,{yaw,roll:(i%3-1)*.08,lengthScale,radiusScale});
  for(let j=0;j<36;j++)world.step(1/90);
 });
 for(let i=0;i<90;i++)world.step(1/90);
 function supportHeight(x,z){
  const hit=new C.RaycastResult();
  world.raycastClosest(new C.Vec3(x,16,z),new C.Vec3(x,-.03,z),{skipBackfaces:true},hit);
  return hit.hasHit?hit.hitPointWorld.y:0;
 }
 function stackNext(variant){
  const length=1.65+.65*hash(variant+31);
  let best=null;
  for(const yaw of [.19,-.23,.88,-.93]){
   for(const x of [-.64,0,.64])for(const z of [-.28,.29]){
    const heights=[-.43,-.22,0,.22,.43].map(f=>supportHeight(x+f*length*Math.cos(yaw),z-f*length*Math.sin(yaw)));
    const high=Math.max(...heights);
    const left=Math.max(heights[0],heights[1]),right=Math.max(heights[3],heights[4]);
    const score=high+.59*Math.abs(left-right)+.42*(high-Math.min(left,right))+.20*Math.abs(x)+.055*hash(serial*7+x*12+yaw);
    if(!best||score<best.score)best={score,x,z,y:high+.43,yaw};
   }
  }
  add(variant,best.x,best.y,best.z,(hash(serial)-.5)*.10,0,{yaw:best.yaw,roll:(hash(serial+4)-.5)*.28});
 }
 return {drop(variant,u,v,w,h,base,span,automatic=false){
  if(automatic){stackNext(variant);return}
  const length=1.65+.65*hash(variant+31),x=clamp((u-.5)*w/span*8.5,-3.7+length*.5,3.7-length*.5);
  let y=clamp((base-v*h)/span*8.5,.32,4.4);
  for(const l of logs)if(Math.abs(l.body.position.x-x)<(length+l.spec.length)*.42)y=Math.max(y,l.body.position.y+.68);
  add(variant,x,y,(Math.random()-.5)*.96,(Math.random()-.5)*.8)
 },render(ctx,w,h,base,span,dt,t,heat){updateCamera(w,h,base,span);step(dt,t,heat);
  // Pool of light on the hearth floor under the actual fuel.
  let centre=0;for(const log of logs)centre+=log.body.position.x;
  const light=project(centre/Math.max(1,logs.length),0,.48,w,h),radius=span*(.16+.12*heat);
  ctx.save();ctx.translate(light.x,light.y);ctx.scale(1,.19);ctx.globalCompositeOperation='screen';
  const pool=ctx.createRadialGradient(0,0,0,0,0,radius);
  pool.addColorStop(0,'rgba(255,118,38,'+((.17+.29*heat)*(.94+.034*Math.sin(t*.78)+.016*Math.sin(t*1.71)))+')');
  pool.addColorStop(.45,'rgba(208,75,18,'+(.05+.10*heat)+')');pool.addColorStop(1,'rgba(116,44,15,0)');
  ctx.fillStyle=pool;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
  if(renderer){renderer.render(scene,camera);ctx.drawImage(renderer.domElement,0,0,w,h)}else paintCPU(ctx,w,h,base,span,t,heat);
  return flameOutput;
 }};
}
