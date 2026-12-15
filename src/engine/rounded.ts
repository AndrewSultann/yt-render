// @ts-nocheck
// The rounded cast from the Bite of History character pack (rounded-cast/cast.mjs), its demo page stripped:
// figure(spec) builds one performer; .pose(state, angle, blink) applies a pose from rmoves.sample().
import * as THREE from 'three';
export const castSpecs = {
  theo: {name:'Theo', clothes:0x37766e, trim:0x244c52, shirt:0xebd4a0, pants:0x33333d, hair:0x432c35, hairstyle:'swept', detail:'zip', expression:0.20,
    description:'A swept fringe, teal jacket, and easy smile. A flexible host, historical reenactment lead, or interview subject.'},
  noor: {name:'Noor', clothes:0x674e85, trim:0x443759, shirt:0xf0c8a8, pants:0x273750, hair:0x2f2636, hairstyle:'bob', detail:'scarf', expression:0.03,
    description:'A rounded bob, plum coat, and an observant expression. Cast Noor as a researcher, detective, or witness.'},
  ren: {name:'Ren', clothes:0xaa7640, trim:0x714a33, shirt:0xecca80, pants:0x41474c, hair:0x52342d, hairstyle:'close', detail:'vest', expression:-0.09,
    description:'Close-cropped hair, a narrow moustache, and a work vest. A shopkeeper, mechanic, or person with a story to tell.'},
  ada: {name:'Ada', clothes:0x476ca4, trim:0x2d456a, shirt:0xe9b4a4, pants:0x2e3b58, hair:0x3f2835, hairstyle:'curls', detail:'sweater', expression:0.13,
    description:'Soft curls, a cobalt pullover, and a warm smile. Useful as an explainer, inventor, or curious bystander.'}
};
const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const up=v(0,1,0);
const sphere=new THREE.SphereGeometry(1,28,18);
const ringGeometry=new THREE.TorusGeometry(1,.12,10,32);
const matte=(color,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness});
let skin=matte(0xd49a78,.81);
let crease=matte(0x945c4e,.88);
const lip=matte(0x814846);
const ink=matte(0x272531);
const shoe=matte(0x282a32,.61);
const white=matte(0xf1e5d6);
const sole=matte(0x6d5b54);
const benchMat=matte(0x9c7a5c);
const wallMat=matte(0x76889b);

function mesh(parent,geometry,material,x=0,y=0,z=0) {
  const item=new THREE.Mesh(geometry,material);
  item.position.set(x,y,z);
  item.castShadow=true;
  item.receiveShadow=true;
  parent.add(item);
  return item;
}
function oval(parent,material,x,y,z,sx,sy,sz) {
  const item=mesh(parent,sphere,material,x,y,z);
  item.scale.set(sx,sy,sz);
  return item;
}
function lathe(parent,material,profile,depth=1) {
  const item=mesh(parent,new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),44),material);
  item.scale.z=depth;
  return item;
}
function ribbon(parent,points,radius,material) {
  return mesh(parent,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>v(...p))),20,radius,8,false),material);
}

function makeHand(parent) {
  const wrist=new THREE.Group();
  parent.add(wrist);
  oval(wrist,skin,0,.059,0,.076,.087,.040);
  const digits=[-.054,-.018,.019,.052].map((x,index)=>{
    const hinge=new THREE.Group();
    hinge.position.set(x,.123-(index===0||index===3?.012:0),0);
    wrist.add(hinge);
    const length=[.070,.098,.092,.067][index];
    oval(hinge,skin,0,length*.32,0,.019,length*.50,.020);
    const tip=new THREE.Group();
    tip.position.y=length*.63;
    hinge.add(tip);
    oval(tip,skin,0,length*.16,0,.017,length*.40,.019);
    return {hinge,tip};
  });
  const thumb=oval(wrist,skin,-.064,.058,.015,.024,.062,.027);
  thumb.rotation.z=.61;
  return {wrist,pose(position,direction,curl,side,shape,roll) {
    wrist.position.copy(position);
    wrist.quaternion.setFromUnitVectors(up,direction);
    wrist.rotateY(roll);
    wrist.scale.x=side;
    digits.forEach(({hinge,tip},i)=>{
      const bend=shape==='point' && i===0 ? 0 : curl;
      hinge.rotation.x=-bend*(.91+(i%2)*.08);
      hinge.rotation.z=(i-1.5)*.095*(1-bend);
      tip.rotation.x=-1.36*bend;
    });
    thumb.position.y=shape==='thumb'?.131:.058;
    thumb.rotation.z=shape==='thumb'?.22:.61;
    thumb.rotation.x=-.45*curl;
  }};
}

