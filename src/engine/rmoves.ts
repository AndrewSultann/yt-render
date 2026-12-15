// @ts-nocheck
// The rounded cast's 21 motions (rounded-cast/moves.mjs from the Bite of History character pack).
const tau = Math.PI * 2;
const cycle = (time, rate) => Math.sin(time * rate * tau);
const rise = (time, start, end) => {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return t * t * (3 - 2 * t);
};
const pulse = (time, rate) => (cycle(time,rate) + 1) / 2;

function hand(side, x, y, z, direction, curl = 0.36, shape = 'relaxed',roll = 0) {
  return {position:[side*x,y,z], direction, curl, shape, roll};
}

function neutral(t) {
  const breathing = cycle(t,.26);
  return {
    hip:[0,1.07 + breathing*.008,0], chest:1+breathing*.014, lean:[0,0,0], head:[0,0,0],
    feet:[[-.18,.138,.025],[.18,.138,.025]], toe:[0,0],
    hands:[-1,1].map(side=>hand(side,.427,-.023,.068 + breathing*.007,[side*.11,-1,.12])),
    eye:1, brow:0, mouth:0, expression:'neutral'
  };
}

function speaking(p,t,intensity=.85) {
  const syllable=Math.max(0,cycle(t,3.4)*.52+cycle(t,5.2)*.31+cycle(t,7.1)*.17);
  const phrase=.42 + .58*pulse(t,.73);
  p.mouth=.10+syllable*phrase*intensity;
  p.head=[.072*cycle(t,.91),.12*cycle(t,.31),.04*cycle(t,.53)];
  p.brow=.045*pulse(t,1.05);
}
function describe(p,t) {
  const reach=.4+.4*pulse(t,.62);
  p.hands[1]=hand(1,.47,.09+.34*reach,.15+.25*reach,[.31,.60,.68],.13,'relaxed',-.38);
}
function sit(p) {
  p.hip=[0,.70,-.06];
  p.lean=[.085,0,0];
  p.feet=[[-.18,.138,.44],[.18,.138,.40]];
  p.hands=[-1,1].map(side=>hand(side,.20,-.034,.36,[side*.1,-.24,1],.27,'relaxed',side*.23));
}
function gait(p,t,run) {
  const rate=run?1.75:1.06;
  const stride=run?.47:.19;
  const bob=Math.cos(t*tau*rate*2);
  p.hip=[.046*cycle(t,rate),1.054+(run?.070:.025)*(-bob),0];
  p.lean=[run?.20:.072,.095*cycle(t,rate),-.038*cycle(t,rate)];
  p.head=[-.08,-p.lean[1]*.65,p.lean[2]*-.53];
  for(const [index,side] of [-1,1].entries()){
    const phase=(t*rate+index*.5)%1;
    const contact=run?.44:.59;
    const x=side*.171;
    const swing=(phase-contact)/(1-contact);
    const grounded=phase<contact;
    const lift=grounded?0:Math.sin(Math.PI*swing)*(run?.43:.19);
    const footZ=grounded?stride*(1-2*phase/contact):stride*(2*rise(swing,0,1)-1);
    p.feet[index]=[x,.138+lift,footZ];
    p.toe[index]=grounded?-.08*cycle(phase/contact,.5):.75*Math.sin(Math.PI*swing);
    const arm=-cycle(t+index*.5/rate,rate);
    p.hands[index]=run?
      hand(side,.40,.12+arm*.12,.23+arm*.27,[side*.08,.72,arm*.28],.82):
      hand(side,.41,-.005,.049+arm*.29,[side*.12,-1,arm*.32],.34);
  }
}

