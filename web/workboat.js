import * as T from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

// The work deck is 2 m above mean water. The moonpool and cable fairlead
// share the simulation's origin. Forward is -Z, starboard is +X.
const deckY = 2;
const moonpool = [[-1.6, -2], [-1.6, 2], [1.6, 2], [1.6, -2]];
const side = [[0,-24],[1.5,-23.1],[3.1,-21.9],[4.5,-20.4],[5.6,-18.7],
  [6.3,-16.7],[6.75,-14.5],[6.95,-12.5],[7,-10],[7,18.8],[6.9,20.1],[6.55,20.7],[5.9,21]];
const outline = [...side, ...side.slice(1).reverse().map(([x,z])=>[-x,z])];
const up = new T.Vector3(0,1,0);
const paint = (color,metalness=.17,roughness=.57,extra={}) =>
  new T.MeshStandardMaterial({color,metalness,roughness,...extra});

function canvasMap(width,height,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  draw(canvas.getContext('2d'),width,height);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

function deckPaint(){
  // Orthographic deck UVs keep the exclusion zone and fastening grid aligned
  // with the actual foundations, including on the earlier, shorter vessel.
  return canvasMap(768,2048,(c,w,h)=>{
    c.scale(w/14,h/45); c.translate(7,24);
    const fill=(color,x,z,a,b)=>{c.fillStyle=color;c.fillRect(x,z,a,b);};
    const frame=(color,line,x,z,a,b)=>{c.strokeStyle=color;c.lineWidth=line;c.strokeRect(x,z,a,b);};
    const ochre='#efa836',ivory='#f5eed4';
    fill('#4f7372',-7,-24,14,45);
    for(let z=-24;z<=21;z+=2)fill('#25444566',-7,z,14,.025);
    for(let x=-5;x<=5;x+=2.5)fill('#3f5f6188',x,-24,.022,45);
    for(const x of [-6.2,6.2]){
      fill('#346265',x-.47,-14,.94,33.6);
      for(const d of [-.47,.47])fill(ivory,x+d,-14,.064,33.6);
    }
    // Replaceable timber working surface on the afterdeck.
    for(let i=0;i<32;i++) {
      fill(['#98785a','#9e8264','#a08669','#917961','#a0866c'][i%5],-3.68+i*.23,9.5,.221,9.6);
      fill('#413831aa',-3.68+i*.23,12+(i%4)*1.7,.22,.025);
    }
    frame('#294045',.1,-3.76,9.43,7.52,9.75);
    for(let z=10;z<19;z+=1.6) for(let x=-3.35;x<3.5;x+=1.34){
      fill('#574e42',x-.08,z-.08,.16,.16); fill('#9ca19b',x-.05,z-.05,.1,.1);
    }
    frame(ochre,.095,-5.45,-3.25,10.9,11.8);
    frame('#243c3f',.53,-1.98,-2.39,3.96,4.78);
    for(const sign of [-1,1]){
      for(let i=0;i<10;i++) {
        c.save();c.translate(sign*1.99,-2.05+i*.455);c.rotate(.58);
        fill(ochre,-.3,-.105,.6,.21);c.restore();
      }
      for(let i=0;i<8;i++){
        c.save();c.translate(-1.65+i*.475,sign*2.39);c.rotate(.58);
        fill(ochre,-.11,-.29,.22,.58);c.restore();
      }
    }
    c.save();c.translate(0,-2.76);c.scale(.012,.012);
    c.font='bold 38px sans-serif'; c.fillStyle=ivory; c.textAlign='center';
    c.fillText('KEEP CLEAR',0,0);c.restore();
    // Contact shadows for the heavy deck fittings, kept inside their plinths.
    for(const [x,z,dx,dz] of [[0,-11,9.9,11.2],[-4.2,4.4,2.6,6.4],[0,5.8,4.6,3.25],
      [4.2,5.5,2.15,4.2],[-4.55,11.8,2.35,2.4],[4.7,14,1.8,4.6]])
      for(let i=0;i<10;i++)fill('#0e283714',x-dx/2-i*.055,z-dz/2-i*.055,dx+i*.11,dz+i*.11);
    let seed=451;
    const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<30000;i++)fill(i%2?'#e3dac727':'#1729272b',rnd()*14-7,rnd()*45-24,.025,rnd()*.13);
  });
}