function limbs(parent,material,upperRadius,lowerRadius) {
  const rings=15, sides=18;
  const positions=new THREE.BufferAttribute(new Float32Array(rings*sides*3),3).setUsage(THREE.DynamicDrawUsage);
  const indices=[];
  for(let ring=0;ring<rings-1;ring++){
    for(let side=0;side<sides;side++){
      const a=ring*sides+side, b=ring*sides+(side+1)%sides;
      indices.push(a,a+sides,b,b,a+sides,b+sides);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',positions);
  geometry.setIndex(indices);
  mesh(parent,geometry,material).frustumCulled=false;
  const axis=v(), bend=v(), end=v(), middle=v(), normal=v(), radial=v(), tangent=v(), point=v();
  const near=v(), far=v();
  return {pose(start,target,pole,first,second) {
    axis.subVectors(target,start);
    const reach=THREE.MathUtils.clamp(axis.length(),Math.abs(first-second)+.015,first+second-.008);
    axis.normalize();
    bend.subVectors(pole,start);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize();
    const front=(first*first-second*second+reach*reach)/(2*reach);
    middle.copy(start).addScaledVector(axis,front).addScaledVector(bend,Math.sqrt(Math.max(0,first*first-front*front)));
    end.copy(start).addScaledVector(axis,reach);
    near.copy(middle).lerp(start,.24);
    far.copy(middle).lerp(end,.24);
    normal.crossVectors(bend,axis).normalize();
    for(let ring=0;ring<rings;ring++){
      const t=ring/(rings-1);
      if(t<.33){
        point.copy(start).lerp(near,t/.33);
        tangent.subVectors(near,start);
      }else if(t>.67){
        point.copy(far).lerp(end,(t-.67)/.33);
        tangent.subVectors(end,far);
      }else{
        const u=(t-.33)/.34;
        point.copy(near).multiplyScalar((1-u)*(1-u)).addScaledVector(middle,2*u*(1-u)).addScaledVector(far,u*u);
        tangent.copy(near).multiplyScalar(u-1).addScaledVector(middle,1-2*u).addScaledVector(far,u);
      }
      radial.crossVectors(normal,tangent).normalize();
      const radius=THREE.MathUtils.lerp(upperRadius,lowerRadius*.76,t)*(1+.05*Math.sin(Math.PI*t));
      for(let side=0;side<sides;side++){
        const angle=side*Math.PI*2/sides, a=Math.cos(angle)*radius, b=Math.sin(angle)*radius;
        positions.setXYZ(ring*sides+side,point.x+normal.x*a+radial.x*b,point.y+normal.y*a+radial.y*b,point.z+normal.z*a+radial.z*b);
      }
    }
    positions.needsUpdate=true;
    geometry.computeVertexNormals();
    return end;
  }};
}

export function figure(spec) {
  const actor=new THREE.Group();
  // our additions for history: a skin tone per character, period clothes and hats, a build
  if(spec.skin!==undefined){
    skin=matte(spec.skin,.81);
    crease=matte(new THREE.Color(spec.skin).multiplyScalar(.7).getHex(),.88);
  }
  const textile=matte(spec.clothes), trim=matte(spec.trim), shirt=matte(spec.shirt);
  const trousers=matte(spec.pants), hair=matte(spec.hair,.68);
  const torso=new THREE.Group();
  actor.add(torso);
  lathe(torso,textile,[[0,0],[.245,0],[.326,.063],[.359,.21],[.373,.38],[.375,.51],[.337,.629],[.215,.699],[0,.70]],.75);
  oval(torso,trousers,0,.012,0,.293,.157,.208);
  oval(torso,shirt,0,.642,.142,.132,.056,.110);
  oval(torso,skin,0,.725,0,.114,.165,.107);
  if(spec.round) torso.scale.set(1+spec.round*.22,1,1+spec.round*.22);
  const cloth=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.8,side:THREE.DoubleSide});
  if(spec.coat){
    // the long coat's skirts, open at the front, flaring to the knee
    const g=new THREE.LatheGeometry([[.36,.14],[.38,0],[.41,-.2],[.45,-.42],[.47,-.48]].map(([x,y])=>new THREE.Vector2(x,y)),44,.55,Math.PI*2-1.1);
    const sk=mesh(torso,g,cloth(spec.clothes));
    sk.scale.z=.8;
    // pocket flaps and turned-back lining at the front edges
    for(const side of [-1,1]){
      const flap=oval(torso,trim,side*.27,-.12,.25,.11,.03,.03);
      flap.rotation.y=-side*.5;
    }
  }
  if(spec.dress){
    const g=new THREE.LatheGeometry([[0,.14],[.33,.14],[.37,-.15],[.44,-.55],[.52,-.98],[.5,-1.03],[0,-1.03]].map(([x,y])=>new THREE.Vector2(x,y)),44);
    const d=mesh(torso,g,cloth(spec.clothes));
    d.scale.z=.82;
    if(spec.apron){
      const ag=new THREE.LatheGeometry([[.335,.1],[.38,-.2],[.45,-.6],[.5,-.92]].map(([x,y])=>new THREE.Vector2(x,y)),20,-.7,1.4);
      const a=mesh(torso,ag,cloth(spec.apron));
      a.scale.set(1.02,1,.86);
    }
  }
  if(spec.detail==='zip'){
    ribbon(torso,[[0,.11,.231],[.012,.32,.275],[.016,.51,.278],[.011,.62,.218]],.012,trim);
    oval(torso,white,.012,.564,.255,.021,.012,.012);
    for(const x of [-1,1]) ribbon(torso,[[x*.125,.252,.251],[x*.192,.214,.230],[x*.243,.208,.209]],.011,trim);
  } else if(spec.detail==='scarf'){
    const wrap=mesh(torso,ringGeometry,shirt,0,.674,0);
    wrap.rotation.x=Math.PI/2;
    wrap.scale.set(.148,.134,.165);
    const tail=oval(torso,shirt,.105,.496,.249,.062,.181,.027);
    tail.rotation.z=.18;
  } else if(spec.detail==='vest'){
    for(const side of [-1,1]){
      const strap=oval(torso,trim,side*.16,.424,.247,.039,.228,.023);
      strap.rotation.z=side*.14;
      oval(torso,white,side*.135,.323,.276,.017,.017,.012);
      oval(torso,trim,side*.185,.203,.229,.086,.048,.020);
    }
  } else {
    const band=mesh(torso,ringGeometry,trim,0,.627,.021);
    band.rotation.x=Math.PI/2;
    band.scale.set(.147,.135,.17);
    oval(torso,trim,0,.19,.250,.179,.056,.023);
  }

  const head=new THREE.Group();
  head.position.set(0,.75,.015);
  torso.add(head);
  lathe(head,skin,[[0,0],[.112,.032],[.178,.084],[.224,.166],[.243,.255],[.239,.365],[.211,.462],[.151,.531],[.07,.555],[0,.558]],.93);
  const eyes=[], brows=[];
  for(const side of [-1,1]){
    oval(head,skin,side*.230,.244,-.008,.052,.080,.036);
    oval(head,crease,side*.256,.243,.016,.018,.043,.012);
    const eye=new THREE.Group();
    eye.position.set(side*.100,.294,.204);
    head.add(eye);
    oval(eye,white,0,0,0,.052,.035,.018);
    oval(eye,ink,-side*.006,0,.018,.024,.026,.011);
    oval(eye,white,-side*.006-.007,.008,.028,.007,.008,.004);
    eyes.push(eye);
    const brow=oval(head,hair,side*.099,.354,.203,.068,.012,.018);
    brow.rotation.z=side*(.18-spec.expression);
    brows.push(brow);
  }
  oval(head,skin,0,.229,.229,.042,.061,.053);
  oval(head,skin,.022,.193,.256,.037,.022,.024);
  const smile=ribbon(head,[[-.066,.137+spec.expression*.049,.171],[0,.131,.191],[.066,.137+spec.expression*.049,.171]],.010,lip);
  const frown=ribbon(head,[[-.06,.117,.174],[0,.145,.194],[.06,.117,.174]],.009,lip);
  const mouth=oval(head,lip,0,.132,.195,.058,.016,.016);
  const teeth=oval(head,white,0,.145,.210,.043,.007,.004);
  if(spec.hairstyle==='swept'){
    const sweep=oval(head,hair,-.023,.474,-.011,.231,.128,.207);
    sweep.rotation.z=.23;
    const forelock=oval(head,hair,-.096,.463,.138,.147,.065,.093);
    forelock.rotation.z=.47;
  }else if(spec.hairstyle==='bob'){
    oval(head,hair,0,.354,-.071,.256,.237,.217);
    const fringe=oval(head,hair,.011,.477,.081,.211,.104,.152);
    fringe.rotation.z=-.24;
    for(const side of [-1,1]) oval(head,hair,side*.201,.293,-.012,.066,.169,.102);
  }else if(spec.hairstyle==='close'){
    oval(head,hair,0,.457,-.014,.213,.114,.188);
    for(const side of [-1,1]) {
      const moustache=oval(head,hair,side*.032,.166,.196,.044,.015,.022);
      moustache.rotation.z=side*-.22;
    }
  }else{
    oval(head,hair,0,.467,-.043,.224,.098,.185);
    for(let i=0;i<9;i++){
      const angle=i*Math.PI*2/9;
      oval(head,hair,Math.cos(angle)*.171,.492+.022*Math.sin(i*3),Math.sin(angle)*.139-.023,.078,.084,.079);
    }
    oval(head,hair,-.024,.551,-.014,.132,.061,.112);
  }

  if(spec.hat&&spec.hat!=='none'){
    const hm=matte(spec.hatColor??0x2a2228,.7);
    const hat=new THREE.Group();
    head.add(hat);
    if(spec.hat==='tricorn'){
      hat.position.set(0,.47,-.01);
      mesh(hat,new THREE.CylinderGeometry(.2,.235,.16,32),hm,0,.07,0);
      for(let i=0;i<3;i++){
        const a=(i/3)*Math.PI*2;
        const leaf=new THREE.Group();
        leaf.rotation.y=a;
        hat.add(leaf);
        const sh=new THREE.Shape();
        sh.moveTo(-.3,0);sh.quadraticCurveTo(0,-.05,.3,0);sh.quadraticCurveTo(0,.2,-.3,0);
        const m=mesh(leaf,new THREE.ExtrudeGeometry(sh,{depth:.018,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:2}),hm,0,-.005,.2);
        m.rotation.x=-.12;
        if(spec.hatTrim!==undefined){
          const t=mesh(m,new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(v(-.28,.012,.02),v(0,.19,.02),v(.28,.012,.02)),20,.011,6),matte(spec.hatTrim,.35));
          void t;
        }
      }
    }else if(spec.hat==='tophat'){
      hat.position.set(0,.46,-.01);
      mesh(hat,new THREE.CylinderGeometry(.33,.33,.025,40),hm,0,0,0);
      mesh(hat,new THREE.CylinderGeometry(.2,.19,.36,40),hm,0,.18,0);
      mesh(hat,new THREE.CylinderGeometry(.196,.196,.06,40),matte(spec.hatTrim??0x8a1a24,.5),0,.04,0);
    }else if(spec.hat==='cap'){
      hat.position.set(0,.44,0);
      const c=oval(hat,hm,0,.02,-.02,.255,.14,.25);
      void c;
      const peak=oval(hat,hm,0,-.02,.2,.19,.025,.12);
      peak.rotation.x=.15;
    }else if(spec.hat==='bonnet'){
      hat.position.set(0,.34,-.02);
      oval(hat,hm,0,.06,-.02,.27,.25,.27);
      const fr=mesh(hat,new THREE.TorusGeometry(.25,.035,10,40),hm,0,-.02,.07);
      fr.rotation.x=1.1;
      if(spec.hatTrim!==undefined){ const b=mesh(hat,new THREE.TorusGeometry(.262,.014,8,40),matte(spec.hatTrim,.6),0,.03,.03); b.rotation.x=1.25; }
    }
  }
  const arms=[-1,1].map(side=>({
    side, chain:limbs(actor,textile,.137,.108),
    shoulder:oval(actor,textile,0,0,0,.147,.149,.143),
    cuff:oval(actor,trim,0,0,0,.078,.052,.080),
    hand:makeHand(actor)
  }));
  const legs=[-1,1].map(side=>{
    const foot=new THREE.Group();
    actor.add(foot);
    oval(foot,shoe,0,-.046,.069,.111,.100,.182);
    oval(foot,sole,0,-.108,.077,.114,.029,.187);
    return {side,chain:limbs(actor,trousers,.148,.106),foot};
  });
  const bench=new THREE.Group();
  actor.add(bench);
  mesh(bench,new THREE.BoxGeometry(.91,.09,.50),benchMat,0,.507,-.162);
  for(const side of [-1,1]) mesh(bench,new THREE.BoxGeometry(.085,.46,.39),benchMat,side*.32,.233,-.163);
  const wall=new THREE.Group();
  actor.add(wall);
  mesh(wall,new THREE.BoxGeometry(.12,2.63,.91),wallMat,.731,1.315,-.19);
  mesh(wall,new THREE.BoxGeometry(.129,.09,.93),trim,.728,.048,-.19);
  return {actor,wrists:arms.map(a=>a.hand.wrist),pose(state,angle,blink) {
    torso.position.set(...state.hip);
    torso.rotation.set(...state.lean);
    torso.scale.y=state.chest;
    head.rotation.set(...state.head);
    actor.rotation.y=angle;
    bench.visible=state.prop==='bench';
    wall.visible=state.prop==='wall';
    const open=state.mouth>.20;
    smile.visible=!open&&state.expression!=='sad';
    frown.visible=state.expression==='sad';
    mouth.visible=open;
    mouth.scale.set(state.expression==='alarm'?.045:.056,.009+state.mouth*.052,.016);
    mouth.position.y=.143-state.mouth*.025;
    teeth.visible=open&&state.expression!=='alarm'&&state.mouth>.42;
    eyes.forEach((eye,i)=>{
      const side=i===0?-1:1;
      eye.scale.y=blink?.10:state.eye;
      brows[i].position.y=.354+state.brow;
      brows[i].rotation.z=side*(state.expression==='sad'?-.47:.18-spec.expression);
    });
    for(const [i,{side,chain,foot}] of legs.entries()) {
      const hip=v(...state.hip);
      hip.x+=side*.162;
      const ankle=v(...state.feet[i]);
      const kneeGuide=v(hip.x+side*.10,.56,.67);
      foot.position.copy(chain.pose(hip,ankle,kneeGuide,.51,.49));
      foot.rotation.x=state.toe[i];
      foot.rotation.y=side*.10;
    }
    for(const [i,{side,chain,shoulder,cuff,hand}] of arms.entries()) {
      const shoulderAt=v(side*.337,.546*state.chest,0).applyEuler(torso.rotation).add(torso.position);
      shoulder.position.copy(shoulderAt);
      const pose=state.hands[i];
      const destination=v(...pose.position).add(torso.position);
      const elbowGuide=v(side*.66,.21,-.12).add(torso.position);
      const wrist=chain.pose(shoulderAt,destination,elbowGuide,.33,.32);
      cuff.position.copy(wrist);
      hand.pose(wrist,v(...pose.direction).normalize(),pose.curl,side,pose.shape,pose.roll);
    }
  }};
}