export const moves = {
  idle:{label:'Breathing idle', group:'Locomotion', cue:'Slow breathing and occasional blinks.', frame:1.15, pose(){}},
  walk:{label:'Walking', group:'Locomotion', cue:'Alternating footfalls with opposite arm swing. Select one character to see them walk around the stage.',frame:.68,pose:(p,t)=>gait(p,t,false)},
  run:{label:'Running in place', group:'Locomotion', cue:'A forward lean, higher knee lift, and faster arm swing.',frame:.50,pose:(p,t)=>gait(p,t,true)},
  step:{label:'Weight shift', group:'Locomotion', cue:'One foot lifts while the hips shift over the support leg.',frame:.60,pose(p,t){
    const shift=cycle(t,.48);
    p.hip=[-.13*shift,1.07+.025*Math.abs(shift),0];
    p.lean=[.04,0,-.10*shift];
    for(const [i,side] of [-1,1].entries()){
      const lift=Math.max(0,shift*side);
      p.feet[i]=[side*(.17+.10*lift),.138+.38*lift,.035+.19*lift];
      p.toe[i]=.5*lift;
    }
  }},
  talk:{label:'Talking', group:'Speaking and gestures', cue:'A looping speaking motion with small head and hand accents.',frame:1.42,pose(p,t){speaking(p,t);describe(p,t);}},
  gesture:{label:'Explain', group:'Speaking and gestures', cue:'An open hand illustrates a point while the other rests.',frame:1.36,pose:describe},
  wave:{label:'Waving', group:'Speaking and gestures', cue:'A raised hand waves from the wrist.',frame:1.37,pose(p,t){
    const wave=cycle(t,2.45);
    p.hands[1]=hand(1,.48+.06*wave,.60,.22,[.22+.44*wave,1,.09],.04,'relaxed',-.25);
    p.head[2]=.10;
    p.mouth=.16;
  }},
  point:{label:'Pointing', group:'Speaking and gestures', cue:'The eyes lead the gesture and the index finger points across the frame.',frame:1.28,pose(p,t){
    p.hands[1]=hand(1,.84,.47,.21,[1,.075,.14],.96,'point',.10);
    p.head[1]=.44+.085*cycle(t,.34);
    p.lean[2]=-.13;
  }},
  thumb:{label:'Thumbs up', group:'Speaking and gestures', cue:'A closed fist with the thumb raised clearly.',frame:1.11,pose(p,t){
    p.hands[1]=hand(1,.37,.40+.026*cycle(t,.82),.44,[.05,.98,.04],.97,'thumb',.14);
    p.head[2]=.10;
    p.mouth=.12;
  }},
  agree:{label:'Agreeing', group:'Speaking and gestures', cue:'An open palm accompanies two gentle nods.',frame:1.05,pose(p,t){
    p.head[0]=.20*cycle(t,1.05);
    p.hands[1]=hand(1,.42,.28,.38,[.38,.57,.54],.10,'relaxed',-.21);
    p.brow=.03;
  }},
  yes:{label:'Nodding (yes)', group:'Speaking and gestures', cue:'Two beats of vertical head motion.',frame:1.05,pose(p,t){p.head[0]=.25*cycle(t,1.16);}},
  no:{label:'Head shake (no)', group:'Speaking and gestures', cue:'A clear side-to-side head shake.',frame:1.07,pose(p,t){p.head[1]=.44*cycle(t,1.54);}},
  shock:{label:'Surprised or shocked', group:'Reactions', cue:'The torso recoils, the hands open, and the mouth drops.',frame:.9,pose(p,t){
    const jolt=1-.21*rise(t,.75,1.55);
    p.hip[2]=-.10*jolt;
    p.lean[0]=-.19*jolt;
    p.head[0]=-.12*jolt;
    p.brow=.075*jolt;
    p.eye=1.31;
    p.mouth=.94*jolt;
    p.expression='alarm';
    p.hands=[-1,1].map(side=>hand(side,.55,.56,.29,[side*.22,1,.13],.04,'relaxed',side*.17));
  }},
  think:{label:'Thinking', group:'Reactions', cue:'An index finger rises to the chin while the eyes turn upward.',frame:1.26,pose(p,t){
    p.hands[1]=hand(1,.066,.64,.29,[-.13,1,-.15],.87,'point',-.31);
    p.head=[-.14,.26+.13*cycle(t,.20),-.15];
    p.brow=.04;
  }},
  shrug:{label:'Shrugging', group:'Reactions', cue:'The shoulders lift while both palms turn up.',frame:1.21,pose(p,t){
    const riseAndFall=.56+.43*pulse(t,.62);
    p.hip[1]+=.038*riseAndFall;
    p.chest+=.050*riseAndFall;
    p.brow=.058*riseAndFall;
    p.head[2]=.15*riseAndFall;
    p.hands=[-1,1].map(side=>hand(side,.56,.21+.18*riseAndFall,.31,[side*.65,.16,.75],.06,'relaxed',side*1.26));
  }},
  sad:{label:'Sad idle', group:'Reactions', cue:'A dropped gaze, slack arms, and shallow breathing.',frame:1.17,pose(p,t){
    p.hip[1]-=.06;
    p.lean[0]=.20;
    p.head=[.34,.085*cycle(t,.2),-.09];
    p.eye=.71;
    p.expression='sad';
    p.brow=.018;
    p.hands=[-1,1].map(side=>hand(side,.38,-.020,.18,[side*.07,-1,.21],.18));
  }},
  scared:{label:'Scared or terrified', group:'Reactions', cue:'Protective hands, wide eyes, and a small tremor.',frame:1.34,pose(p,t){
    const tremor=cycle(t,7.3)*.014;
    p.hip=[tremor,.95,-.06];
    p.lean=[-.13,0,tremor*2];
    p.head=[-.10,cycle(t,.66)*.14,tremor*2];
    p.eye=1.44;
    p.brow=.09;
    p.mouth=.72+.12*cycle(t,5.7);
    p.expression='alarm';
    p.hands=[-1,1].map(side=>hand(side,.34+tremor,.64+tremor,.37,[side*.06,1,.22],.25,'relaxed',side*.58));
  }},
  sit:{label:'Sitting idle', group:'Seated and supported', cue:'Seated breathing with both hands resting on the thighs.',frame:1.4,prop:'bench',pose:sit},
  sitTalk:{label:'Sitting talking', group:'Seated and supported', cue:'Gentle speech and restrained hand gestures for calmer scenes.',frame:1.42,prop:'bench',pose(p,t){
    sit(p);
    speaking(p,t,.57);
    const lift=.28*pulse(t,.62);
    p.hands[1]=hand(1,.29,.042+lift,.38,[.18,.42+lift,.82],.17,'relaxed',-.33);
  }},
  crouch:{label:'Crouch and look down', group:'Seated and supported', cue:'A low inspection pose with the gaze and reach directed at the ground.',frame:1.4,pose(p,t){
    p.hip=[-.045,.535,-.23];
    p.lean=[.61,.13,-.08];
    p.head=[.43,.21*cycle(t,.31),.07];
    p.feet=[[-.24,.138,.19],[.21,.138,.29]];
    p.hands[0]=hand(-1,.23,-.025,.53,[-.1,.01,1],.42);
    p.hands[1]=hand(1,.26,-.22,.60,[.06,-.61,.78],.19);
  }},
  lean:{label:'Leaning on a wall', group:'Seated and supported', cue:'The shoulder settles against the wall while one foot takes the weight.',frame:1.42,prop:'wall',pose(p,t){
    p.hip=[.094,1.043,0];
    p.lean=[0,-.055,-.19];
    p.head=[.048,.14*cycle(t,.26),.17];
    p.feet=[[-.21,.138,.19],[.22,.138,-.032]];
    p.hands[1]=hand(1,.39,.04,.11,[.02,-1,.12],.38);
    p.hands[0]=hand(-1,.32,.10,.26,[-.26,-.77,.54],.28);
  }}
};