function flatDeck(loop,y){
  const points=arr=>arr.map(([x,z])=>new T.Vector2(x,-z));
  const shape=new T.Shape(points(loop));
  shape.holes.push(new T.Path(points(moonpool)));
  const geo=new T.ShapeGeometry(shape);
  geo.rotateX(-Math.PI/2);geo.translate(0,y,0);
  const p=geo.attributes.position,uv=geo.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+7)/14,1-(p.getZ(i)+24)/45);
  return geo;
}

function shell() {
  // Successive frame sections narrow below the waterline, with a raked stem
  // and a harder chine at the transom. Mesh bands are sharp at paint edges.
  const vertices=[],colors=[];
  const band=(lower,upper,paintColor)=>{
    const col=new T.Color(paintColor);
    for(let i=0;i<lower.length;i++){
      const j=(i+1)%lower.length;
      for(const p of [lower[i],upper[i],lower[j],lower[j],upper[i],upper[j]]){
        vertices.push(...p);colors.push(col.r,col.g,col.b);
      }
    }
  };
  const rows=[
    [-2.75,.61,.82,'#793930'],[-2.52,.75,.87,'#914338'],[-2,.89,.92,'#984639'],
    [-1.15,.97,.96,'#a3493b'],[-.22,.993,.985,'#963a2e'],[.04,.995,.99,'#15282e'],
    [1.28,1,1,'#14384c'],[1.39,1,1,'#e5e7d9'],[1.66,1,1,'#1f6b78'],[deckY,1,1,'#163b50']
  ];
  let previous,base;
  for(const [y,sx,sz,color] of rows){
    const loop=outline.map(([x,z])=>[x*sx,y,z*sz]);
    if(previous)band(previous,loop,color);
    else base=loop.map(([x,,z])=>[x,z]);
    previous=loop;
  }
  const well=y=>moonpool.map(([x,z])=>[x,y,z]);
  band(well(-2.75),well(deckY),'#254450');
  const bottom=flatDeck(base,-2.75).toNonIndexed();
  const c=new T.Color('#673933'),p=bottom.attributes.position;
  for(let i=p.count-1;i>=0;i--){
    vertices.push(p.getX(i),p.getY(i),p.getZ(i));colors.push(c.r,c.g,c.b);
  }
  bottom.dispose();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function vessel(dimensions={length_m:45,beam_m:14}) {
  const {length_m:length,beam_m:beam}=dimensions;
  const group=new T.Group();
  group.name='workboat-'+length+'m';
  group.userData.dimensions={length,beam};
  group.scale.set(beam/14,1,length/45);
  const white=paint('#eaece6'),navy=paint('#12374d'),teal=paint('#157080'),
    steel=paint('#a2adb0',.68,.38),iron=paint('#46565a',.54,.49),
    treads=paint('#29333a'),rubber=paint('#111a20',.03,.85),
    orange=paint('#ed7228'),yellow=paint('#ffb52e'),red=paint('#b03f32'),
    glass=paint('#204c61',.32,.16,{envMapIntensity:1.55,emissive:'#0b2738',emissiveIntensity:.42}),
    blue=paint('#518493',.33,.27),light=paint('#ffecd2',.08,.3,{emissive:'#e1ceac',emissiveIntensity:.38});

  function add(geometry,material,name){
    const m=new T.Mesh(geometry,material);m.name=name;
    m.castShadow=true;m.receiveShadow=true;group.add(m);
  }
  add(shell(),paint('#ffffff',.24,.54,{vertexColors:true,side:T.DoubleSide}),'vessel-hull');
  add(flatDeck(outline,deckY),paint('#ffffff',.06,.85,{map:deckPaint(),side:T.DoubleSide}),'working-deck');

  // Bake rigid equipment in ship-local coordinates. Hundreds of stanchions and
  // fasteners then cost one draw per finish, independent of the number of parts.
  const batches=new Map();
  function part(geo,m,x=0,y=0,z=0){
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(geo);
    return geo.translate(x,y,z);
  }
  const box=(m,x,y,z,w,h,d)=>part(new T.BoxGeometry(w,h,d),m,x,y,z);
  const tube=(m,a,b,r,segments=8,r2=r)=>{
    const A=new T.Vector3(...a),B=new T.Vector3(...b),v=B.clone().sub(A);
    const geo=new T.CylinderGeometry(r2,r,v.length(),segments);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize()));
    const mid=A.lerp(B,.5);
    part(geo,m,mid.x,mid.y,mid.z);
  };
  const pole=(m,x,z,bottom,top,r,segments=8,r2=r)=>tube(m,[x,bottom,z],[x,top,z],r,segments,r2);
  const ring=(m,x,y,z,r,t,axis='z')=>{
    const g=new T.TorusGeometry(r,t,6,24);
    if(axis==='x')g.rotateY(Math.PI/2);
    if(axis==='y')g.rotateX(Math.PI/2);
    part(g,m,x,y,z);
  };
  const guard=(points,y,m=white,h=1.04)=>{
    for(let i=0;i<points.length;i++){
      const [x,z]=points[i];pole(m,x,z,y,y+h,.032);
      if(!i)continue;
      const [a,b]=points[i-1];
      for(const k of [.48,1])tube(m,[a,y+k*h,b],[x,y+k*h,z],.028);
    }
  };
  const lettering=(words,bg,fg)=>{
    const map=canvasMap(1024,128,(ctx,w,h)=>{
      ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.fillStyle=fg;
      ctx.font='bold 78px Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(words,w/2,h/2+3,w-28);
    });
    return paint('#ffffff',.06,.67,{map});
  };
  const name=lettering('OFFSHORE   01','#12374d','#f2f1df');

  // Raised forecastle, cap rail and a lower bulwark around the working deck.
  for(const s of [-1,1]){
    const bow=side.slice(0,9).map(([x,z])=>[x*s*.975,z*.992]);
    for(let i=1;i<bow.length;i++){
      const [x,z]=bow[i],[a,b]=bow[i-1];
      const h=.98+Math.max(0,(-z-10)/14)*.9;
      const span=Math.hypot(x-a,z-b),angle=-Math.atan2(z-b,x-a);
      part(new T.BoxGeometry(span+.05,h,.19).rotateY(angle),navy,(x+a)/2,deckY+h/2,(z+b)/2);
      part(new T.BoxGeometry(span+.06,.08,.25).rotateY(angle),white,(x+a)/2,deckY+h,(z+b)/2);
    }
    box(navy,s*6.84,2.22,4.55,.23,.45,29.1);
    box(teal,s*6.84,2.45,4.55,.25,.07,29.1);
    guard(Array.from({length:19},(_,i)=>[s*6.84,-9.95+i*1.61]),2.47,white,.68);
    guard([[s*6.84,19.03],[s*6.63,20.1],[s*5.95,20.78],[s*4.35,20.78],[s*2.6,20.78]],2);
    box(rubber,s*7.02,1.16,4.4,.24,.26,29.2);
    for(const z of [-8.7,-5,-1.3,2.4,6.1,9.8,13.5,17.2]){
      for(const zd of [-.36,.36])tube(steel,[s*7.06,1.62,z+zd],[s*7.23,.91,z+zd*.7],.032);
      ring(rubber,s*7.23,.68,z,.47,.165,'x');
      ring(iron,s*7.37,.68,z,.45,.027,'x');
    }
    part(new T.PlaneGeometry(2.4,.35).rotateY(s*Math.PI/2),name,s*6.958,2.22,-6.85);
    for(const z of [-9,8,18.7]){
      box(steel,s*5.85,2.065,z,.72,.13,1.63);
      for(const dz of [-.42,.42]){
        pole(iron,s*5.85,z+dz,2.1,2.58,.18);
        pole(iron,s*5.85,z+dz,2.58,2.67,.245);
      }
    }
    // Twin propulsion pods and protective nozzles under the aft bottom.
    pole(iron,s*3.15,15.1,-3.65,-2.74,.36,16);
    ring(iron,s*3.15,-3.8,15.5,.88,.11);
    tube(steel,[s*3.15,-3.8,14.7],[s*3.15,-3.8,15.8],.17,16);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      part(new T.BoxGeometry(.16,.75,.09).rotateY(.45).rotateZ(a),steel,
        s*3.15-.43*Math.sin(a),-3.8+.43*Math.cos(a),15.5);
    }
  }
  box(navy,0,2.23,20.8,11.98,.46,.21);
  box(rubber,0,1.05,21.04,11.86,.5,.28);
  tube(steel,[-2.55,2.47,20.75],[2.55,2.47,20.75],.2,20);
  part(new T.PlaneGeometry(5,.63),name,0,1.63,21.012);

  // Accommodation below the bridge. Access stair arrives at the aft balcony.
  box(white,0,3.59,-11.4,9.9,3.18,12.3);
  box(navy,0,2.14,-11.4,10,.28,12.4);
  box(steel,0,5.19,-11.4,10.6,.2,12.9);
  box(white,0,6.66,-11.8,9.4,2.8,10.6);
  box(navy,0,8.13,-11.65,11.45,.27,12.55);
  box(white,0,8.32,-11.65,11.55,.16,12.65);
  guard(Array.from({length:9},(_,i)=>[-5.62+i*1.405,-17.8]),8.4);
  for(const x of [-3.6,-2.16,-.72,.72,2.16,3.6]){
    box(iron,x,6.95,-17.135,1.16,1,.087);
    box(glass,x,6.95,-17.195,1,.84,.048);
    box(white,x,7.51,-17.26,1.24,.075,.34);
    tube(iron,[x,3.85,-17.54],[x,3.85,-17.67],.323,20);
    tube(glass,[x,3.85,-17.67],[x,3.85,-17.7],.259,20);
  }
  for(const s of [-1,1]){
    box(white,3.8*s,6.63,-17.37,.13,2.65,.15);
    ring(orange,3.78*s,5.95,-17.52,.36,.09);
  }
  part(new T.PlaneGeometry(5,.64).rotateY(Math.PI),name,0,5.81,-17.124);
  for(const s of [-1,1]){
    for(const z of [-16.2,-14.5,-12.8,-11.1,-9.4,-7.7]){
      for(const [y,x] of [[3.93,4.965],[6.96,4.715]]){
        box(iron,s*x,y,z,.065,.93,1.12);
        box(glass,s*(x+.04),y,z,.04,.76,.95);
        box(white,s*x,y+.5,z,.18,.065,1.26);
      }
    }
    for(const z of [-15.9,-9.8,-7.2])pole(white,5.18*s,z,5.29,8,.075);
    guard(Array.from({length:9},(_,i)=>[s*5.62,-17.8+i*1.53]),8.4);
    guard([[s*5.62,-5.56],[s*4,-5.56],[s*2.45,-5.56],[s*.9,-5.56],[0,-5.56]],8.4);
    // Open stairway from the main deck to the first balcony.
    const x=s*4.05;
    for(let i=0;i<14;i++)box(steel,x,2.21+i*.232,-1.58-i*.26,1,.095,.285);
    for(const dx of [-.47,.47]){
      const x1=x+dx;
      tube(iron,[x1,2,-1.45],[x1,5.17,-4.99],.075);
      tube(white,[x1,3.11,-1.45],[x1,6.18,-4.99],.035);
      for(let j=0;j<=3;j++)pole(white,x1,-1.52-j*1.14,2.12+j*1.02,3.15+j*1.02,.035);
    }
    // Roof-mounted exhaust stacks, access ladders and life raft canisters.
    for(const z of [-14.8,-13.9]){
      pole(steel,s*4.91,z,8.39,11.4,.26,16);
      pole(treads,s*4.91,z,11.35,11.85,.29,16);
    }
    for(const z of [-10,-7.6]){
      box(iron,s*5.12,8.57,z,.65,.34,1.9);
      tube(white,[s*5.12,9,z-.87],[s*5.12,9,z+.87],.41,20);
      for(const dz of [-.6,.6])ring(iron,s*5.12,9,z+dz,.415,.035);
    }
    for(const dz of [-.32,.32])pole(steel,s*4.82,-12+dz,5.3,8.41,.034);
    for(let i=0;i<11;i++)tube(steel,[s*4.82,5.45+i*.27,-12.32],[s*4.82,5.45+i*.27,-11.68],.027);
  }
  guard([[-3.4,-5.06],[-1.7,-5.06],[0,-5.06],[1.7,-5.06],[3.4,-5.06]],5.29);
  for(const x of [-2.92,-1.48,0,1.48,2.92]){
    box(iron,x,6.87,-6.46,1.23,1.35,.095);
    box(glass,x,6.87,-6.4,1.08,1.18,.045);
  }
  box(navy,-1.4,3.14,-5.2,1.12,2.28,.11);
  box(white,-1.4,3.14,-5.125,.98,2.12,.06);
  box(glass,-1.4,3.56,-5.08,.64,.68,.04);
  box(iron,-1.12,3,-5.05,.22,.06,.06);
  box(iron,1.1,3.48,-5.2,2.1,1.4,.12);
  for(let i=0;i<10;i++)box(steel,1.1,2.91+.13*i,-5.12,2,.055,.11);
  for(const x of [-2.8,2.8]){
    ring(orange,x,3.6,-5.13,.36,.102);
    for(const n of [-1,1]){
      box(white,x+.36*n,3.6,-5.13,.21,.11,.21);
      box(white,x,3.6+.36*n,-5.13,.11,.21,.21);
    }
  }

  // Raked wraparound glazing, clipped corners, rain visor, roof electronics.
  box(white,0,8.85,-11.5,8.74,.92,8.64);
  box(navy,0,9.29,-11.5,8.96,.15,8.81);
  box(white,0,11.04,-11.5,9.74,.29,9.56);
  box(teal,0,11.22,-11.5,9.82,.09,9.64);
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++){
      const delta=i*1.29;
      for(const [mat,width,height,off] of [[iron,1.28,1.61,0],[glass,1.16,1.42,.05]]){
        part(new T.BoxGeometry(width,height,.08).rotateX(.18*s),mat,delta,10.13,-11.5+s*(4.5+off));
        part(new T.BoxGeometry(.08,height,width).rotateZ(-.18*s),mat,s*(4.5+off),10.13,-11.5+delta);
      }
      tube(treads,[delta-.4,9.5,-11.5+s*4.52],[delta+.39,10.51,-11.5+s*4.66],.022);
      box(blue,delta,10.79,-11.5+s*4.69,1.11,.08,.018);
      box(blue,s*4.69,10.79,-11.5+delta,.018,.08,1.11);
      for(const dir of [1,-1]){
        const edge=delta+dir*.635;
        part(new T.BoxGeometry(.047,1.68,.054).rotateX(.18*s),steel,edge,10.13,-11.5+s*4.59);
        part(new T.BoxGeometry(.054,1.68,.047).rotateZ(-.18*s),steel,s*4.59,10.13,-11.5+edge);
      }
    }
    for(const dx of [-1,1])tube(white,[s*4.43,9.25,-11.5+dx*4.43],[s*4.69,11,-11.5+dx*4.69],.13);
    for(const z of [-15.6,-7.6]){
      box(iron,s*4.12,11.4,z,.82,.27,.51);
      box(light,s*4.12,11.4,z+Math.sign(z+11.5)*.26,.7,.19,.025);
    }
    box(navy,s*4.74,11.38,-11.5,.33,.22,.8);
    pole(s>0?teal:red,s*4.74,-11.5,11.47,11.7,.12);
    pole(white,s*3,-9.45,11.25,11.86,.45,16);
    part(new T.SphereGeometry(.87,20,14),white,s*3,12.47,-9.45);
    ring(steel,s*3,12.31,-9.45,.855,.032,'y');
    pole(steel,s*3.5,-14,11.2,14.55,.028);
    for(let k=0;k<4;k++)box(steel,s*1.78,11.5,-13+k*.5,1.2,.46,.36);
  }
  for(const s of [-1,1])for(const dx of [-1,1])
    tube(white,[s*.82,11.25,-11.4+dx*.76],[s*.21,15.48,-11.4+dx*.21],.065);
  for(let i=0;i<4;i++){
    const w=.82-.144*i,y=11.28+i;
    box(white,0,y,-11.4,w*2+.18,.075,w*2+.18);
    for(const s of [-1,1])tube(steel,[s*w,y,-11.4-w],[s*(w-.144),y+1,-11.4+w-.144],.035);
  }
  pole(white,0,-11.4,14.2,17.05,.095,12,.046);
  box(white,0,15.39,-11.4,4.1,.13,.31);
  for(const x of [-1.75,1.75])pole(iron,x,-11.4,15.43,16.45,.023);
  pole(red,0,-11.4,17.05,17.19,.083);
  pole(white,0,-14.5,11.2,12.5,.29,16);
  box(white,0,12.65,-14.5,3.85,.29,.44);
  box(blue,0,12.6,-14.255,3.2,.11,.05);
  const bridgeName=lettering('海   巡    0 1','#12374d','#ffffff');
  part(new T.PlaneGeometry(4.2,.53),bridgeName,0,8.83,-7.165);

  // Foredeck windlass and fairleads.
  for(const s of [-1,1]){
    box(steel,1.55*s,2.12,-19.35,1.6,.24,1.5);
    pole(iron,1.55*s,-19.35,2.24,2.9,.54,20);
    pole(steel,1.55*s,-19.35,2.85,3.03,.63,20);
    tube(treads,[1.55*s,2.44,-19.9],[1.44*s,2.38,-21.4],.1);
    box(steel,1.44*s,2.22,-21.4,.75,.44,.62);
  }

  // Over-moonpool launch frame. The drum leads to a centre sheave and its
  // forward tangent continues straight down to the recorded anchor at -1.2 m.
  for(const s of [-1,1]){
    const x=s*2.75;
    box(iron,x,2.12,.25,1.25,.24,3);
    box(yellow,x,4.86,.36,.51,5.51,.59);
    tube(yellow,[x,2.26,1.57],[x,6,.5],.203);
    tube(yellow,[x,2.26,-1.12],[x,4.85,.14],.18);
    for(const z of [-.85,.1,1.32])for(const dx of [-.46,.46])pole(steel,x+dx,z,2.24,2.33,.062);
    for(let j=0;j<3;j++)box(treads,x,6.42+j*.34,.661,.514,.145,.035);
    box(yellow,s*1.68,2.16,0,.16,.32,4.32);
    box(yellow,0,2.16,s*2.08,3.2,.32,.16);
  }
  box(yellow,0,7.82,.36,6.35,.54,.69);
  box(iron,0,7.51,.36,5.95,.12,.53);
  box(iron,0,7.3,.36,.92,.42,.88);
  tube(treads,[-.16,6.86,.36],[.16,6.86,.36],.355,24);
  for(const x of [-.22,.22])box(yellow,x,6.99,.36,.115,.88,.74);
  tube(yellow,[0,-1.2,0],[0,6.86,0],.021);
  const fairlead=new T.QuadraticBezierCurve3(new T.Vector3(0,6.86,0),
    new T.Vector3(0,7.51,0),new T.Vector3(0,7.14,.6));
  part(new T.TubeGeometry(fairlead,8,.021,6),yellow);
  tube(yellow,[0,7.14,.6],[0,4.58,6.35],.021);
  box(iron,0,2.16,5.85,4.5,.32,3.12);
  tube(rubber,[-1.36,3.55,5.85],[1.36,3.55,5.85],1.14,32);
  for(let i=0;i<28;i++)ring(i%5?iron:steel,-1.28+i*.095,3.55,5.85,1.14,.043,'x');
  for(const s of [-1,1]){
    const x=s*1.43;
    tube(yellow,[x-.08,3.55,5.85],[x+.08,3.55,5.85],1.36,32);
    for(const z of [4.73,6.97])tube(yellow,[s*1.71,2.29,z],[s*1.71,3.58,5.85],.17);
    tube(steel,[x,3.55,5.85],[s*1.96,3.55,5.85],.26,16);
  }
  box(teal,1.82,2.92,5.85,.65,1.27,1.24);

  // Container workshop and hydraulic power pack with doors, vents and skids.
  function module(x,z,w,d,h,color){
    box(iron,x,2.1,z,w+.15,.2,d+.15);
    box(color,x,2.2+h/2,z,w,h,d);
    box(white,x,2.24+h,z,w+.08,.1,d+.08);
    for(const s of [-1,1]){
      for(let j=-d/2+.16;j<d/2;j+=.29)box(color,x+s*(w/2+.025),2.2+h/2,z+j,.06,h-.18,.09);
      box(iron,x+s*w*.24,2.2+h/2,z+d/2+.02,w*.47,h-.18,.06);
      box(color,x+s*w*.24,2.2+h/2,z+d/2+.06,w*.43,h-.27,.055);
      pole(steel,x+s*.24,z+d/2+.13,2.35,2.1+h,.038);
    }
    for(const s of [-1,1])for(const end of [-1,1])
      box(white,x+s*w*.5,2.2+h/2,z+end*d*.5,.11,h,.11);
  }
  module(-4.32,5.46,2.39,6.06,2.51,teal);
  module(4.31,5.32,2.04,3.57,1.86,white);
  for(let j=0;j<10;j++)box(iron,5.428,2.64+j*.109,5.31,.064,.058,2.62);
  for(const x of [-4.9,-3.79]){
    box(steel,x,4.82,4.42,.85,.18,1.58);
    for(let i=0;i<9;i++)box(iron,x,4.935,3.83+i*.15,.73,.045,.065);
  }

  // Pedestal crane with paired cheeks, hydraulic rams and a suspended block.
  const craneX=-4.53;
  pole(iron,craneX,11.65,2,2.35,1.1,24);
  pole(yellow,craneX,11.65,2.35,4.84,.76,24,.67);
  for(const y of [2.65,4.57,4.88])pole(iron,craneX,11.65,y,y+.14,.82,24);
  box(yellow,craneX,5.58,11.65,1.27,1.48,1.21);
  const pivot=[craneX,6.1,11.65],knuckle=[-3.44,9.4,15.44],tip=[.85,7.94,16.8];
  const member=(m,a,b,w,h)=>{
    const A=new T.Vector3(...a),B=new T.Vector3(...b),v=B.clone().sub(A);
    const geo=new T.BoxGeometry(w,h,v.length());
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),v.normalize()));
    const centre=A.lerp(B,.5);
    part(geo,m,centre.x,centre.y,centre.z);
  };
  member(yellow,pivot,knuckle,.79,.83);
  member(yellow,knuckle,tip,.62,.61);
  for(const p of [pivot,knuckle,tip]){
    const [x,y,z]=p;
    tube(iron,[x-.48,y,z],[x+.48,y,z],.29,16);
    tube(yellow,[x-.51,y,z],[x+.51,y,z],.16,16);
  }
  for(const side of [-1,1]){
    const x=craneX+side*.38;
    tube(iron,[x,4.9,12.2],[x+.47,6.78,14.18],.132);
    tube(steel,[x+.47,6.78,14.18],[x+.88,8.79,14.94],.083);
    tube(iron,[-3.8,8.66,14.58+side*.22],[-2.07,8.57,15.83+side*.22],.1);
    tube(steel,[-2.07,8.57,15.83+side*.22],[-1.11,8.61,16.11+side*.22],.069);
    tube(treads,[.85+side*.12,7.92,16.8],[.85+side*.12,4.18,16.8],.024);
  }
  box(iron,.85,4.12,16.8,.47,.6,.33);
  box(yellow,.85,4.13,16.8,.49,.26,.35);
  part(new T.TorusGeometry(.18,.055,6,16,Math.PI*1.52).rotateZ(1.45),steel,.85,3.65,16.8);

  // Inflatable tender on chocks on the starboard quarter.
  const rx=4.68,rz=13.95;
  for(const dz of [-1.44,1.44])box(steel,rx,2.38,rz+dz,2.4,.76,.27);
  box(orange,rx,2.88,rz,1.78,.35,4.78);
  for(const s of [-1,1]){
    tube(orange,[rx+s*.88,3.15,rz+2.37],[rx+s*.88,3.15,rz-2.18],.3,14);
    tube(orange,[rx+s*.88,3.15,rz-2.18],[rx,3.28,rz-2.85],.3,14);
    for(const dz of [-1.65,-.3,1.3])ring(treads,rx+s*.88,3.15,rz+dz,.3,.04);
    box(iron,rx,3.21,rz+s*.75,1.49,.17,.35);
  }
  box(treads,rx,3.14,rz+2.52,.48,.92,.54);
  box(white,rx,3.5,rz-.28,.57,.9,.54);
  box(glass,rx,4,rz-.55,.57,.28,.035);
  for(const s of [-1,1])for(const z of [9.15,17.68]){
    box(iron,5.93*s,2.18,z,.75,.36,.72);
    pole(white,5.93*s,z,2.32,3.31,.15);
    pole(orange,5.93*s,z,3.31,3.44,.21);
  }

  for(const [material,parts] of batches){
    const merged=mergeGeometries(parts);
    add(merged,material,'ship-fittings');
    for(const geometry of parts)geometry.dispose();
  }
  return group;
}