// ---- story moves for Bite of History (ours): hammering, laughing, whispering, pouring, carrying, hanging, escorting
Object.assign(moves, {
  hammer:{label:'Hammering', group:'Story', cue:'', frame:.5, pose(p,t){
    const sw=Math.pow(Math.max(0,Math.sin(t*1.35*tau)),.6); // up slow, down fast
    p.hands[1]=hand(1,.30,.30+.42*sw,.48-.08*sw,[.15,.25+.75*sw,.9-.5*sw],.9);
    p.hands[0]=hand(-1,.18,.42,.52,[.25,.85,.4],.35);
    p.lean=[.10,.10,-.04];
    p.head=[.10,.22,0];
    p.brow=-.02;
  }},
  laugh:{label:'Laughing', group:'Story', cue:'', frame:.5, pose(p,t){
    const b=pulse(t,3.1);
    p.hip=[0,1.07+.02*b,0];
    p.lean=[-.14-.05*b,0,.03];
    p.head=[-.28-.06*b,.05,.05];
    p.hands=[-1,1].map(side=>hand(side,.24,.10,.33,[-side*.6,.2,.6],.5));
    p.mouth=.55+.2*b;
    p.eye=.25;
    p.brow=.04;
  }},
  smirk:{label:'Smirking', group:'Story', cue:'', frame:.5, pose(p,t){
    p.lean=[0,0,.05];
    p.head=[.04,.12,.12];
    p.hands=[-1,1].map(side=>hand(side,.20,.0,.30,[-side*.5,.4,.5],.6));
    p.eye=.6;
    p.mouth=.05;
  }},
  whisper:{label:'Whispering', group:'Story', cue:'', frame:.5, pose(p,t){
    p.lean=[.22,0,0];
    p.hip=[0,1.05,.04];
    p.head=[.12,.18,0];
    p.hands[1]=hand(1,.16,.58,.40,[-.55,.75,.35],.45);
    p.mouth=.12+.1*pulse(t,4);
  }},
  hush:{label:'Finger to lips', group:'Story', cue:'', frame:.5, pose(p,t){
    p.hands[1]=hand(1,.07,.66,.40,[-.05,1,.1],.95,'point');
    p.head=[.04,-.15,.08];
    p.eye=.55;
  }},
  peek:{label:'Peeking', group:'Story', cue:'', frame:.5, pose(p,t){
    p.lean=[.06,0,.24];
    p.hip=[-.08,1.05,0];
    p.head=[0,.25,.18];
    p.hands[0]=hand(-1,.38,.36,.2,[0,1,.2],.3);
  }},
  offer:{label:'Holding out', group:'Story', cue:'', frame:.5, pose(p,t){
    p.hands[1]=hand(1,.30,.30,.56,[.05,.35,1],.15,'relaxed',-1.4);
    p.lean=[.05,0,0];
    p.head=[.08,0,0];
  }},
  grab:{label:'Grabbing', group:'Story', cue:'', frame:.5, pose(p,t){
    p.hands[1]=hand(1,.22,.38+.04*cycle(t,1.2),.58,[0,.6,1],.85);
    p.lean=[.12,0,0];
    p.head=[.06,0,0];
    p.brow=-.03;
  }},
  pour:{label:'Pouring', group:'Story', cue:'', frame:.5, pose(p,t){
    p.hands[1]=hand(1,.20,.42,.52,[.4,.6,.7],.85);
    p.hands[0]=hand(-1,.10,.20,.52,[-.1,.9,.4],.7);
    p.lean=[.12,0,0];
    p.head=[.22,0,0];
    p.eye=.7;
  }},
  hang:{label:'Hanging a sign', group:'Story', cue:'', frame:.5, pose(p,t){
    p.hands=[-1,1].map(side=>hand(side,.34,1.0,.48,[side*.15,1,.35],.55));
    p.lean=[-.06,0,0];
    p.head=[-.25,0,0];
    p.hip=[0,1.09+.01*cycle(t,.6),0];
  }},
  lantern:{label:'Walking with a lantern', group:'Story', cue:'', frame:.5, pose(p,t){
    gait(p,t,false);
    p.hands[1]=hand(1,.34,.18,.38,[0,-1,.15],.95);
    p.head=[.02,.18*cycle(t,.4),0];
    p.brow=-.03;
  }},
  march:{label:'Marching someone off', group:'Story', cue:'', frame:.5, pose(p,t){
    gait(p,t,false);
    p.hands[1]=hand(1,.12,.52,.55,[0,.7,1],.9);
    p.lean=[.12,0,0];
    p.brow=-.04;
  }},
  dragged:{label:'Being dragged off', group:'Story', cue:'', frame:.5, pose(p,t){
    gait(p,t,false);
    p.lean=[-.16,0,.06*cycle(t,1.3)];
    p.hands=[-1,1].map((side,i)=>hand(side,.46,.30+.12*cycle(t,2.2+i*.3),.25,[side*.6,.8,.1],.1));
    p.head=[-.08,.3,.1];
    p.mouth=.45;
    p.brow=.07;
    p.expression='alarm';
  }},
  walkQuiet:{label:'Creeping', group:'Story', cue:'', frame:.5, pose(p,t){
    gait(p,t*.7,false);
    p.lean=[.10,0,0];
    p.hip[1]-=.03;
    p.head=[.05,.25*cycle(t,.5),0];
    p.brow=.05;
  }},
});

/** A blend k of the way from pose a to pose b (both from sample()), for easing one move into the next. */
export function blendPose(a,b,k){
  const L=(x,y)=>x+(y-x)*k;
  const A=(x,y)=>x.map((v,i)=>L(v,y[i]));
  const o={...b};
  for(const key of ['hip','lean','head','toe']) o[key]=A(a[key],b[key]);
  o.feet=a.feet.map((f,i)=>A(f,b.feet[i]));
  o.hands=a.hands.map((h,i)=>({...b.hands[i],position:A(h.position,b.hands[i].position),direction:A(h.direction,b.hands[i].direction),curl:L(h.curl,b.hands[i].curl)}));
  for(const key of ['chest','mouth','eye','brow']) o[key]=L(a[key],b[key]);
  o.expression=k<.5?a.expression:b.expression;
  o.prop=k<.5?a.prop:b.prop;
  return o;
}

export function sample(action,time,settled=false) {
  const move=moves[action];
  const t=settled?move.frame:Math.max(0,time);
  const pose=neutral(t);
  move.pose(pose,t);
  pose.prop=move.prop;
  if (!settled && t<.32 && action!=='idle') {
    const blend=rise(t,0,.32);
    const rest=neutral(t);
    for(const key of ['hip','lean','head','toe']){
      pose[key]=pose[key].map((value,i)=>rest[key][i]+(value-rest[key][i])*blend);
    }
    pose.feet=pose.feet.map((foot,side)=>foot.map((value,i)=>rest.feet[side][i]+(value-rest.feet[side][i])*blend));
    for(const [i,item] of pose.hands.entries()){
      item.position=item.position.map((value,j)=>rest.hands[i].position[j]+(value-rest.hands[i].position[j])*blend);
    }
    for(const key of ['chest','mouth','eye','brow']) pose[key]=rest[key]+(pose[key]-rest[key])*blend;
  }
  return pose;
}
