// © 2026 TDS Fabrication LLC. All rights reserved.
// TDS Field Prep: one source for the SHOP and APP editions. build.py strips the
// SHOP-only blocks (flat patterns, DXF, quote helper) out of the APP edition.
{
const EDITION='@@EDITION@@';
const $=id=>document.getElementById(id);
const LS='fieldPrep.v1';

// ---------- fractions ----------
function parse(s){
  s=String(s??'').trim().replace(/"/g,'');if(!s)return NaN;
  let m=s.match(/^(-?)(\d+)?[\s-]*(\d+)\/(\d+)$/);
  if(m)return (m[1]?-1:1)*((m[2]?+m[2]:0)+(+m[3])/(+m[4]));
  return parseFloat(s);
}
function fr(x){
  if(x==null||!isFinite(x))return '–';
  const neg=x<0;x=Math.abs(x);let n=Math.round(x*32),w=Math.floor(n/32),f=n%32,d=32;
  while(f&&f%2===0){f/=2;d/=2}
  return (neg&&n?'-':'')+(f?(w?w+' ':'')+f+'/'+d:String(w));
}
const ftin=x=>x>=24?`${fr(x)} (${Math.floor(x/12)}' ${fr(x-12*Math.floor(x/12))}")`:fr(x);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const D2R=Math.PI/180;

// ---------- vectors (model coords: x along the run, y to the left, z up) ----------
const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const vmul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vcross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vlen=a=>Math.hypot(a[0],a[1],a[2]);
const vnorm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l]};
const dist=(a,b)=>vlen(vsub(a,b));
const lerp=(a,b,s)=>vadd(a,vmul(vsub(b,a),s));
const vrot=(v,k,a)=>{const c=Math.cos(a),s=Math.sin(a);return vadd(vadd(vmul(v,c),vmul(vcross(k,v),s)),vmul(k,vdot(k,v)*(1-c)))};

// ---------- standards ----------
const GAUGES=['26 ga galv','24 ga galv','22 ga galv','20 ga galv','18 ga galv','16 ga galv','Aluminum .040','Aluminum .063','Stainless 22 ga','Other (see notes)'];
const LBS={'26 ga galv':.906,'24 ga galv':1.156,'22 ga galv':1.406,'20 ga galv':1.656,'18 ga galv':2.156,'16 ga galv':2.656,'Aluminum .040':.564,'Aluminum .063':.889,'Stainless 22 ga':1.26,'Other (see notes)':1.156};
// Low pressure (2 in. w.g.) defaults in the SMACNA style. The job or piece can override.
function rectGauge(m){return m<=12?'26 ga galv':m<=30?'24 ga galv':m<=54?'22 ga galv':m<=84?'20 ga galv':'18 ga galv'}
function roundGauge(d){return d<=12?'26 ga galv':d<=20?'24 ga galv':d<=30?'22 ga galv':d<=40?'20 ga galv':'18 ga galv'}
const STD_NOTE='Standard gauge: low pressure (2 in. w.g.), SMACNA style. Pick a gauge if the job spec says otherwise.';
const ENDS={rect:[['none','Plain'],['sd','S and drive'],['tdc','TDC flange']],round:[['none','Plain'],['crimp','Crimp and bead']]};
const TURNS=[['0','Left'],['180','Right'],['90','Up'],['270','Down']];

// structural stock: a=width, b=height, t=wall, lb=lb per ft
const STOCK={
  'ang1':{n:'Angle 1 × 1 × 1/8',k:'ang',a:1,b:1,t:.125,lb:.80},
  'ang125':{n:'Angle 1 1/4 × 1 1/4 × 1/8',k:'ang',a:1.25,b:1.25,t:.125,lb:1.01},
  'ang15':{n:'Angle 1 1/2 × 1 1/2 × 1/8',k:'ang',a:1.5,b:1.5,t:.125,lb:1.23},
  'ang15h':{n:'Angle 1 1/2 × 1 1/2 × 3/16',k:'ang',a:1.5,b:1.5,t:.1875,lb:1.80},
  'ang2':{n:'Angle 2 × 2 × 3/16',k:'ang',a:2,b:2,t:.1875,lb:2.44},
  'ang2h':{n:'Angle 2 × 2 × 1/4',k:'ang',a:2,b:2,t:.25,lb:3.19},
  'tub1':{n:'Square tube 1 × 1 × 14 ga',k:'tub',a:1,b:1,t:.083,lb:1.03},
  'tub15':{n:'Square tube 1 1/2 × 1 1/2 × 14 ga',k:'tub',a:1.5,b:1.5,t:.083,lb:1.59},
  'tub2':{n:'Square tube 2 × 2 × 11 ga',k:'tub',a:2,b:2,t:.12,lb:3.05},
  'tub2h':{n:'Square tube 2 × 2 × 3/16',k:'tub',a:2,b:2,t:.1875,lb:4.32},
  'ch3':{n:'Channel C3 × 4.1',k:'ch',a:1.41,b:3,t:.17,lb:4.1},
  'ch4':{n:'Channel C4 × 5.4',k:'ch',a:1.58,b:4,t:.18,lb:5.4},
  'strut':{n:'Strut 1 5/8 × 1 5/8 × 12 ga',k:'strut',a:1.625,b:1.625,t:.105,lb:1.9},
  'struts':{n:'Strut 1 5/8 × 13/16 × 12 ga',k:'strut',a:1.625,b:.8125,t:.105,lb:1.26},
  'fb1':{n:'Flat bar 1 × 1/8',k:'fb',a:1,b:.125,t:.125,lb:.43},
  'fb15':{n:'Flat bar 1 1/2 × 3/16',k:'fb',a:1.5,b:.1875,t:.1875,lb:.96},
  'fb2':{n:'Flat bar 2 × 1/4',k:'fb',a:2,b:.25,t:.25,lb:1.70},
  'strap':{n:'Hanger strap 1 in, 18 ga',k:'fb',a:1,b:.05,t:.05,lb:.17},
  'rod38':{n:'All-thread rod 3/8',k:'rod',a:.375,b:.375,t:0,lb:.29},
  'rod12':{n:'All-thread rod 1/2',k:'rod',a:.5,b:.5,t:0,lb:.53}};
const stockOpts=kinds=>Object.entries(STOCK).filter(([,s])=>kinds.includes(s.k)).map(([k,s])=>[k,s.n]);
const FRAME_STOCK=stockOpts(['ang','tub','ch','strut']);

// ---------- loops ----------
const rectLoop=(x,w,h,oy=0,oz=0)=>[[x,oy+w/2,oz+h/2],[x,oy-w/2,oz+h/2],[x,oy-w/2,oz-h/2],[x,oy+w/2,oz-h/2]];
const RN=48; // points around a round
const RSEAM=270; // round seams at the bottom, away from taps on top
const circLoop=(x,d,oy=0,oz=0,start=RSEAM)=>Array.from({length:RN},(_,i)=>{const a=(start+360*i/RN)*D2R;return [x,oy+d/2*Math.cos(a),oz+d/2*Math.sin(a)]});
const arc=(rho,A,z,n)=>Array.from({length:n+1},(_,i)=>{const a=A*D2R*i/n;return [rho*Math.sin(a),-rho*Math.cos(a),z]});
const SEAMS_RECT={1:[0],2:[0,2],4:[0,1,2,3]};
const port=(pos,dir,shape,up=[0,0,1])=>({pos,dir,up,shape});
// 2D outline helpers (flat sheets)
function roundRect(x0,y0,w,h,r){r=Math.max(0,Math.min(r,w/2,h/2));if(r<1e-3)return [[x0,y0],[x0+w,y0],[x0+w,y0+h],[x0,y0+h]];
  const pts=[],c=[[x0+w-r,y0+r,-90],[x0+w-r,y0+h-r,0],[x0+r,y0+h-r,90],[x0+r,y0+r,180]];
  c.forEach(([cx,cy,a0])=>{for(let i=0;i<=8;i++){const a=(a0+90*i/8)*D2R;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])}});return pts}
function slot(cx,cy,L,w){const r=w/2,s=Math.max(0,L/2-r),pts=[];
  for(let i=0;i<=12;i++){const a=(-90+180*i/12)*D2R;pts.push([cx+s+r*Math.cos(a),cy+r*Math.sin(a)])}
  for(let i=0;i<=12;i++){const a=(90+180*i/12)*D2R;pts.push([cx-s+r*Math.cos(a),cy+r*Math.sin(a)])}return pts}

// ---------- taps (holes with a collar) on straight duct, transitions and pipe ----------
const FACES_R=[['top','Top'],['left','Left side'],['bottom','Bottom'],['right','Right side']];
const FACE_IX={top:0,right:1,bottom:2,left:3};   // rect face between corner i and i+1
const FACE_ANG={top:90,left:0,bottom:270,right:180};
function newTap(){return {face:'top',shape:'round',d:6,w:10,h:6,at:12,off:0,col:2,thru:0}}
const OPP={top:'bottom',bottom:'top',left:'right',right:'left'};
// a through tap also cuts the opposite wall, lined up, with no collar
const tapList=p=>(p.taps||[]).flatMap((t,i)=>t.thru?[[t,i,0],[Object.assign({},t,{face:OPP[t.face],off:-t.off,col:0}),i,1]]:[[t,i,0]]);
const THRU=[['0','One wall'],['1','Through both walls']];
function rectTaps(p,b,t,L,out){
  tapList(p).forEach(([tp,ti,far])=>{
    const f=FACE_IX[tp.face]??0,s=Math.max(0,Math.min(1,tp.at/L)),f2=(f+1)%4;
    const P1=lerp(b[f],t[f],s),P2=lerp(b[f2],t[f2],s),ac=vnorm(vsub(P2,P1));
    const mid=lp=>lp.reduce((a,v)=>vadd(a,vmul(v,.25)),[0,0,0]),axis=lerp(mid(b),mid(t),s);
    let al=vnorm(vsub(lerp(t[f],t[f2],.5),lerp(b[f],b[f2],.5)));
    al=vnorm(vsub(al,vmul(ac,vdot(al,ac))));let n=vnorm(vcross(al,ac));
    const c=vadd(lerp(P1,P2,.5),vmul(ac,-tp.off));if(vdot(n,vsub(c,axis))<0)n=vmul(n,-1);
    const rd=tp.shape==='round';
    const pts=rd?Array.from({length:32},(_,i)=>{const a=2*Math.PI*i/32;return vadd(c,vadd(vmul(al,tp.d/2*Math.cos(a)),vmul(ac,tp.d/2*Math.sin(a))))})
      :[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>vadd(c,vadd(vmul(al,u*tp.w/2),vmul(ac,v*tp.h/2))));
    const top=pts.map(q=>vadd(q,vmul(n,Math.max(tp.col,.01))));
    out.parts.push({name:'tap collar',tap:ti,b:pts,t:top,closed:true,seams:[0],roll:rd,noFlat:tp.col<=0,creases:rd?null:new Set([0,1,2,3]),allow:{b:'flange',t:'end'}});
    out.holes.push({face:f,pts,ti});
    const half=rd?tp.d/2:tp.h/2,along=rd?tp.d/2:tp.w/2;
    if(far){out.tags.push([`Tap ${ti+1} (through)`,vadd(c,vmul(n,1.5))]);return}
    if(Math.abs(tp.off)+half>dist(P1,P2)/2-0.5)out.warn.push(`Tap ${ti+1} is too close to the corner or off the face.`);
    if(tp.at-along<1||tp.at+along>L-1)out.warn.push(`Tap ${ti+1} runs within 1 in of an end.`);
    out.tags.push([`Tap ${ti+1}: ${rd?fr(tp.d)+' rd':fr(tp.w)+' × '+fr(tp.h)}`,vadd(c,vmul(n,tp.col+1.5))]);
  });
}
function roundTaps(p,D,L,out){
  const R=D/2;
  tapList(p).forEach(([tp,ti,far])=>{
    if(!far&&tp.ang&&tp.ang<89.5){angTap(tp,ti,R,L,out);return}
    const phi=(FACE_ANG[tp.face]??90)*D2R,r=tp.d/2,pts=[],top=[],idx=[];
    const n=[0,Math.cos(phi),Math.sin(phi)],lat=[0,-Math.sin(phi),Math.cos(phi)];
    if(r>=R*0.95){if(far)return;out.warn.push(`Tap ${ti+1} is too big for this pipe. Use a tee or a reducer.`);return}
    for(let i=0;i<32;i++){const a=2*Math.PI*i/32,u=r*Math.cos(a),v=r*Math.sin(a)+tp.off,th=phi-Math.asin(Math.max(-1,Math.min(1,v/R)));
      pts.push([tp.at+u,R*Math.cos(th),R*Math.sin(th)]);top.push(vadd(vadd([tp.at+u,0,0],vmul(n,R+Math.max(tp.col,.01))),vmul(lat,v)));
      let deg=(th/D2R-RSEAM)%360;if(deg<0)deg+=360;idx.push([deg/360*RN,tp.at+u])}
    out.parts.push({name:'tap collar',tap:ti,b:pts,t:top,closed:true,seams:[0],roll:1,noFlat:tp.col<=0,allow:{b:'flange',t:'end'}});
    out.holes.push({round:1,idx,ti});
    if(far){out.tags.push([`Tap ${ti+1} (through)`,vadd([tp.at,0,0],vmul(n,R+1.5))]);return}
    if(tp.at-r<1||tp.at+r>L-1)out.warn.push(`Tap ${ti+1} runs within 1 in of an end.`);
    out.tags.push([`Tap ${ti+1}: ${fr(tp.d)} rd`,vadd([tp.at,0,0],vmul(n,R+tp.col+1.5))]);
  });
}

// a round branch that leaves the pipe at an angle (45° = wye). Its collar is a cylinder cut where it meets the main pipe.
function angTap(tp,ti,R,L,out){
  const th=Math.max(30,Math.min(89,tp.ang))*D2R,r=tp.d/2,phi=(FACE_ANG[tp.face]??90)*D2R;
  if(r>=R*0.99){out.warn.push(`Branch ${ti+1} is bigger than the main. Make the main the larger size.`);return}
  const n=[0,Math.cos(phi),Math.sin(phi)],lat=[0,-Math.sin(phi),Math.cos(phi)],u=vadd(vmul([1,0,0],Math.cos(th)),vmul(n,Math.sin(th))),e2=vadd(vmul([1,0,0],-Math.sin(th)),vmul(n,Math.cos(th)));
  const C=[tp.at,0,0],sTop=(R+Math.max(tp.col,0.5))/Math.sin(th)+r/Math.tan(th),pts=[],top=[],idx=[];
  for(let i=0;i<RN;i++){const a=2*Math.PI*i/RN,y=r*Math.cos(a)+tp.off,v=r*Math.sin(a);
    const hgt=Math.sqrt(Math.max(0,R*R-y*y)),s0=(hgt-v*Math.cos(th))/Math.sin(th);
    const base=vadd(vadd(C,vmul(lat,y)),vmul(e2,v));const P=vadd(base,vmul(u,s0));pts.push(P);top.push(vadd(base,vmul(u,sTop)));
    let deg=(Math.atan2(P[2],P[1])/D2R-RSEAM)%360;if(deg<0)deg+=360;idx.push([deg/360*RN,P[0]])}
  out.parts.push({name:'tap collar',tap:ti,b:pts,t:top,closed:true,seams:[0],roll:1,allow:{b:'flange',t:'end'}});
  out.holes.push({round:1,idx,ti});
  const xs=pts.map(q=>q[0]);if(Math.min(...xs)<1||Math.max(...xs)>L-1)out.warn.push(`Branch ${ti+1} runs within 1 in of an end. Make the wye longer or move the branch.`);
  out.tags.push([`Branch ${ti+1}: ${fr(tp.d)} rd at ${Math.round(tp.ang)}°`,vadd(C,vmul(u,sTop+1.5))]);
}
const isPipe=t=>t==='pipe'||t==='wye';

// ---------- piece types ----------
// geom(q) -> {parts:[strip], plates:[], members:[], holes:[], tags:[[text,pt]], warn:[], ports:{in,out}}
// strip: {name,b:[pts],t:[pts],closed,seams,creases:Set,allow:{b,t,s0,s1},roll,soft,noFlat,ghost}
// field: [key,label,default,{sel,neg,int,deg,hint,auto(q),adv}]
const T={};
const G=o=>Object.assign({parts:[],plates:[],members:[],holes:[],tags:[],warn:[]},o);
const selName=(type,k,v)=>(T[type].fields.find(f=>f[0]===k)[3].sel.find(s=>s[0]===v)||[,''])[1];
T.rect={name:'Straight duct',grp:'Duct',ends:'rect',taps:1,split:[[1,'1 piece (full wrap)'],[2,'2 pieces (L halves)'],[4,'4 pieces']],dsplit:2,
  fields:[['W','Width',12],['H','Height',8],['L','Length',48,{hint:'Joints at 48 or 60 in. Longer runs: add more pieces.'}]],
  geom(p){const b=rectLoop(0,p.W,p.H),t=rectLoop(p.L,p.W,p.H),o=G({ports:{in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([p.L,0,0],[1,0,0],{w:p.W,h:p.H})}});
    o.parts.push({name:'duct',b,t,closed:true,seams:SEAMS_RECT[p.split],creases:new Set([0,1,2,3]),allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.W)} × ${fr(p.H)}`,[0,0,p.H/2+2]],[`${fr(p.L)} long`,[p.L/2,-p.W/2-3,-p.H/2]]);
    if(p.L>60)o.warn.push('Over 60 in. Sheets and the plasma table top out at 60; split it into two pieces.');
    rectTaps(p,b,t,p.L,o);return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.H)}`],['Length',fr(p.L)]],
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h}}};
// a plenum: the box on the unit. Bottom = the unit's opening, closed top built in, trunk takes off a side
const faceStrip=(loop,name)=>{const c=loop.reduce((a,v)=>vadd(a,vmul(v,1/loop.length)),[0,0,0]);return {name,b:loop,t:loop.map(v=>lerp(c,v,0.002)),closed:true,seams:[],noFlat:1}};
const PAN_F=1; // slip-on cap / closed top flange, in.
const TDC_F=1.375; // TDC flange stands out this far
// flat blank for a pan (a flat panel with its edges turned 90°), inside size w × h, flange f, notched corners
function panBlank(name,w,h,f,qty=1){const W=w+2*f,H=h+2*f;
  return {name,qty,outline:[[f,0],[W-f,0],[W-f,f],[W,f],[W,H-f],[W-f,H-f],[W-f,H],[f,H],[f,H-f],[0,H-f],[0,f],[f,f]],circles:[],
    bends:[[[f,f],[W-f,f]],[[W-f,f],[W-f,H-f]],[[W-f,H-f],[f,H-f]],[[f,H-f],[f,f]]],btxt:`Notch the corners, then 90° on all four sides at ${fr(f)} from the edge`}}
const PLEN_FACES=[['top','Front'],['left','Left side'],['bottom','Back'],['right','Right side']];
T.plenum={name:'Plenum',grp:'Duct',ends:'rect',taps:1,faces:PLEN_FACES,split:T.rect.split,dsplit:2,upright:1,
  fields:[['kind','Type','supply',{sel:[['supply','Supply (on the unit outlet)'],['return','Return (on the unit inlet)']]}],
    ['W','Unit opening width',20],['H','Unit opening depth',20],
    ['L','Height',null,{auto:()=>24,hint:'Blank = 24 in. Go taller if there is a coil to clear or the trunk is big.'}],
    ['top','Top','closed',{sel:[['closed','Closed top (built in)'],['open','Open top (duct goes straight up)']]}]],
  init(p){p.taps=[{face:'top',shape:'rect',d:6,w:8,h:16,at:24-4-2,off:0,col:1,thru:0}]},
  noOut:q=>q.top!=='open',
  geom(p){const b=rectLoop(0,p.W,p.H),t=rectLoop(p.L,p.W,p.H),closed=p.top!=='open',e=0.125;
    const o=G({ports:{in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([p.L,0,0],[1,0,0],{w:p.W,h:p.H})}});
    o.parts.push({name:'plenum',b,t,closed:true,seams:SEAMS_RECT[p.split],creases:new Set([0,1,2,3]),allow:{b:'end',t:closed?null:'end'}});
    if(closed){o.parts.push({name:'top flange',noFlat:1,b:rectLoop(p.L-PAN_F,p.W+e,p.H+e),t:rectLoop(p.L+0.01,p.W+e,p.H+e),closed:true,seams:[],creases:new Set([0,1,2,3])},faceStrip(rectLoop(p.L+0.01,p.W+e,p.H+e),'closed top'));
      o.flatPlates=[panBlank('closed top',p.W+e,p.H+e,PAN_F)]}
    const k=p.kind==='return'?'Return':'Supply';
    o.tags.push([`${k} plenum ${fr(p.W)} × ${fr(p.H)}`,[0,0,p.H/2+2]],[`${fr(p.L)} tall`,[p.L/2,-p.W/2-3,-p.H/2]]);if(closed)o.tags.push(['Closed top',[p.L+1.5,0,0]]);
    if(!(p.taps||[]).length&&closed)o.warn.push('The top is closed and there is no takeoff, so the air has nowhere to go. Add a hole for the trunk, or open the top.');
    if(p.L>60)o.warn.push('Over 60 in tall. Split it into two pieces.');
    rectTaps(p,b,t,p.L,o);
    if(closed)(p.taps||[]).forEach((tp,i)=>{const along=tp.shape==='round'?tp.d/2:tp.w/2;if(tp.at+along>p.L-PAN_F-0.25&&tp.at+along<=p.L-1+1e-9)o.warn.push(`Tap ${i+1} runs under the closed top's ${fr(PAN_F)} in. flange. Keep it ${fr(PAN_F+0.25)} below the top.`)});
    return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Size',`${p.kind==='return'?'Return':'Supply'}, ${fr(p.W)} × ${fr(p.H)} unit opening`],['Height',fr(p.L)],['Top',p.top==='open'?'Open (duct goes up)':`Closed, ${fr(PAN_F)} in. flange cap screwed on`]]};
T.trans={name:'Transition',grp:'Duct',ends:'rect',taps:1,split:T.rect.split,dsplit:4,
  fields:[['W1','Inlet width',20],['H1','Inlet height',12],['W2','Outlet width',12],['H2','Outlet height',8],
    ['flat','Line up','center',{sel:[['center','Centered'],['top','Flat on top'],['bottom','Flat on bottom'],['left','Flat on left'],['right','Flat on right'],['custom','Custom offsets']]}],
    ['L','Length',null,{auto:q=>stdTransLen(q),hint:'Blank = shortest length that keeps every side at 30° or less'}],
    ['oy','Offset left (+) or right (−)',0,{neg:1,adv:1}],['oz','Offset up (+) or down (−)',0,{neg:1,adv:1}]],
  geom(p){const [oy,oz]=transOff(p),b=rectLoop(0,p.W1,p.H1),t=rectLoop(p.L,p.W2,p.H2,oy,oz);
    const o=G({ports:{in:port([0,0,0],[1,0,0],{w:p.W1,h:p.H1}),out:port([p.L,oy,oz],[1,0,0],{w:p.W2,h:p.H2})}});
    const ang=transAng(p.W1,p.H1,p.W2,p.H2,oy,oz,p.L);if(ang>30.5)o.warn.push(`Steepest side is ${ang.toFixed(0)}° off the run. Standard is 30° or less; make it longer if you can.`);
    o.parts.push({name:'transition',b,t,closed:true,seams:SEAMS_RECT[p.split],creases:new Set([0,1,2,3]),allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.W1)} × ${fr(p.H1)}`,[0,0,p.H1/2+2]],[`${fr(p.W2)} × ${fr(p.H2)}`,[p.L,oy,oz+p.H2/2+2]],[`${fr(p.L)} long`,[p.L/2,-Math.max(p.W1,p.W2)/2-4,-p.H1/2]]);
    rectTaps(p,b,t,p.L,o);return o},
  gauge:p=>rectGauge(Math.max(p.W1,p.H1,p.W2,p.H2)),
  dims:p=>{const [oy,oz]=transOff(p);return [['Inlet',`${fr(p.W1)} × ${fr(p.H1)}`],['Outlet',`${fr(p.W2)} × ${fr(p.H2)}`],['Length',fr(p.L)],['Line up',p.flat==='custom'?`offset ${fr(oy)} left, ${fr(oz)} up`:selName('trans','flat',p.flat)]]},
  inherit:(p,s)=>{if(s.w){p.W1=s.w;p.H1=s.h;p.W2=Math.max(4,s.w-4);p.H2=Math.max(4,s.h-2)}}};
function transOff(p){const dy=(p.W1-p.W2)/2,dz=(p.H1-p.H2)/2;return ({center:[0,0],top:[0,dz],bottom:[0,-dz],left:[dy,0],right:[-dy,0]})[p.flat]||[p.oy||0,p.oz||0]}
function transSl(W1,H1,W2,H2,oy,oz){return Math.max(Math.abs(oy+(W2-W1)/2),Math.abs(oy-(W2-W1)/2),Math.abs(oz+(H2-H1)/2),Math.abs(oz-(H2-H1)/2))}
function transAng(W1,H1,W2,H2,oy,oz,L){return Math.atan2(transSl(W1,H1,W2,H2,oy,oz),L)/D2R}
function stdTransLen(q){const [oy,oz]=transOff(q);return Math.max(6,Math.ceil(transSl(q.W1,q.H1,q.W2,q.H2,oy,oz)/Math.tan(30*D2R)))}
T.elbow={name:'Radius elbow',grp:'Duct',ends:'rect',turn:1,
  fields:[['W','Width (in the turn)',12],['H','Height',8],['A','Angle',90,{deg:1}],['R','Throat radius',null,{auto:q=>q.W,hint:'Blank = standard: throat equals the width (centerline 1.5 × width)'}]],
  geom(p){const n=Math.max(6,Math.round(Math.min(180,Math.max(0,p.A))/4)),zi=-p.H/2,zo=p.H/2,Ro=p.R+p.W,mid=(p.R+Ro)/2,a=p.A*D2R;
    const o=G({ports:{in:port([0,-mid,0],[1,0,0],{w:p.W,h:p.H}),out:port([mid*Math.sin(a),-mid*Math.cos(a),0],[Math.cos(a),Math.sin(a),0],{w:p.W,h:p.H})}});
    o.parts.push({name:'cheek',b:arc(p.R,p.A,zo,n),t:arc(Ro,p.A,zo,n),closed:false,allow:{b:'flange',t:'flange',s0:'end',s1:'end'}},
      {name:'cheek',b:arc(Ro,p.A,zi,n),t:arc(p.R,p.A,zi,n),closed:false,allow:{b:'flange',t:'flange',s0:'end',s1:'end'}},
      {name:'heel',roll:1,b:arc(Ro,p.A,zi,n),t:arc(Ro,p.A,zo,n),closed:false,allow:{b:'pocket',t:'pocket',s0:'end',s1:'end'}});
    if(p.R>0.05)o.parts.push({name:'throat',roll:1,b:arc(p.R,p.A,zo,n),t:arc(p.R,p.A,zi,n),closed:false,allow:{b:'pocket',t:'pocket',s0:'end',s1:'end'}});
    else o.warn.push('Throat radius 0 makes a square throat. Turning vanes needed.');
    if(p.R>0.05&&p.R<p.W*0.5)o.warn.push('Throat radius under half the width. Standard is equal to the width; add splitter vanes if it must be this tight.');
    if(p.A<=0||p.A>180)o.warn.push('Angle should be between 1 and 180°.');
    o.tags.push([`${fr(p.W)} × ${fr(p.H)}`,[0,-mid,zo+2]],[`${fr(p.R)} throat`,[p.R*Math.sin(a/2),-p.R*Math.cos(a/2),zo+1]],[`${fr(p.A)}°`,[Ro*Math.sin(a/2)*1.08,-Ro*Math.cos(a/2)*1.08,0]]);return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Size',`${fr(p.W)} wide (in the turn) × ${fr(p.H)} high`],['Angle',fr(p.A)+'°'],['Throat radius',fr(p.R)],['Heel radius',fr(p.R+p.W)]],
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h}}};
T.s2r={name:'Square to round',grp:'Duct',ends:'rect',split:[[1,'1 piece'],[2,'2 pieces'],[4,'4 pieces']],dsplit:2,
  fields:[['W','Rectangle width',16],['H','Rectangle height',16],['D','Round diameter',14],['L','Length',null,{auto:q=>Math.max(6,Math.ceil(Math.max(Math.abs(q.W-q.D),Math.abs(q.H-q.D))/2/Math.tan(30*D2R))),hint:'Blank = shortest length that keeps sides at 30° or less'}],
    ['oy','Round offset left (+) or right (−)',0,{neg:1,adv:1}],['oz','Round offset up (+) or down (−)',0,{neg:1,adv:1}]],
  geom(p){const N=8,w2=p.W/2,h2=p.H/2,r=p.D/2,b=[],t=[],cr=new Set(),seams=[];
    const Mp=[[0,w2,0],[0,0,h2],[0,-w2,0],[0,0,-h2]],K=[[0,w2,h2],[0,-w2,h2],[0,-w2,-h2],[0,w2,-h2]];
    const C=a=>[p.L,p.oy+r*Math.cos(a*D2R),p.oz+r*Math.sin(a*D2R)];
    for(let q=0;q<4;q++){const a0=q*90;seams.push(b.length);b.push(Mp[q]);t.push(C(a0));
      for(let j=0;j<=N;j++){cr.add(b.length);b.push(K[q]);t.push(C(a0+90*j/N))}}
    const o=G({ports:{in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([p.L,p.oy,p.oz],[1,0,0],{d:p.D})}});
    if(p.D>Math.max(p.W,p.H)+0.01)o.warn.push('Round is bigger than the rectangle. That works, but check it is what you meant.');
    o.parts.push({name:'square to round',b,t,closed:true,seams:{1:[seams[0]],2:[seams[0],seams[2]],4:seams}[p.split],creases:cr,soft:true,allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.W)} × ${fr(p.H)}`,[0,0,h2+2]],[`${fr(p.D)} round`,[p.L,p.oy,p.oz+r+2]],[`${fr(p.L)} long`,[p.L/2,-w2-4,-h2]]);return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Rectangle',`${fr(p.W)} × ${fr(p.H)}`],['Round',`${fr(p.D)} dia`],['Length',fr(p.L)]].concat(p.oy||p.oz?[['Round offset',`${fr(p.oy)} left, ${fr(p.oz)} up`]]:[]),
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h;p.D=Math.min(s.w,s.h)}}};
T.pipe={name:'Round pipe',grp:'Duct',ends:'round',taps:1,split:[[1,'1 piece'],[2,'2 pieces']],dsplit:1,
  fields:[['D','Diameter',8],['L','Length',60,{hint:'Joints at 60 in max.'}]],
  geom(p){const o=G({ports:{in:port([0,0,0],[1,0,0],{d:p.D}),out:port([p.L,0,0],[1,0,0],{d:p.D})}});
    o.parts.push({name:'pipe',roll:1,b:circLoop(0,p.D),t:circLoop(p.L,p.D),closed:true,seams:{1:[0],2:[0,RN/2]}[p.split],allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.D)} dia`,[0,0,p.D/2+2]],[`${fr(p.L)} long`,[p.L/2,-p.D/2-3,-p.D/2]]);
    if(p.L>60)o.warn.push('Over 60 in. Split it into two pieces.');
    roundTaps(p,p.D,p.L,o);return o},
  gauge:p=>roundGauge(p.D),
  dims:p=>[['Diameter',fr(p.D)],['Length',fr(p.L)]],
  inherit:(p,s)=>{if(s.d)p.D=s.d}};
T.relbow={name:'Round elbow',grp:'Duct',ends:'round',turn:1,
  fields:[['D','Diameter',8],['A','Angle',90,{deg:1}],['Rc','Centerline radius',null,{auto:q=>1.5*q.D,hint:'Blank = standard 1.5 × diameter'}],['n','Gores',null,{int:1,auto:q=>q.A<=22.5?2:q.A<=45?3:q.A<=67.5?4:5,hint:'Blank = standard for the angle (5 for a 90)'}]],
  geom(p){const nMin=Math.max(2,Math.ceil(p.A/30)+1),n=Math.max(nMin,Math.min(12,Math.round(p.n))),dl=p.A*D2R/(2*(n-1)),r=p.D/2,O=[0,p.Rc,0],Z=[0,0,1];
    const Tg=a=>[Math.cos(a),Math.sin(a),0],Nr=a=>[-Math.sin(a),Math.cos(a),0];
    const cutA=[0];for(let k=0;k<n-1;k++)cutA.push((2*k+1)*dl);cutA.push(p.A*D2R);
    const o=G({});if(Math.round(p.n)<nMin)o.warn.push(`${Math.round(p.n)} gores is too few for ${fr(p.A)}°. Using ${n}.`);let S=[0,0,0];
    for(let k=0;k<n;k++){const Dk=Tg(2*k*dl),Nk=Nr(2*k*dl),b=[],t=[];
      const hit=(base,a)=>{const tn=Tg(a);return vdot(vsub(O,base),tn)/vdot(Dk,tn)};
      for(let i=0;i<RN;i++){const ps=(RSEAM+360*i/RN)*D2R,u=vadd(vmul(Nk,r*Math.cos(ps)),vmul(Z,r*Math.sin(ps))),base=vadd(S,u);
        b.push(vadd(base,vmul(Dk,hit(base,cutA[k]))));t.push(vadd(base,vmul(Dk,hit(base,cutA[k+1]))))}
      o.parts.push({name:k===0||k===n-1?'end gore':'gore',roll:1,b,t,closed:true,seams:[0],allow:{b:k===0?'end':'gore',t:k===n-1?'end':'gore'}});
      S=vadd(S,vmul(Dk,hit(S,cutA[k+1])));}
    o.ports={in:port([0,0,0],[1,0,0],{d:p.D}),out:port(S,Tg(p.A*D2R),{d:p.D})};
    if(p.Rc<p.D/2+0.5)o.warn.push('Centerline radius is too tight for this diameter.');if(p.n>12)o.warn.push('12 gores is the most the app draws. Standard is 5 for a 90.');
    const a=p.A*D2R/2;o.tags.push([`${fr(p.D)} dia`,[0,0,r+2]],[`${fr(p.A)}° · ${n} gores`,[p.Rc*Math.sin(a),p.Rc-p.Rc*Math.cos(a),r+2]]);return o},
  gauge:p=>roundGauge(p.D),
  dims:p=>[['Diameter',fr(p.D)],['Angle',fr(p.A)+'°'],['Centerline radius',fr(p.Rc)],['Gores',String(Math.round(p.n))]],
  inherit:(p,s)=>{if(s.d)p.D=s.d}};
T.reducer={name:'Reducer',grp:'Fittings and unions',ends:'round',split:T.pipe.split,dsplit:1,
  fields:[['D1','Inlet diameter',10],['D2','Outlet diameter',8],['ecc','Style','con',{sel:[['con','Concentric'],['ecc','Eccentric (flat on bottom)'],['ecct','Eccentric (flat on top)']]}],['L','Length',null,{auto:q=>Math.max(4,Math.ceil(Math.abs(q.D1-q.D2)/(q.ecc==='con'?2:1)/Math.tan(30*D2R))),hint:'Blank = standard 30° max'}]],
  geom(p){const oz=p.ecc==='ecc'?(p.D2-p.D1)/2:p.ecc==='ecct'?(p.D1-p.D2)/2:0;
    const o=G({ports:{in:port([0,0,0],[1,0,0],{d:p.D1}),out:port([p.L,0,oz],[1,0,0],{d:p.D2})}});
    o.parts.push({name:'reducer',roll:1,b:circLoop(0,p.D1),t:circLoop(p.L,p.D2,0,oz),closed:true,seams:{1:[0],2:[0,RN/2]}[p.split],allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.D1)} dia`,[0,0,p.D1/2+2]],[`${fr(p.D2)} dia`,[p.L,0,oz+p.D2/2+2]],[`${fr(p.L)} long`,[p.L/2,-p.D1/2-3,-p.D1/2]]);return o},
  gauge:p=>roundGauge(Math.max(p.D1,p.D2)),
  dims:p=>[['Inlet',fr(p.D1)+' dia'],['Outlet',fr(p.D2)+' dia'],['Length',fr(p.L)],['Style',selName('reducer','ecc',p.ecc)]],
  inherit:(p,s)=>{if(s.d){p.D1=s.d;p.D2=Math.max(3,s.d-2)}}};
T.union={name:'Coupling / joint',grp:'Fittings and unions',
  fields:[['style','Type','slip',{sel:[['slip','Slip coupling (round)'],['band','Draw band (round)'],['flexr','Flex connector (round)'],['tdc','TDC flange joint (rect)'],['flex','Flex connector (rect)'],['sd','S and drive joint (rect)']]}],
    ['D','Diameter',8],['W','Width',12],['H','Height',8],['L','Length',null,{auto:q=>({slip:4,band:3,flexr:6,tdc:0.75,flex:6,sd:0.5})[q.style]||4}]],
  isRound:p=>['slip','band','flexr'].includes(p.style),
  hide:p=>T.union.isRound(p)?['W','H']:['D'],
  geom(p){const rd=T.union.isRound(p),o=G({}),e=0.25,L=Math.max(0.25,p.L),nm=selName('union','style',p.style);
    if(rd){o.parts.push({name:p.style==='flexr'?'flex':'coupling',roll:1,noFlat:p.style==='flexr',b:circLoop(0,p.D+e),t:circLoop(L,p.D+e),closed:true,seams:[0],allow:{}});
      o.ports={in:port([0,0,0],[1,0,0],{d:p.D}),out:port([L,0,0],[1,0,0],{d:p.D})};o.tags.push([nm,[L/2,0,p.D/2+2]])}
    else{const g=p.style==='tdc'?1.5:e,b=rectLoop(0,p.W+g,p.H+g),t=rectLoop(L,p.W+g,p.H+g);
      o.parts.push({name:'joint',noFlat:1,b,t,closed:true,seams:[0],creases:new Set([0,1,2,3])});
      o.ports={in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([L,0,0],[1,0,0],{w:p.W,h:p.H})};o.tags.push([nm,[L/2,0,p.H/2+3]])}
    return o},
  gauge:p=>T.union.isRound(p)?roundGauge(p.D):rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Type',selName('union','style',p.style)],T.union.isRound(p)?['Size',fr(p.D)+' dia']:['Size',`${fr(p.W)} × ${fr(p.H)}`],['Length',fr(p.L)]],
  inherit:(p,s)=>{if(s.d){p.D=s.d;p.style='slip'}else if(s.w){p.W=s.w;p.H=s.h;p.style='tdc'}}};
// an end cap that closes the end of a duct or pipe: pick it, or tap Cap this end on the duct
T.cap={name:'End cap',grp:'Fittings and unions',noOut:()=>true,
  fields:[['shape','Fits','rect',{sel:[['rect','Rectangular duct'],['round','Round pipe']]}],
    ['style','Type','pan',{sel:[['pan','Slip-on cap, 1 in. flange (screw on)'],['tdc','TDC blank-off (bolts to the flange)']]}],
    ['W','Duct width',12],['H','Duct height',8],['D','Pipe diameter',8]],
  hide:p=>p.shape==='round'?['W','H','style']:['D'],
  geom(p){const o=G({}),e=0.125,rd=p.shape==='round';
    if(rd){const d=p.D+e;
      o.parts.push({name:'cap band',roll:1,b:circLoop(-PAN_F,d),t:circLoop(0.01,d),closed:true,seams:[0],allow:{}},faceStrip(circLoop(0.01,d),'cap'));
      o.flatPlates=[{name:'cap disc',qty:1,outline:Array.from({length:96},(_,i)=>{const a=2*Math.PI*i/96,r=d/2+0.25;return [r*Math.cos(a),r*Math.sin(a)]}),circles:[],bends:[],btxt:'Turn a 1/4 in. edge over the band'}];
      o.ports={in:port([0,0,0],[1,0,0],{d:p.D}),out:port([0.05,0,0],[1,0,0],{d:p.D})};
      o.tags.push([`End cap ${fr(p.D)} dia`,[0,0,p.D/2+2]])}
    else if(p.style==='tdc'){const w=p.W+2*TDC_F,h=p.H+2*TDC_F,hr=7/32,ins=11/16;
      o.parts.push(faceStrip(rectLoop(0.01,w,h),'blank-off'));
      o.flatPlates=[{name:'TDC blank-off',qty:1,outline:[[0,0],[w,0],[w,h],[0,h]],circles:[[ins,ins,hr],[w-ins,ins,hr],[w-ins,h-ins,hr],[ins,h-ins,hr]],bends:[],btxt:'No bends. Bolt holes at the TDC corners'}];
      o.ports={in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([0.05,0,0],[1,0,0],{w:p.W,h:p.H})};
      o.tags.push([`TDC blank-off ${fr(p.W)} × ${fr(p.H)}`,[0,0,h/2+2]])}
    else{const w=p.W+e,h=p.H+e;
      o.parts.push({name:'cap flange',noFlat:1,b:rectLoop(-PAN_F,w,h),t:rectLoop(0.01,w,h),closed:true,seams:[],creases:new Set([0,1,2,3])},faceStrip(rectLoop(0.01,w,h),'cap'));
      o.flatPlates=[panBlank('end cap',w,h,PAN_F)];
      o.ports={in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([0.05,0,0],[1,0,0],{w:p.W,h:p.H})};
      o.tags.push([`End cap ${fr(p.W)} × ${fr(p.H)}`,[0,0,p.H/2+2]])}
    return o},
  gauge:p=>p.shape==='round'?roundGauge(p.D):rectGauge(Math.max(p.W,p.H)),
  dims:p=>p.shape==='round'?[['Size',`${fr(p.D)} dia end cap`],['Type',`Slip-on, ${fr(PAN_F)} in. band`]]
    :[['Size',`${fr(p.W)} × ${fr(p.H)} ${p.style==='tdc'?'blank-off':'end cap'}`],['Type',selName('cap','style',p.style)]],
  inherit:(p,s)=>{if(s.d){p.shape='round';p.D=s.d}else if(s.w){p.shape='rect';p.W=s.w;p.H=s.h}}};
// ---------- more fittings: offset, register boot, wye, damper ----------
const OFF_DIR=[['up','Up'],['down','Down'],['left','Left'],['right','Right']];
const offVec=q=>({up:[0,q.F],down:[0,-q.F],left:[q.F,0],right:[-q.F,0]})[q.dir]||[0,q.F];
T.offset={name:'Offset',grp:'Duct',ends:'rect',taps:1,split:T.rect.split,dsplit:4,
  fields:[['W','Width',12],['H','Height',8],['dir','Moves','up',{sel:OFF_DIR}],['F','Offset (how far it moves)',6],
    ['L','Length',null,{auto:q=>Math.max(6,Math.ceil(q.F/Math.tan(30*D2R))),hint:'Blank = shortest length at 30° (standard). Tight spot: 45° is the steepest to use.'}]],
  geom(p){const [oy,oz]=offVec(p),b=rectLoop(0,p.W,p.H),t=rectLoop(p.L,p.W,p.H,oy,oz);
    const o=G({ports:{in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([p.L,oy,oz],[1,0,0],{w:p.W,h:p.H})}});
    const ang=Math.atan2(p.F,p.L)/D2R;if(ang>45.5)o.warn.push(`The offset runs at ${ang.toFixed(0)}°. Keep it at 45° or less; make it longer.`);
    o.parts.push({name:'offset',b,t,closed:true,seams:SEAMS_RECT[p.split],creases:new Set([0,1,2,3]),allow:{b:'end',t:'end'}});
    o.tags.push([`${fr(p.W)} × ${fr(p.H)}`,[0,0,p.H/2+2]],[`${fr(p.F)} ${p.dir}`,[p.L,oy,oz+p.H/2+2]],[`${fr(p.L)} long`,[p.L/2,-p.W/2-4,-p.H/2]]);
    rectTaps(p,b,t,p.L,o);return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.H)}`],['Offset',`${fr(p.F)} ${p.dir}`],['Length',fr(p.L)]],
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h}}};
// register boot: round collar in, rectangular register opening out (the floor or ceiling vent)
T.boot={name:'Register boot',grp:'Duct',ends:'round',
  fields:[['style','Type','side',{sel:[['side','90° boot (collar on the side)'],['straight','Straight boot (collar on the bottom)']]}],
    ['W','Register length',10],['H','Register width',4],['D','Collar diameter',6],
    ['Dp','Depth',null,{auto:q=>q.style==='side'?q.D+2:Math.max(5,Math.ceil(Math.max(Math.abs(q.W-q.D),Math.abs(q.H-q.D))/2/Math.tan(30*D2R))),hint:'Blank = standard: collar + 2 in. for a 90° boot; for a straight boot, deep enough to taper at 30°'}]],
  geom(p){const o=G({}),cl=2,b=rectLoop(0,p.W,p.H),t=rectLoop(p.Dp,p.W,p.H),f=0.5;
    o.parts.push({name:'boot body',b,t,closed:true,seams:[0],creases:new Set([0,1,2,3]),allow:{b:'flange',t:'flange'}},faceStrip(rectLoop(0,p.W,p.H),'boot bottom'));
    const pan=panBlank('boot bottom',p.W,p.H,f);
    if(p.style==='straight'){
      // straight boot: the body tapers from the register down to the round collar (a short square to round)
      const g=T.s2r.geom({W:p.W,H:p.H,D:p.D,L:p.Dp,oy:0,oz:0,split:2});const body=g.parts[0];body.name='boot body';body.allow={b:'flange',t:'end'};
      o.parts=[body,{name:'collar',roll:1,b:circLoop(p.Dp-0.01,p.D),t:circLoop(p.Dp+cl,p.D),closed:true,seams:[0],allow:{b:'flange',t:'end'}}];
      o.ports={in:port([p.Dp+cl,0,0],[-1,0,0],{d:p.D}),out:port([0,0,0],[-1,0,0],{w:p.W,h:p.H})};
      o.tags.push([`${fr(p.W)} × ${fr(p.H)} register`,[-1.5,0,p.H/2+1.5]],[`${fr(p.D)} collar`,[p.Dp+cl+1.5,0,p.D/2+1]]);return o}
    else{
      if(p.D>p.Dp-0.5)o.warn.push('The collar does not fit the depth. Make the boot deeper.');if(p.D>p.W-1)o.warn.push('The collar is wider than the register length.');
      const q={taps:[{face:'top',shape:'round',d:p.D,w:0,h:0,at:p.Dp/2,off:0,col:cl,thru:0}]};rectTaps(q,b,t,p.Dp,o);
      o.warn=o.warn.filter(w=>!/^Tap 1/.test(w));o.tags=o.tags.filter(g=>!/^Tap 1/.test(g[0]));o.parts.forEach(s=>{if(s.name==='tap collar'){s.name='collar';delete s.tap}});
      o.ports={in:port([p.Dp/2,0,p.H/2+cl],[0,0,-1],{d:p.D},[1,0,0]),out:port([p.Dp,0,0],[1,0,0],{w:p.W,h:p.H})}}
    o.flatPlates=[pan];
    o.tags.push([`${fr(p.W)} × ${fr(p.H)} register`,[p.Dp+1.5,0,p.H/2+1.5]],[`${fr(p.D)} collar`,[p.Dp/2,0,p.H/2+cl+1.5]]);return o},
  gauge:p=>'26 ga galv',
  dims:p=>[['Type',selName('boot','style',p.style)],['Register',`${fr(p.W)} × ${fr(p.H)}`],['Collar',fr(p.D)+' dia'],['Depth',fr(p.Dp)]],
  inherit:(p,s)=>{if(s.d)p.D=s.d}};
// wye / tee: round main with a branch. The branch is Tap 1 (angle 45° = wye, 90° = tee); add more taps for a double wye or cross.
T.wye=Object.assign({},T.pipe,{name:'Wye / tee (round)',grp:'Fittings and unions',
  fields:[['D','Main diameter',8],['L','Length',null,{auto:q=>{const t=(q.taps||[])[0]||{d:6,at:3,ang:45},th=(t.ang&&t.ang<90?t.ang:90)*D2R;return Math.max(8,Math.ceil(t.at+t.d/2/Math.sin(th)+q.D/2/Math.tan(th)+1.5))},hint:'Blank = long enough to clear the branch by 1 1/2 in.'}]],
  init(p){p.taps=[Object.assign(newTap(),{d:6,at:3,col:3,ang:45})]},
  geom(p){const o=T.pipe.geom(p);o.warn=o.warn.filter(w=>!/^Over 60/.test(w));if(!(p.taps||[]).length)o.warn.push('No branch. Add a tap, or use a plain round pipe.');return o},
  dims:p=>[['Main',fr(p.D)+' dia'],['Length',fr(p.L)]],
  inherit:(p,s)=>{if(s.d){p.D=s.d;if(p.taps&&p.taps[0])p.taps[0].d=Math.min(p.taps[0].d,s.d)}}});
// volume damper: a short body with a blade on a shaft
T.damper={name:'Volume damper',grp:'Fittings and unions',
  fields:[['shape','Fits','round',{sel:[['round','Round pipe'],['rect','Rectangular duct']]}],['D','Pipe diameter',8],['W','Duct width',12],['H','Duct height',8],
    ['L','Length',null,{auto:q=>q.shape==='round'?6:8,hint:'Blank = 6 in. round, 8 in. rectangular'}]],
  hide:p=>p.shape==='round'?['W','H']:['D'],
  geom(p){const o=G({}),rd=p.shape==='round',m=p.L/2,cl=1/16;
    if(rd){o.parts.push({name:'damper body',roll:1,b:circLoop(0,p.D),t:circLoop(p.L,p.D),closed:true,seams:[0],allow:{b:'end',t:'end'}},faceStrip(circLoop(m,p.D-2*cl),'blade'));
      o.flatPlates=[{name:'damper blade',qty:1,outline:Array.from({length:96},(_,i)=>{const a=2*Math.PI*i/96,r=p.D/2-cl;return [r*Math.cos(a),r*Math.sin(a)]}),circles:[],bends:[],btxt:'No bends. Drill 3/8 shaft holes in the body at the middle, top and bottom'}];
      o.ports={in:port([0,0,0],[1,0,0],{d:p.D}),out:port([p.L,0,0],[1,0,0],{d:p.D})};o.tags.push([`Damper ${fr(p.D)} dia`,[m,0,p.D/2+2]])}
    else{const b=rectLoop(0,p.W,p.H),t=rectLoop(p.L,p.W,p.H);
      o.parts.push({name:'damper body',b,t,closed:true,seams:[0,2],creases:new Set([0,1,2,3]),allow:{b:'end',t:'end'}},faceStrip(rectLoop(m,p.W-2*cl,p.H-2*cl),'blade'));
      o.flatPlates=[{name:'damper blade',qty:1,outline:[[0,0],[p.W-2*cl,0],[p.W-2*cl,p.H-2*cl],[0,p.H-2*cl]],circles:[],bends:[],btxt:'No bends. Drill 3/8 shaft holes in the body sides at the middle'}];
      o.ports={in:port([0,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([p.L,0,0],[1,0,0],{w:p.W,h:p.H})};o.tags.push([`Damper ${fr(p.W)} × ${fr(p.H)}`,[m,0,p.H/2+2]]);
      if(Math.max(p.W,p.H)>24)o.warn.push('Over 24 in: use an opposed-blade damper (several blades). This draws a single blade.')}
    return o},
  gauge:p=>p.shape==='round'?roundGauge(p.D):rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Fits',p.shape==='round'?fr(p.D)+' dia pipe':`${fr(p.W)} × ${fr(p.H)} duct`],['Length',fr(p.L)],['Blade','Single blade on a 3/8 shaft, locking quadrant']],
  inherit:(p,s)=>{if(s.d){p.shape='round';p.D=s.d}else if(s.w){p.shape='rect';p.W=s.w;p.H=s.h}}};
// access door: a door panel and a frame. Cut the opening in the duct with Add hole (collar 0).
// ---------- return side ----------
const FILT=[['1','1 in filter'],['2','2 in filter'],['4','4 in filter (media)']];
const slotTap=(face,F,across,at)=>({face,shape:'rect',d:6,w:+F+0.125,h:Math.max(1,across-1),at,off:0,col:0,thru:0,slot:1});
// filter rack: a short duct section with a slot cut across one side for the filter, a slide-in channel and a slot cover
T.frack={name:'Filter rack',grp:'Fittings and unions',ends:'rect',split:T.rect.split,dsplit:2,
  fields:[['W','Width (filter size)',20],['H','Height (filter size)',25],['F','Filter','1',{sel:FILT}],['side','Filter slides in from','left',{sel:[['left','Left side'],['right','Right side'],['top','Top'],['bottom','Bottom']]}],
    ['L','Length',null,{auto:p=>Math.max(8,+p.F+6),hint:'Blank = filter thickness + 6 in.'}]],
  geom(p){const across=p.side==='left'||p.side==='right'?p.H:p.W,q=Object.assign({},p,{taps:[slotTap(p.side,p.F,across,p.L/2)]}),o=T.rect.geom(q);
    o.tags=[[`Filter rack ${fr(p.W)} × ${fr(p.H)} × ${p.F}`,[0,0,p.H/2+2]],[`${fr(p.L)} long`,[p.L/2,-p.W/2-3,-p.H/2]]];
    const cw=+p.F+1.5,ch=across+1;o.flatPlates=[{name:'slot cover',qty:1,outline:[[0,0],[cw,0],[cw,ch],[0,ch]],circles:[[cw/2,0.5,0.0938],[cw/2,ch-0.5,0.0938]],bends:[],btxt:'Flat. Two #8 screw holes; add a pull tab if you like'},
      {name:'filter channel',qty:2,outline:[[0,0],[across-1,0],[across-1,+p.F+1.25],[0,+p.F+1.25]],circles:[],bends:[[[0,0.5],[across-1,0.5]],[[0,+p.F+0.75],[across-1,+p.F+0.75]]],btxt:'Two 90° bends 1/2 in from each edge (U channel)'}];
    if(p.L<+p.F+4)o.warn.push('Make it at least filter thickness + 4 in long so the channels fit.');return o},
  gauge:p=>rectGauge(Math.max(p.W,p.H)),
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.H)}, for a ${fr(p.W)} × ${fr(p.H)} × ${p.F} filter`],['Length',fr(p.L)],['Filter slot',(T.frack.fields[3][3].sel.find(x=>x[0]===p.side)||[,''])[1]]],
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h}}};
// return air box: a box behind a return grille, grille face open, back closed, collar to the return duct
T.rabox=Object.assign({},T.plenum,{name:'Return air box',grp:'Fittings and unions',upright:0,
  fields:[['W','Grille width',20],['H','Grille height',20],['L','Box depth',null,{auto:()=>16,hint:'Blank = 16 in. Deep enough for the collar.'}]],
  init(p){p.taps=[{face:'top',shape:'round',d:12,w:14,h:8,at:7.5,off:0,col:2,thru:0}]},
  noOut:()=>true,
  geom(p){const o=T.plenum.geom(Object.assign({},p,{kind:'return',top:'closed'}));
    o.tags=[[`Return box for ${fr(p.W)} × ${fr(p.H)} grille`,[0,0,p.H/2+2]],[`${fr(p.L)} deep`,[p.L/2,-p.W/2-3,-p.H/2]]];
    o.warn=o.warn.filter(w=>!/flange|takeoff/.test(w));if(!(p.taps||[]).length)o.warn.push('No collar yet. Add a hole for the return duct.');return o},
  dims:p=>[['Grille',`${fr(p.W)} × ${fr(p.H)} (box inside size)`],['Depth',fr(p.L)],['Back','Closed, 1 in. flange cap']]});
// filter base: the box the furnace sits on, return comes in a side, filter slides in the other side
T.fbase=Object.assign({},T.plenum,{name:'Filter base (under furnace)',grp:'Fittings and unions',
  fields:[['W','Furnace width',17.5],['H','Furnace depth',28],['L','Base height',null,{auto:()=>14,hint:'Blank = 14 in.'}],['F','Filter','1',{sel:FILT}],['side','Filter slides in from','right',{sel:[['right','Right side'],['left','Left side'],['top','Front']]}]],
  init(p){p.taps=[{face:'left',shape:'rect',d:6,w:10,h:22,at:7,off:0,col:2,thru:0}]},
  noOut:()=>true,
  geom(p){const across=p.side==='top'?p.W:p.H,taps=(p.taps||[]).concat([slotTap(p.side,p.F,across,Math.min(p.L-2,p.L/2+3))]);
    const o=T.plenum.geom(Object.assign({},p,{kind:'return',top:'closed',taps}));
    // flip end for end: the closed pan is the floor, the open end is up under the furnace
    const L=p.L,m=v=>[L-v[0],v[1],v[2]];o.parts.forEach(pt=>{pt.b=pt.b.map(m);pt.t=pt.t.map(m)});
    o.ports={in:port([L,0,0],[1,0,0],{w:p.W,h:p.H}),out:port([0,0,0],[1,0,0],{w:p.W,h:p.H})};
    o.tags=[[`Filter base ${fr(p.W)} × ${fr(p.H)}, ${p.F} in filter`,[0,0,p.H/2+2]],[`${fr(p.L)} tall`,[p.L/2,-p.W/2-3,-p.H/2]]];
    o.warn=o.warn.filter(w=>!/takeoff/.test(w));const cw=+p.F+1.5,ch=across+1;
    o.flatPlates=(o.flatPlates||[]).concat([{name:'filter slot cover',qty:1,outline:[[0,0],[cw,0],[cw,ch],[0,ch]],circles:[[cw/2,0.5,0.0938],[cw/2,ch-0.5,0.0938]],bends:[],btxt:'Flat. Two #8 screw holes'}]);
    return o},
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.H)} furnace footprint`],['Height',fr(p.L)],['Filter',`${p.F} in, slides in from the ${p.side==='top'?'front':p.side}`],['Top','Closed, furnace sits on it; cut the furnace return opening on site or add a hole']]});
T.door={name:'Access door',grp:'Flat and bent',
  fields:[['W','Opening width',12],['H','Opening height',12],['lap','Lap past the opening',1,{adv:1,hint:'How far the door and frame cover past the cut opening on each side'}]],
  geom(p){const o=G({}),L=p.lap,fw=p.W+2*L,fh=p.H+2*L,hr=3/32,ins=L/2;
    const holes=(x0,y0)=>[[x0+ins,y0+ins,hr],[x0+fw-ins,y0+ins,hr],[x0+fw-ins,y0+fh-ins,hr],[x0+ins,y0+fh-ins,hr]];
    o.plates.push({name:'door frame',outline:[[0,0],[fw,0],[fw,fh],[0,fh]],holes:[[[L,L],[L+p.W,L],[L+p.W,L+p.H],[L,L+p.H]]],circles:holes(0,0),btxt:'No bends. Screws through the duct at the corners'});
    const dx=fw+3;o.plates.push({name:'door panel',outline:[[dx,0],[dx+fw,0],[dx+fw,fh],[dx,fh]],holes:[],circles:holes(dx,0),btxt:'No bends. Add a gasket and two sash locks or screws'});
    o.tags.push([`Frame: ${fr(p.W)} × ${fr(p.H)} opening`,[fw/2,-2.5,0]],[`Door ${fr(fw)} × ${fr(fh)}`,[dx+fw/2,-2.5,0]]);
    if(p.W<6||p.H<6)o.warn.push('Openings under 6 in. are hard to reach through.');return o},
  gauge:p=>'22 ga galv',
  dims:p=>[['Opening',`${fr(p.W)} × ${fr(p.H)}`],['Door and frame',`${fr(p.W+2*p.lap)} × ${fr(p.H+2*p.lap)}`]]};
// a flat sheet with cutouts placed from the lower left corner
const CUT_SHAPES=[['round','Round hole'],['rect','Square / rect'],['slot','Slot']];
function newCut(p){return {shape:'round',d:4,w:6,h:4,x:(p&&p.W/2)||6,y:(p&&p.H/2)||6}}
T.plate={name:'Flat sheet with cutouts',grp:'Flat and bent',cuts:1,
  fields:[['W','Width',24],['H','Height',24],['cr','Corner radius',0,{adv:1,hint:'0 = square corners'}]],
  geom(p){const o=G({}),holes=[],circles=[];
    (p.cuts||[]).forEach((c,i)=>{let ext;
      if(c.shape==='round'){circles.push([c.x,c.y,c.d/2]);ext=[c.d/2,c.d/2]}
      else if(c.shape==='slot'){holes.push(slot(c.x,c.y,c.w,c.h));ext=[c.w/2,c.h/2]}
      else{holes.push([[c.x-c.w/2,c.y-c.h/2],[c.x+c.w/2,c.y-c.h/2],[c.x+c.w/2,c.y+c.h/2],[c.x-c.w/2,c.y+c.h/2]]);ext=[c.w/2,c.h/2]}
      if(c.x-ext[0]<0.25||c.x+ext[0]>p.W-0.25||c.y-ext[1]<0.25||c.y+ext[1]>p.H-0.25)o.warn.push(`Cutout ${i+1} runs off the sheet or within 1/4 in of the edge.`);
      o.tags.push([`${i+1}`,[c.x,c.y,0.2]])});
    o.plates.push({outline:roundRect(0,0,p.W,p.H,p.cr),holes,circles});
    if(Math.max(p.W,p.H)>60&&Math.min(p.W,p.H)>60)o.warn.push('Bigger than the 60 × 60 table. Split the sheet.');
    o.tags.push([`${fr(p.W)} wide`,[p.W/2,-2.5,0]],[`${fr(p.H)} high`,[-3,p.H/2,0]]);return o},
  gauge:p=>Math.max(p.W,p.H)<=24?'22 ga galv':'20 ga galv',
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.H)}`+(p.cr>0?`, ${fr(p.cr)} corner radius`:'')]].concat((p.cuts||[]).map((c,i)=>[`Cutout ${i+1}`,cutTxt(c)]))};
const cutTxt=c=>`${c.shape==='round'?fr(c.d)+' round':c.shape==='slot'?fr(c.w)+' × '+fr(c.h)+' slot':fr(c.w)+' × '+fr(c.h)+' rect'}, center ${fr(c.x)} from left, ${fr(c.y)} up from bottom`;
const PRESETS={
  angle:['Angle',[[2,90],[2,0]]],zbar:['Z-bar',[[1,90],[1.5,-90],[1,0]]],drip:['Drip edge',[[3,90],[1,-135],[0.5,0]]],
  cap:['U cap / channel',[[1.5,90],[4,90],[1.5,0]]],hat:['Hat channel',[[1,-90],[1,90],[2,90],[1,-90],[1,0]]],flash:['Counter flashing',[[0.5,180],[4,90],[3,-45],[0.75,0]]]};
T.custom={name:'Bent part (brake)',grp:'Flat and bent',
  fields:[['L','Length',48],['preset','Start from','',{sel:[['','Keep my legs'],...Object.entries(PRESETS).map(([k,v])=>[k,v[0]])]}]],
  geom(p){const prof=profilePts(p.legs),o=G({});
    if(!p.legs.length)o.warn.push('Add at least one leg.');
    if(p.L>120)o.warn.push('Over 10 ft. Check the brake length with the shop.');
    o.parts.push({name:'bent',b:prof.map(([y,z])=>[0,y,z]),t:prof.map(([y,z])=>[p.L,y,z]),closed:false,noFlat:true,creases:new Set(prof.map((_,i)=>i).slice(1,-1))});
    o.tags.push([`${fr(p.L)} long`,[p.L/2,0,-2]],...p.legs.map((l,i)=>{const a=prof[i],c=prof[i+1];return [fr(l[0]),[p.L/2,(a[0]+c[0])/2,(a[1]+c[1])/2+0.6]]}));return o},
  gauge:()=>'24 ga galv',
  dims:p=>[['Length',fr(p.L)],['Legs',p.legs.map(([l,a],i)=>fr(l)+(i<p.legs.length-1?` → ${fr(a)}°`:'')).join(' · ')]]};
function profilePts(legs){
  const pts=[[0,0]];let h=0,x=0,y=0;
  legs.forEach(([l,a],i)=>{x+=l*Math.cos(h);y+=l*Math.sin(h);pts.push([x,y]);
    if(i<legs.length-1)h+=Math.max(-176,Math.min(176,a))*D2R}); // hems shown as a tight fold
  return pts;
}

// ---------- racks, stands, mounts and hangers (extruded stock) ----------
// member: {s:stock key, a, b, up, name, len (cut length), cut}
const Mb=(s,a,b,up,name,len,cut='Square')=>({s,a,b,up,name,len:len??dist(a,b),cut});
const FOOT={size:4,t:.25,hole:.5625};
T.stand={name:'Equipment stand',grp:'Racks, stands and hangers',frame:1,
  fields:[['W','Width',36],['D','Depth',24],['H','Height',18],['stock','Stock','ang15',{sel:FRAME_STOCK}],['brace','Bracing','mid',{sel:[['none','None'],['mid','Mid rails'],['x','X-brace the ends']]}],['feet','Feet','plate',{sel:[['none','None'],['plate','4 × 4 × 1/4 foot plates']]}]],
  geom(p){const s=STOCK[p.stock],a=s.a,o=G({}),x=p.W/2-a/2,y=p.D/2-a/2,zt=p.H-a/2,ft=p.feet==='plate'?FOOT.t:0;
    for(const [sx,sy] of [[1,1],[-1,1],[-1,-1],[1,-1]]){o.members.push(Mb(p.stock,[sx*x,sy*y,ft],[sx*x,sy*y,p.H-a],[sx,0,0],'Leg',p.H-a-ft));
      if(ft)o.members.push(Mb('fb2',[sx*x,sy*y,0],[sx*x,sy*y,ft],[1,0,0],'Foot plate',null,'plate'))}
    const rails=(z,nm)=>{for(const sy of [1,-1])o.members.push(Mb(p.stock,[-p.W/2,sy*y,z],[p.W/2,sy*y,z],[0,0,1],nm+' (long)',p.W));
      for(const sx of [1,-1])o.members.push(Mb(p.stock,[sx*x,-y+a/2,z],[sx*x,y-a/2,z],[0,0,1],nm+' (short)',p.D-2*a))};
    rails(zt,'Top rail');
    if(p.brace==='mid')rails(p.H/2,'Mid rail');
    if(p.brace==='x')for(const sx of [1,-1]){const L=Math.hypot(p.D-2*a,p.H-2*a-ft),ang=Math.atan2(p.H-2*a-ft,p.D-2*a)/D2R;
      o.members.push(Mb(p.stock,[sx*x,-y+a/2,ft+a/2],[sx*x,y-a/2,p.H-1.5*a],[1,0,0],'X-brace',L,`${ang.toFixed(0)}° both ends`),Mb(p.stock,[sx*x,y-a/2,ft+a/2],[sx*x,-y+a/2,p.H-1.5*a],[1,0,0],'X-brace',L,`${ang.toFixed(0)}° both ends`))}
    if(p.feet==='plate')o.flatPlates=[{name:'foot plate',qty:4,gauge:'1/4 plate',outline:[[0,0],[4,0],[4,4],[0,4]],circles:[[.75,.75,FOOT.hole/2],[3.25,3.25,FOOT.hole/2]]}];
    if(p.H>48)o.warn.push('Over 4 ft tall. Add bracing and check it with the shop.');
    o.tags.push([`${fr(p.W)} wide`,[0,-p.D/2-3,0]],[`${fr(p.D)} deep`,[p.W/2+3,0,0]],[`${fr(p.H)} tall`,[-p.W/2-2,-p.D/2,p.H/2]]);return o},
  dims:p=>[['Size',`${fr(p.W)} W × ${fr(p.D)} D × ${fr(p.H)} H`],['Stock',STOCK[p.stock].n],['Bracing',selName('stand','brace',p.brace)],['Feet',selName('stand','feet',p.feet)]]};
T.bracket={name:'Wall rack / bracket',grp:'Racks, stands and hangers',frame:1,
  fields:[['D','Arm (out from wall)',24],['H','Leg (down the wall)',18],['n','Brackets',2,{int:1}],['sp','Spacing',36,{hint:'Center to center'}],['stock','Stock','ang15',{sel:FRAME_STOCK}],['brace','Diagonal brace','yes',{sel:[['yes','Yes'],['no','No']]}],['rails','Shelf rails across','no',{sel:[['no','No'],['yes','Yes, 2 rails']]}]],
  geom(p){const s=STOCK[p.stock],a=s.a,o=G({}),n=Math.max(1,Math.min(40,Math.round(p.n))),y0=-(n-1)*p.sp/2;
    for(let i=0;i<n;i++){const y=y0+i*p.sp;
      o.members.push(Mb(p.stock,[a/2,y,0],[a/2,y,p.H-a],[1,0,0],'Wall leg',p.H-a),Mb(p.stock,[0,y,p.H-a/2],[p.D,y,p.H-a/2],[0,0,1],'Arm',p.D));
      if(p.brace==='yes'){const x1=a,z1=a,x2=p.D*0.8,z2=p.H-a,L=Math.hypot(x2-x1,z2-z1),ang=Math.atan2(z2-z1,x2-x1)/D2R;
        o.members.push(Mb(p.stock,[x1,y,z1],[x2,y,z2],[0,1,0],'Brace',L,`${ang.toFixed(0)}° / ${(90-ang).toFixed(0)}°`))}}
    if(p.rails==='yes'&&n>1)for(const x of [a*1.5,p.D-a])o.members.push(Mb(p.stock,[x,y0-a,p.H+a/2],[x,-y0+a,p.H+a/2],[0,0,1],'Shelf rail',(n-1)*p.sp+2*a));
    if(p.n>40)o.warn.push(`40 brackets is the most the app draws. Use quantity for more.`);o.tags.push([`${fr(p.D)} arm`,[p.D/2,y0,p.H+2]],[`${fr(p.H)} leg`,[-2,y0,p.H/2]]);if(n>1)o.tags.push([`${n} @ ${fr(p.sp)}`,[0,0,p.H+5]]);return o},
  dims:p=>[['Arm × leg',`${fr(p.D)} × ${fr(p.H)}`],['Brackets',`${Math.round(p.n)} at ${fr(p.sp)} centers`],['Stock',STOCK[p.stock].n],['Brace',p.brace==='yes'?'Yes':'No'],['Shelf rails',p.rails==='yes'?'Yes':'No']]};
T.mount={name:'Mount frame / rails',grp:'Racks, stands and hangers',frame:1,
  fields:[['W','Length',48],['D','Width',30],['cross','Cross members',1,{int:1}],['H','Leg height',0,{hint:'0 = sits flat (sleepers or a unit frame)'}],['stock','Stock','ch3',{sel:FRAME_STOCK}]],
  geom(p){const s=STOCK[p.stock],a=s.a,b=s.b,o=G({}),y=p.D/2-a/2,z=p.H+b/2,n=Math.max(0,Math.min(40,Math.round(p.cross)));if(p.cross>40)o.warn.push('40 cross members is the most the app draws.');
    for(const sy of [1,-1])o.members.push(Mb(p.stock,[-p.W/2,sy*y,z],[p.W/2,sy*y,z],[0,0,1],'Rail',p.W));
    for(let i=0;i<n+2;i++){const x=-p.W/2+a/2+(p.W-a)*i/(n+1);o.members.push(Mb(p.stock,[x,-y+a/2,z],[x,y-a/2,z],[0,0,1],i===0||i===n+1?'End':'Cross member',p.D-2*a))}
    if(p.H>0)for(const sx of [1,-1])for(const sy of [1,-1])o.members.push(Mb(p.stock,[sx*(p.W/2-a/2),sy*y,0],[sx*(p.W/2-a/2),sy*y,p.H],[sx,0,0],'Leg',p.H));
    o.tags.push([`${fr(p.W)} long`,[0,-p.D/2-3,0]],[`${fr(p.D)} wide`,[p.W/2+3,0,0]]);return o},
  dims:p=>[['Size',`${fr(p.W)} × ${fr(p.D)}`],['Cross members',String(Math.round(p.cross))],['Legs',p.H>0?fr(p.H)+' tall':'None (sits flat)'],['Stock',STOCK[p.stock].n]]};
T.hanger={name:'Duct hanger',grp:'Racks, stands and hangers',frame:1,
  fields:[['style','Type','trap',{sel:[['trap','Trapeze (rod and strut)'],['strap','Strap hangers']]}],['W','Duct width or dia',24],['H','Duct height',12],['drop','Drop (structure to bottom of duct)',24],
    ['bar','Crossbar','strut',{sel:stockOpts(['strut','ang','ch'])}],['rod','Rod','',{sel:[['','Standard for the size'],['rod38','3/8 all-thread'],['rod12','1/2 all-thread']]}],['run','Run length to hang',0,{hint:'Fill in to get the count at standard spacing (8 ft max)'}]],
  hide:p=>p.style==='strap'?['bar','rod']:[],
  geom(p){const o=G({}),cl=0.5,rodK=p.rod||(p.W>60?'rod12':'rod38'),hw=p.W/2+cl;
    o.parts.push({name:'duct (reference)',ghost:1,noFlat:1,b:rectLoop(-10,p.W,p.H,0,p.H/2),t:rectLoop(10,p.W,p.H,0,p.H/2),closed:true,seams:[0],creases:new Set([0,1,2,3])});
    const top=p.drop+2;
    if(p.style==='trap'){const bs=STOCK[p.bar],bx=hw+1.5,len=2*bx+1.5;
      o.members.push(Mb(p.bar,[0,-len/2,-bs.b/2],[0,len/2,-bs.b/2],[0,0,1],'Crossbar',len));
      for(const sy of [1,-1])o.members.push(Mb(rodK,[0,sy*bx,-bs.b-1],[0,sy*bx,top],[1,0,0],'Rod',top+bs.b+1+2));
    }else for(const sy of [1,-1])o.members.push(Mb('strap',[0,sy*(p.W/2+.03),-0.03],[0,sy*(p.W/2+.03),top],[0,sy,0],'Strap',p.drop+6,'Turn 2 in under the duct, 2 screws'));
    if(p.style==='strap'&&p.W>60)o.warn.push('Straps are for duct up to 60 in wide. Use a trapeze.');
    o.tags.push([`${fr(p.W)} × ${fr(p.H)} duct`,[0,-p.W/2-4,p.H/2]],[`${fr(p.drop)} drop`,[0,p.W/2+5,p.drop/2]]);return o},
  count:p=>p.run>0?Math.ceil(p.run/96)+1:0,
  dims:p=>[['Type',p.style==='trap'?'Trapeze':'Strap'],['Duct',`${fr(p.W)} × ${fr(p.H)}`],['Drop',fr(p.drop)]].concat(p.style==='trap'?[['Crossbar',STOCK[p.bar].n],['Rod',STOCK[p.rod||(p.W>60?'rod12':'rod38')].n]]:[])
    .concat(p.run>0?[['Run',`${ftin(p.run)}: ${T.hanger.count(p)} hangers at 8 ft max`]]:[['Spacing','8 ft max (standard)']]),
  inherit:(p,s)=>{if(s.w){p.W=s.w;p.H=s.h}else if(s.d){p.W=s.d;p.H=s.d}}};
T.member={name:'Single member',grp:'Racks, stands and hangers',frame:1,
  fields:[['stock','Stock','ang15',{sel:stockOpts(['ang','tub','ch','strut','fb','rod'])}],['L','Length',36],['cut','Ends','sq',{sel:[['sq','Square both ends'],['m1','45° miter one end'],['m2','45° miter both ends']]}]],
  geom(p){const o=G({});o.members.push(Mb(p.stock,[-p.L/2,0,STOCK[p.stock].b/2],[p.L/2,0,STOCK[p.stock].b/2],[0,0,1],'Member',p.L,{sq:'Square',m1:'45° one end',m2:'45° both ends'}[p.cut]));
    o.tags.push([`${fr(p.L)}`,[0,-3,0]]);return o},
  dims:p=>[['Stock',STOCK[p.stock].n],['Length',fr(p.L)],['Ends',selName('member','cut',p.cut)]]};
const TYPES=Object.keys(T);
const GROUPS=['Duct','Fittings and unions','Flat and bent','Racks, stands and hangers'];
const RUN_TYPES=TYPES.filter(k=>T[k].grp==='Duct'||T[k].grp==='Fittings and unions');

// ---------- airflow: the unit's CFM carried through the run (ACCA Manual D / SMACNA equal friction) ----------
// The tech enters what is on the unit (rated CFM or tons, available static). The CFM enters at the piece on the
// unit and splits at every open end and tap in proportion to what that opening carries at equal friction
// (Q ~ D^2.64), unless the tech types a CFM for an outlet or closes it off.
const TONS=['1.5','2','2.5','3','3.5','4','5','6','7.5','8.5','10','12.5','15','20','25'];
// Velocity in FPM: t = usual design target (amber above), m = limit (red above). Checked Dec 2026:
// Residential: IRC M1601.1 and IMC 603.2 require ACCA Manual D. Manual D maximums: supply 900, return 700.
//   Targets are common Manual D design practice (supply trunk 700, branch 600; return 600), not code limits.
// Commercial: IMC 603.2 sizes by the ASHRAE Fundamentals Handbook (SMACNA covers construction, IMC 603.4).
//   Low velocity systems run up to 2000 FPM; public buildings: mains 1000-1500, branches 500-600.
// There is no code minimum speed, so an oversized duct is a suggestion, never a warning.
const AIR_LIM={res:{supplyT:{t:700,m:900},supplyB:{t:600,m:900},returnT:{t:600,m:700},returnB:{t:600,m:700},low:300},
  com:{supplyT:{t:1500,m:2000},supplyB:{t:600,m:1000},returnT:{t:1500,m:2000},returnB:{t:600,m:1000},low:300}};
const SYS_N={res:'Residential, ACCA Manual D (IRC M1601.1)',com:'Commercial, ASHRAE Fundamentals (IMC 603.2)'};
// California Title 24 Part 6 (2022), single family: Table 150.0-B (one return) and 150.0-C (two returns), by cooling tons
const T24_RET={'1.5':[16,[12,10],500],'2':[18,[14,12],600],'2.5':[20,[14,14],800],'3':[0,[16,14],900],'3.5':[0,[16,16],1000],'4':[0,[18,18],1200],'5':[0,[20,20],1500]};
function newAir(){return {cfm:null,tons:'',unit:'',esp:null,sys:'res',kind:'supply',src:'',fr:0.08,tel:null,loss:null,ca:false,ends:{}}}
// Manual D design friction rate = available static pressure x 100 / total effective length (ASP = unit static minus coil, filter, grilles, dampers)
function airRate(A,telAuto){const asp=A.esp!=null&&A.loss!=null?A.esp-A.loss:null,tel=A.tel>0?A.tel:telAuto>0?telAuto:0;return asp>0&&tel>0?{r:asp*100/tel,from:'unit',tel,auto:!(A.tel>0)}:{r:A.fr,from:'typed'}}
function cleanAir(a){const o=newAir();if(!a||typeof a!=='object')return o;
  const num=(v,lo,hi)=>{if(v===null||v===''||v===undefined)return null;v=+v;return isFinite(v)&&v>=lo&&v<=hi?v:null};
  o.cfm=num(a.cfm,1,200000);o.esp=num(a.esp,0,10);o.tel=num(a.tel,1,5000);o.loss=num(a.loss,0,10);o.ca=!!a.ca;o.fr=num(a.fr,0.01,1)||0.08;o.unit=String(a.unit||'').slice(0,120);
  o.sys=a.sys==='com'?'com':'res';o.kind=a.kind==='return'?'return':'supply';o.src=typeof a.src==='string'?a.src.slice(0,20):'';
  o.tons=TONS.includes(String(a.tons))?String(a.tons):'';
  if(a.ends&&typeof a.ends==='object')for(const [k,v] of Object.entries(a.ends).slice(0,400)){if(!/^\w{1,20}:(in|out|t\d{1,2})$/.test(k))continue;
    if(v==='cap'||v==='open')o.ends[k]=v;else{const n=num(v,0,100000);if(n!=null)o.ends[k]=n}}
  return o}
const airOn=()=>!!(job.air&&job.air.cfm>0);
const AIR_RHO=0.075,AIR_EPS=0.0003; // standard air lb/cu ft; galvanized duct roughness, ft
// insulation: wrap goes outside (no size change), liner goes inside and shrinks the clear airway by 2 × thickness
const INS=[['','None'],['wrap6','Wrap R-6, 1 1/2 in, outside'],['wrap8','Wrap R-8, 2 in, outside'],['liner05','Liner 1/2 in, inside'],['liner1','Liner 1 in, inside']],INS_T={liner05:0.5,liner1:1};
const insOk=p=>RUN_TYPES.includes(p.type)&&p.type!=='union'&&p.type!=='cap';
const insOf=p=>p.ins&&insOk(p)&&INS.some(x=>x[0]===p.ins)?{k:p.ins,n:INS.find(x=>x[0]===p.ins)[1],t:INS_T[p.ins]||0}:null;
const clearS=(s,p)=>{const I=p&&insOf(p);if(!I||!I.t)return s;return s.d?{d:Math.max(1,s.d-2*I.t)}:{w:Math.max(1,s.w-2*I.t),h:Math.max(1,s.h-2*I.t)}};
function insArea(p,i){return flatsNow.filter(f=>f.pi===i).reduce((s,f)=>s+f.w*f.h*f.qty,0)/144/Math.max(1,p.qty)}
const areaOf=s=>s.d?Math.PI*s.d*s.d/4/144:s.w*s.h/144; // sq ft
const eqDia=s=>s.d||1.30*Math.pow(s.w*s.h,0.625)/Math.pow(s.w+s.h,0.25); // ASHRAE equivalent round for friction, in
// friction loss, in. w.c. per 100 ft: Darcy-Weisbach with the Altshul-Tsal friction factor (ASHRAE Fundamentals)
function fric(cfm,s){const D=eqDia(s),V=cfm/(Math.PI*D*D/4/144);if(!(V>0))return 0;
  const Re=8.56*D*V,f1=0.11*Math.pow(12*AIR_EPS/D+68/Re,0.25),f=f1>=0.018?f1:0.85*f1+0.0028;return 12*f*100/D*AIR_RHO*Math.pow(V/1097,2)}
const fpm=(cfm,s)=>cfm/areaOf(s);
// smallest standard size that stays at or under the target speed and the design friction rate
function airSize(cfm,s,lim,rate){const ok=t=>fpm(cfm,t)<=lim.t&&fric(cfm,t)<=rate;
  if(s.d){for(let d=3;d<=60;d++)if(ok({d}))return {d};return null}
  for(let w=4;w<=120;w+=2)if(ok({w,h:s.h}))return {w,h:s.h};return null}
const AIR_ONE=['rect','pipe','elbow','relbow','union']; // one size end to end, so a straight swap works
const airName=(p,i)=>p.label?`${i+1}. ${p.label}`:pName(p,i);
const portName=k=>k==='in'?'inlet':k==='out'?'outlet':'tap '+(+k.slice(1)+1);
// a piece whose outlet is closed: an end cap, or a plenum with a closed top
const closedOut=p=>{const d=T[p.type];if(!d||!d.noOut)return false;const {q,bad}=readPiece(p);return !bad.length&&!!d.noOut(q)};
// which openings join which: mates, and pieces that follow each other in the list
function runGraph(){
  const N={},list=[];let last=null;
  const link=(a,ak,b,bk)=>{if(a.link[ak]||b.link[bk])return;a.link[ak]={n:b,k:bk};b.link[bk]={n:a,k:ak}};
  job.pieces.forEach((p,i)=>{const {q,bad}=readPiece(p);if(bad.length)return;const g=T[p.type].geom(q);if(!g.ports)return;
    const shut=!!(T[p.type].noOut&&T[p.type].noOut(q)),n={i,p,g,q,link:{},ports:shut?['in']:['in','out']};(q.taps||[]).forEach((t,k)=>{if(!t.thru)n.ports.push('t'+k)});N[p.id]=n;list.push(n);
    if(p.at){const m=p.at.mate;if(m&&N[m.h])link(n,m.oe,N[m.h],m.he==='tap'?'t'+m.ti:m.he)}else if(last)link(n,'in',last,'out');
    last=shut?null:n});
  const A=job.air||{},src=list.length?N[A.src]||list.find(n=>!n.link.in&&n.p.type!=='cap')||list[0]:null;
  return {N,list,src}}
// open duct ends on a piece that an end cap could close (not the end on the unit)
function openEnds(i){const p=job.pieces[i];if(!p||!RUN_TYPES.includes(p.type)||p.type==='cap')return [];
  const {list,src}=runGraph(),n=list.find(x=>x.i===i);if(!n)return [];return n.ports.filter(k=>(k==='in'||k==='out')&&!n.link[k]&&!(k==='in'&&n===src))}
function airCalc(){
  const A=job.air||newAir(),R={on:airOn(),pc:{},terms:[],caps:[],msgs:[],src:null,none:[],total:0};if(!R.on)return R;
  const {N,list,src}=runGraph();
  if(!list.length)return R;
  R.src=src.i;
  const entry=!src.link.in?'in':!src.link.out?'out':'in';
  const shapeOf=(n,k)=>{if(k==='in'||k==='out')return n.g.ports[k].shape;const t=n.q.taps[+k.slice(1)];return t.shape==='round'||isPipe(n.p.type)?{d:t.d}:{w:t.w,h:t.h}};
  const seen=new Set(),order=[];
  (function walk(n,ent,up){seen.add(n);n.ent=ent;n.up=up;n.kids=[];n.terms=[];order.push(n);
    for(const k of n.ports){if(k===ent)continue;const L=n.link[k];
      if(L){if(!seen.has(L.n)){n.kids.push(L.n);walk(L.n,L.k,n)}continue}
      const key=n.p.id+':'+k,ov=A.ends[key],s=shapeOf(n,k),label=`${airName(n.p,n.i)}, ${portName(k)}`;
      // a box on the unit that feeds the trunk from a tap is a plenum: its far end is a closed top unless the tech opens it
      const plenum=ov==null&&n===src&&k==='out'&&n.ports.some(x=>x[0]==='t'&&n.link[x]);
      if(ov==='cap'||plenum){R.caps.push({key,s,label:label+(plenum?' (plenum top)':'')});continue}
      const T0={key,n,k,s,label,ov:typeof ov==='number'?ov:null,w:Math.pow(eqDia(s),2.64)};n.terms.push(T0);R.terms.push(T0)}})(src,entry,null);
  // split the unit's air
  const fixed=R.terms.filter(t=>t.ov!=null).reduce((s,t)=>s+t.ov,0),autos=R.terms.filter(t=>t.ov==null),W=autos.reduce((s,t)=>s+t.w,0);
  const rest=A.cfm-fixed;if(rest<-0.5)R.msgs.push(`The outlets you typed add up to ${Math.round(fixed)} CFM, more than the unit's ${Math.round(A.cfm)} CFM.`);
  else if(!autos.length&&R.terms.length&&Math.abs(rest)>A.cfm*0.05)R.msgs.push(`The outlets add up to ${Math.round(fixed)} CFM; the unit is set to ${Math.round(A.cfm)} CFM.`);
  R.terms.forEach(t=>{t.cfm=t.ov!=null?t.ov:W>0?Math.max(0,rest)*t.w/W:0});
  R.terms.forEach(t=>{if(t.ov==null&&t.k==='out'&&!/^(pipe|relbow|union)$/.test(t.n.p.type)&&R.terms.length>2&&t.cfm>A.cfm*0.25)R.msgs.push(`${t.label} is open and takes ${Math.round(t.cfm)} CFM. If it should be closed, pick it and tap Cap this end.`)});
  if(!R.terms.length)R.msgs.push('Every opening is closed off, so the air has nowhere to go. Open an outlet in the Airflow card.');
  R.total=R.terms.reduce((s,t)=>s+t.cfm,0);R.terms.sort((a,b)=>a.n.i-b.n.i||a.k.localeCompare(b.k));
  // a branch feeds one outlet; anything feeding two or more is trunk (Manual D)
  for(let j=order.length-1;j>=0;j--){const n=order[j];n.cfm=n.terms.reduce((s,t)=>s+t.cfm,0)+n.kids.reduce((s,c)=>s+c.cfm,0);
    n.nt=n.terms.filter(t=>t.cfm>0).length+n.kids.reduce((s,c)=>s+c.nt,0);n.branch=n.nt<=1}
  // static pressure: does the unit have the push for this run? (needs the flows, not the limits)
  if(R.terms.length&&R.total>0){const S=airStatic(R,src);R.st=S;S.asp=A.esp!=null?A.esp-(A.loss||0):null;S.noLoss=A.esp!=null&&A.loss==null;
    // effective length of the longest run: each loss turned into feet of that piece's duct (Manual D's TEL)
    S.tel=S.path.reduce((L,e)=>{const n=order.find(x=>x.i===e.i),src0=n&&n.g.ports.in.shape,so=n&&n.g.ports.out.shape,sm=n&&(areaOf(so)<areaOf(src0)?so:src0),fp=n&&n.cfm>0?fric(n.cfm,sm)/100:0;return L+(fp>0?e.loss/fp:0)},0);
    if(S.asp!=null){const asp=S.asp;
      if(S.dp>asp+0.005)R.msgs.push(`Static: the longest run (to ${S.to}) needs ${S.dp.toFixed(2)} in. w.c. The unit has ${asp.toFixed(2)} left${A.loss!=null?' after the coil, filter and grilles':''}. The blower will not deliver ${Math.round(A.cfm)} CFM; open up the biggest losses.`);
      else if(S.dp>asp*0.85)R.msgs.push(`Static: the longest run uses ${S.dp.toFixed(2)} of ${asp.toFixed(2)} in. w.c. Tight, but it works.`)}}
  const LIM=AIR_LIM[A.sys],RT=airRate(A,R.st&&R.st.tel),rate=RT.r,kind=A.kind;R.rate=rate;R.rateFrom=RT.from;
  if(A.esp!=null&&A.loss!=null&&A.esp-A.loss<=0)R.msgs.push(`The coil, filter and grille losses (${A.loss}) use up all of the unit's ${A.esp} in. static. Nothing is left to push air through the duct.`);
  const tons=+A.tons;
  if(A.ca&&tons>0&&kind==='supply'&&A.cfm/tons<350)R.msgs.push(`California Title 24 (150.0(m)13) needs at least 350 CFM per ton on ducted cooling. ${Math.round(A.cfm)} CFM on ${A.tons} ton is ${Math.round(A.cfm/tons)} per ton.`);
  if(A.ca&&kind==='return'&&T24_RET[A.tons]){const [one,two,gr]=T24_RET[A.tons];R.msgs.push(`California Title 24 return sizing for ${A.tons} ton (Table 150.0-${one?'B or ':''}C): ${one?`one ${one} in return, or `:''}two returns ${two[0]} in and ${two[1]} in, with ${gr} sq in of filter grille. Use this if the system's airflow and fan watts are not tested.`)}
  R.terms.forEach(t=>{t.v=t.cfm>0?fpm(t.cfm,t.s):0;const lm=LIM[kind+'B'];t.lvl=t.v>lm.m?'bad':t.v>lm.t?'warn':'ok'});
  order.forEach(n=>{if(n.p.type==='cap')return;const sh=[clearS(n.g.ports.in.shape,n.p),clearS(n.g.ports.out.shape,n.p)],s=sh.reduce((a,b)=>areaOf(b)<areaOf(a)?b:a),cfm=n.cfm,lim=LIM[kind+(n.branch?'B':'T')];
    const o={cfm,s,v:cfm>0?fpm(cfm,s):0,f:cfm>0?fric(cfm,s):0,loss:n.loss||0,branch:n.branch,lim,lvl:'ok',why:'',fix:null};
    const role=`${A.sys==='res'?'residential':'commercial'} ${kind} ${n.branch?'branch':'trunk'}`;
    if(cfm<=0){o.lvl='none';o.why='No air: every opening past here is closed off.'}
    else if(o.v>lim.m){o.lvl='bad';o.why=`Too fast: ${Math.round(o.v)} FPM. ${A.sys==='res'?'Manual D':'The low velocity'} limit for a ${role} is ${lim.m}. It will be noisy and short the rooms past it.`}
    else if(o.v>lim.t){o.lvl='warn';o.why=`A bit fast: ${Math.round(o.v)} FPM. Under the ${lim.m} limit, but the usual design target for a ${role} is ${lim.t} or less.`}
    else if(o.f>rate*1.25){o.lvl='warn';o.why=`High friction: ${o.f.toFixed(2)} in. per 100 ft against a ${rate.toFixed(2)} design rate${RT.from==='unit'?' (from the unit)':''}. The blower may not push the air through.`}
    else if(o.v<LIM.low&&n.branch){o.slow=1;o.why=`Bigger than it needs to be: ${Math.round(o.v)} FPM. Fine for airflow (no code minimum), but a smaller size saves metal.`}
    if(o.lvl==='warn'||o.lvl==='bad'||o.slow){const t=AIR_ONE.includes(n.p.type)?airSize(cfm,s,lim,rate):null;
      if(t&&shapeTxt(t)!==shapeTxt(s))o.fix=t}
    R.pc[n.i]=o});
  R.none=list.filter(n=>!seen.has(n)).map(n=>n.i);
  if(R.none.length)R.msgs.push(`${R.none.length} duct piece${R.none.length>1?'s are':' is'} not connected to the unit's air, so ${R.none.length>1?'they show':'it shows'} plain.`);
  return R}
function airStaticLine(R){const S=R.st;if(!S)return '';const top=S.path.slice().sort((a,b)=>b.loss-a.loss).slice(0,3).filter(e=>e.loss>0.002).map(e=>`${e.i+1}. ${job.pieces[e.i].label||T[job.pieces[e.i].type].name} ${e.what} ${e.loss.toFixed(3)}`).join(', ');
  return `Longest run (to ${S.to}): ${S.dp.toFixed(2)} in. w.c. through the duct and fittings`+(S.asp!=null?` of ${S.asp.toFixed(2)} available${S.noLoss?' (unit static; coil, filter and grille losses not entered)':''}`:' (enter the unit static to compare)')+`. Effective length ${Math.round(S.tel)} ft.`+(top?` Biggest losses: ${top}.`:'')}
// ---------- static pressure along the run (ASHRAE fitting loss coefficients, Principles of HVAC fitting tables) ----------
// loss = friction x length + C x velocity pressure, Pv = (V/4005)^2. Elbows: Fittings 3-1/3-2/3-5 with angle and Reynolds
// factors. Transitions: Fitting 4-2 at 30 deg. Taps: Fitting 5-10 branch (Cc,b on the main's velocity pressure), 5-23 main.
const lin=(xs,ys,x)=>{if(x<=xs[0])return ys[0];for(let i=1;i<xs.length;i++)if(x<=xs[i])return ys[i-1]+(ys[i]-ys[i-1])*(x-xs[i-1])/(xs[i]-xs[i-1]);return ys[ys.length-1]};
const K_TH=a=>lin([0,20,30,45,60,75,90,110,130,150,180],[0,.31,.45,.6,.78,.9,1,1.13,1.2,1.28,1.4],a);
const K_RE=re=>lin([1e4,2e4,3e4,4e4,6e4,8e4,1e5,1.4e5],[1.4,1.26,1.19,1.14,1.09,1.06,1.04,1],re);
const C_GORE={5:[.46,.33,.24,.19],4:[.5,.37,.27,.24],3:[.54,.42,.34,.33]}; // r/D .75 1 1.5 2
const C_RELB=(r,hw)=>{const a=lin([.5,.75,1,1.5,2],[1.2,.44,.21,.17,.15],hw),b=lin([.5,.75,1,1.5,2],[1.1,.4,.19,.15,.14],hw);return lin([1,1.5],[a,b],r)};
const C_TRANS=ar=>ar>=1?0:lin([.06,.1,.25,.5,1],[.4,.36,.22,.15,0],ar); // Ao/A1, smaller over larger
const C_BR=vr=>lin([0,.2,.4,.6,.8,1,1.2,1.4,1.6,1.8,2],[1,1.03,1.08,1.18,1.33,1.56,1.86,2.2,2.6,3,3.4],vr);
const C_MAIN=vr=>lin([0,.1,.2,.3,.4,.5,.6,.8,1],[.4,.32,.26,.2,.14,.1,.06,.02,0],vr);
const pv=v=>Math.pow(v/4005,2);
function pieceLoss(n,cfm){const p=n.p,q=n.q,o={f:0,c:0,len:0,what:''};if(cfm<=0)return o;
  const si=clearS(n.g.ports.in.shape,n.p),so=clearS(n.g.ports.out.shape,n.p),small=areaOf(so)<areaOf(si)?so:si,big=small===so?si:so,v=fpm(cfm,small),re=8.56*eqDia(small)*v;
  const len=p.type==='elbow'?(q.R+q.W/2)*q.A*D2R:p.type==='relbow'?q.Rc*q.A*D2R:(q.L||0);
  o.len=len;o.f=fric(cfm,small)*len/12/100;
  if(p.type==='relbow'){const g=Math.max(3,Math.min(5,Math.round(q.n)));o.c=lin([.75,1,1.5,2],C_GORE[g],q.Rc/q.D)*K_TH(q.A)*K_RE(re)*pv(v);o.what=`${Math.round(q.n)}-gore elbow`}
  else if(p.type==='elbow'){o.c=C_RELB((q.R+q.W/2)/q.W,q.H/q.W)*K_TH(q.A)*K_RE(re)*pv(v);o.what='radius elbow'}
  else if(['trans','s2r','reducer'].includes(p.type)){o.c=C_TRANS(areaOf(small)/areaOf(big))*pv(v);o.what='transition'}
  return o}
// longest pressure path from the unit to an outlet; returns {dp, to, list:[{i,loss,what}]}
function airStatic(R,src){const best={dp:-1,to:'',path:[]};
  (function go(n,dp,path){const o=pieceLoss(n,n.cfm);let here=dp+o.f+o.c;const lp=path.concat([{i:n.i,loss:o.f+o.c,what:o.what||'duct'}]);n.loss=o.f+o.c;
    const sin=n.g.ports.in.shape,vc=fpm(n.cfm,sin);
    // taps on this piece, in order along it: the main loses a little at each, the branch pays the takeoff
    const taps=n.ports.filter(k=>k[0]==='t').map(k=>({k,t:n.q.taps[+k.slice(1)],L:n.link[k]})).sort((a,b)=>a.t.at-b.t.at);
    let qc=n.cfm,mainLoss=0;
    for(const tp of taps){const term=n.terms.find(t=>t.k===tp.k),qb=tp.L&&tp.L.n.up===n?tp.L.n.cfm:term?term.cfm:0;if(qb<=0)continue;
      const vcx=fpm(qc,sin),sb=tp.L&&tp.L.n.up===n?tp.L.n.g.ports.in.shape:term.s,vb=fpm(qb,sb),cb=C_BR(vcx>0?vb/vcx:0)*pv(vcx);
      const at=here+mainLoss+cb;
      if(tp.L&&tp.L.n.up===n)go(tp.L.n,at,lp.concat([{i:n.i,loss:cb,what:`tap ${+tp.k.slice(1)+1} takeoff`}]));
      else if(at>best.dp){best.dp=at;best.to=term.label;best.path=lp.concat([{i:n.i,loss:cb,what:`tap ${+tp.k.slice(1)+1} takeoff`}])}
      mainLoss+=C_MAIN(qc>0?(qc-qb)/qc:0)*pv(vcx);qc-=qb}
    here+=mainLoss;const lp2=mainLoss>0.0005?lp.concat([{i:n.i,loss:mainLoss,what:'main past taps'}]):lp;
    for(const c of n.kids)if(c.up===n&&!(n.ports.filter(k=>k[0]==='t').some(k=>n.link[k]&&n.link[k].n===c)))go(c,here,lp2);
    for(const t of n.terms)if(t.k[0]!=='t'&&here>best.dp){best.dp=here;best.to=t.label;best.path=lp2}})(src,0,[]);
  return best}
const airCount=R=>{const c={ok:0,warn:0,bad:0};Object.values(R.pc).forEach(o=>{if(c[o.lvl]!=null)c[o.lvl]++});return c};
const airLine=o=>`${Math.round(o.cfm)} CFM · ${Math.round(o.v)} FPM · ${o.f.toFixed(2)} in. per 100 ft · loses ${(o.loss||0).toFixed(3)} in. · ${o.branch?'branch':'trunk'}`;
const AIR_CHK={ok:'OK',warn:'Check',bad:'Too fast',none:'No air'};

// ---------- job state ----------
const QUOTE_TO='admin@tdsfab.com'; // where Send for quote goes by default
let store={job:null,jobs:[],mailTo:'',prof:null};
try{store=Object.assign(store,JSON.parse(localStorage.getItem(LS)||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem(LS,JSON.stringify(store,(k,v)=>k==='jpg'?undefined:v))}catch(e){say&&say('This device is out of storage space. Save the job as a file.')}};
// ---------- job status ----------
const STATUS=[['new','New'],['sent','Sent for quote'],['quoted','Quoted'],['approved','Approved'],['fab','In fab'],['done','Done']],STATUS_K=STATUS.map(x=>x[0]),STATUS_N=Object.fromEntries(STATUS);
function setStatus(j,st){if(!STATUS_K.includes(st)||j.status===st)return;j.status=st;j.statusT=Date.now()}
// moves a job forward (never back) when the app does the step for you
function bumpStatus(st){if(job.example)return;if(STATUS_K.indexOf(job.status||'new')<STATUS_K.indexOf(st)){setStatus(job,st);save();const i=store.jobs.findIndex(e=>e.job.id===job.id);if(i>=0){store.jobs[i].job.status=job.status;store.jobs[i].job.statusT=job.statusT;save()}statusUI()}}
const stBadge=(st,t)=>`<span class="stb st-${st||'new'}">${esc(STATUS_N[st||'new'])}${t?` <small>${esc(new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'}))}</small>`:''}</span>`;
// ---------- site photos ----------
// pictures are kept in IndexedDB (localStorage is too small); the job only lists them. Job files and emails carry the pictures.
const PH={},PH_MAX=12;let phDb=null;
function phOpen(){return phDb||(phDb=new Promise((ok,no)=>{try{const r=indexedDB.open('fieldPrepPhotos',1);r.onupgradeneeded=()=>r.result.createObjectStore('ph');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}}))}
async function phPut(id,v){try{const d=await phOpen();d.transaction('ph','readwrite').objectStore('ph').put(v,id)}catch(e){}}
async function phLoadAll(){try{const d=await phOpen();await new Promise(ok=>{const c=d.transaction('ph').objectStore('ph').openCursor();c.onsuccess=()=>{const r=c.result;if(!r)return ok();PH[r.key]=r.value;r.continue()};c.onerror=ok})}catch(e){}}
// drops pictures no job (saved, open, or in undo) uses any more
async function phGc(){const keep=new Set();const add=j=>{try{(j&&j.photos||[]).forEach(x=>keep.add(x.id))}catch(e){}};add(job);add(store.prevJob);store.jobs.forEach(e=>add(e.job));undoStack.forEach(u=>{try{add(JSON.parse(u))}catch(e){}});
  try{const d=await phOpen(),os=d.transaction('ph','readwrite').objectStore('ph');for(const k of Object.keys(PH))if(!keep.has(k)){os.delete(k);delete PH[k]}}catch(e){}}
function cleanPhotos(a){if(!Array.isArray(a))return [];return a.slice(0,PH_MAX).map(x=>{if(!x||typeof x.id!=='string'||!/^\w{1,20}$/.test(x.id))return null;
  if(typeof x.jpg==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.jpg)&&x.jpg.length<3e6&&!PH[x.id]){PH[x.id]=x.jpg;phPut(x.id,x.jpg)}
  return {id:x.id,cap:String(x.cap||'').slice(0,200),t:+x.t||0}}).filter(Boolean)}
const jobPhotos=()=>(job.photos||[]).filter(x=>PH[x.id]);
function shrink(file){return new Promise(ok=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const k=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',0.7))};im.onerror=()=>{URL.revokeObjectURL(u);ok(null)};im.src=u})}
async function addPhotos(files){if(job.example){say('Examples are look only. Tap Keep as my job first.');return}
  const room=PH_MAX-(job.photos||[]).length;let n=0;if(!job.photos)job.photos=[];pushUndo();
  for(const f of [...files].slice(0,Math.max(0,room))){if(!/^image\//.test(f.type))continue;const d=await shrink(f);if(!d)continue;const id=uid();PH[id]=d;await phPut(id,d);job.photos.push({id,cap:'',t:Date.now()});n++}
  save();renderPhotos();say(n?`Added ${n} photo${n>1?'s':''}.`+(files.length>room?` A job holds ${PH_MAX} photos at most.`:''):files.length>room?`A job holds ${PH_MAX} photos at most.`:'Could not read that picture.')}
function renderPhotos(){const ps=job.photos||[];$('phCount').textContent=ps.length?`(${ps.length})`:'';$('ptJobN').textContent=ps.length?` · ${ps.length} 📷`:'';
  $('phGrid').innerHTML=ps.map((x,i)=>`<div class="phc"><button class="pht" data-phv="${i}" aria-label="View photo ${i+1}">${PH[x.id]?`<img src="${PH[x.id]}" alt="">`:'<span class="hint">missing</span>'}</button><input data-phc="${i}" value="${esc(x.cap)}" placeholder="What is this?" aria-label="Caption for photo ${i+1}"><button class="phx" data-phd="${i}" aria-label="Remove photo ${i+1}">✕</button></div>`).join('')}
function statusUI(){if(!$('jStatus').options.length)$('jStatus').innerHTML=opts(STATUS,'new');$('jStatus').value=job.status||'new';$('jStatus').disabled=!!job.example;$('jsSt').innerHTML=job.example?'':stBadge(job.status)}

const uid=()=>Math.random().toString(36).slice(2,9);
// S and drive up to 30 in, TDC flanges above (common low pressure practice)
function stdEnds(p){return Math.max(p.W||0,p.H||0,p.W1||0,p.H1||0)>30?'tdc':'sd'}
function newPiece(type,from){
  const d=T[type],p={id:uid(),type,label:'',qty:1,gauge:'',note:''};
  d.fields.forEach(([k,,v])=>p[k]=v);
  if(d.ends)p.ends=d.ends==='rect'?'sd':'crimp';
  if(d.split)p.split=d.dsplit;
  if(d.turn)p.turn='0';
  if(d.taps)p.taps=[];
  if(d.cuts)p.cuts=[];
  if(type==='custom'){p.legs=PRESETS.zbar[1].map(x=>x.slice());p.preset=''}
  if(d.init)d.init(p);
  if(from&&d.inherit){const s=outShape(from);if(s)d.inherit(p,s)}
  if(d.ends==='rect')p.ends=stdEnds(p);
  return p;
}
function newJob(){return {id:uid(),name:'',cust:'',site:'',tech:store.job?.tech||'',phone:store.job?.phone||'',gauge:'auto',need:'',notes:'',pieces:[newPiece('rect')],sel:0,air:newAir(),status:'new',photos:[]}}
let job=null;try{job=cleanJob(store.job);job.id=store.job.id||job.id;job.sel=Math.min(store.job.sel||0,job.pieces.length-1)}catch(e){job=newJob()}
store.job=job;
const cur=()=>job.pieces[job.sel]||job.pieces[0];
const pName=(p,i)=>p.label||`${i+1}. ${T[p.type].name}`;
function pGauge(p){const d=T[p.type];if(d.frame)return '';if(p.gauge)return p.gauge;
  if(job.gauge&&job.gauge!=='auto')return job.gauge;const {q,bad}=readPiece(p);return bad.length||!d.gauge?'24 ga galv':d.gauge(q)}

// sanitize a piece coming from a file or old storage
function cleanPiece(x){
  if(!x||!T[x.type])return null;const p=newPiece(x.type),d=T[x.type];
  d.fields.forEach(([k,,v,o])=>{if(o&&o.sel){if(o.sel.some(s=>s[0]===x[k]))p[k]=x[k]}else if(x[k]===null&&o&&o.auto)p[k]=null;else if(x[k]!==null&&x[k]!==''&&x[k]!==undefined&&isFinite(+x[k]))p[k]=+x[k]});
  p.label=String(x.label||'').slice(0,80);p.note=String(x.note||'').slice(0,2000);p.qty=Math.max(1,Math.round(+x.qty)||1);
  p.gauge=GAUGES.includes(x.gauge)?x.gauge:'';if(typeof x.id==='string')p.id=x.id.slice(0,20);
  if(d.ends&&ENDS[d.ends].some(e=>e[0]===x.ends))p.ends=x.ends;
  if(d.split&&d.split.some(s=>s[0]===+x.split))p.split=+x.split;
  if(d.turn&&TURNS.some(t=>t[0]===x.turn))p.turn=x.turn;
  if(typeof x.ins==='string'&&INS.some(i=>i[0]===x.ins&&i[0]))p.ins=x.ins;
  if(d.taps&&Array.isArray(x.taps))p.taps=x.taps.slice(0,20).map(t=>{const n=newTap();for(const k of ['d','w','h','at','off','col'])if(t&&isFinite(+t[k]))n[k]=+t[k];
    if(t&&FACES_R.some(f=>f[0]===t.face))n.face=t.face;if(t&&+t.ang>=30&&+t.ang<90)n.ang=+t.ang;n.thru=t&&+t.thru?1:0;if(t&&['round','rect'].includes(t.shape))n.shape=t.shape;return n});
  if(d.cuts&&Array.isArray(x.cuts))p.cuts=x.cuts.slice(0,60).map(c=>{const n=newCut();for(const k of ['d','w','h','x','y'])if(c&&isFinite(+c[k]))n[k]=+c[k];
    if(c&&CUT_SHAPES.some(s=>s[0]===c.shape))n.shape=c.shape;return n});
  if(x.at&&['x','y','z'].every(k=>isFinite(+x.at[k]))){p.at={x:+x.at.x,y:+x.at.y,z:+x.at.z,r:+x.at.r||0,top:x.at.top?1:0};
    const v3=a=>Array.isArray(a)&&a.length===3&&a.every(n=>isFinite(+n))&&Math.hypot(...a)>0.1?vnorm(a.map(Number)):null;if(v3(x.at.d)&&v3(x.at.u)){p.at.d=v3(x.at.d);p.at.u=v3(x.at.u)}
    const m=x.at.mate;if(m&&typeof m.h==='string'&&['in','out','tap'].includes(m.he)&&['in','out'].includes(m.oe))p.at.mate={h:m.h.slice(0,20),he:m.he,ti:Math.max(0,Math.round(+m.ti)||0),oe:m.oe,spin:((Math.round(+m.spin)||0)%4+4)%4}}
  if(x.type==='custom'&&Array.isArray(x.legs))p.legs=x.legs.slice(0,30).map(l=>[+l[0]||0,+l[1]||0]);
  return p;
}
function cleanJob(x){
  const j=x&&(x.job||x);if(!j||!Array.isArray(j.pieces))throw 0;
  const o=newJob();for(const k of ['name','cust','site','tech','phone','need','notes'])o[k]=String(j[k]||'').slice(0,2000);
  o.gauge=GAUGES.includes(j.gauge)?j.gauge:'auto';
  o.pieces=j.pieces.map(cleanPiece).filter(Boolean);if(!o.pieces.length)throw 0;o.air=cleanAir(j.air);o.sel=0;o.status=STATUS_K.includes(j.status)?j.status:'new';if(j.statusT)o.statusT=+j.statusT||0;o.photos=cleanPhotos(j.photos);if(Array.isArray(j.buy))o.buy=j.buy.slice(0,100).map(b=>({k:String(b.k||'').slice(0,20),n:String(b.n||'').slice(0,120),q:Math.max(0,+b.q||0),c:Math.max(0,+b.c||0)}));if(j.fab&&typeof j.fab==='object'){o.fab={};const ids=new Set(o.pieces.map(p=>p.id));for(const [k,v] of Object.entries(j.fab))if(ids.has(k)&&v>=0&&v<=4)o.fab[k]=v|0}if(typeof j.example==='string'&&/^\w{1,20}$/.test(j.example))o.example=j.example;return o;
}

// ---------- geometry for a piece ----------
const POS=['L','W','H','D','D1','D2','W1','H1','W2','H2','A','drop','sp','Dp','Rc'];
function readPiece(p){
  const d=T[p.type],bad=[],q=Object.assign({},p),hid=d.hide?d.hide(p):[];
  d.fields.forEach(([k,,,o])=>{if(o&&o.sel)return;
    if((q[k]==null||!isFinite(q[k]))&&o&&o.auto){q[k]=NaN;return}
    if(hid.includes(k))return;
    if(!isFinite(q[k])||(!(o&&o.neg)&&q[k]<0)||(POS.includes(k)&&q[k]<=0&&!(p.type==='mount'&&k==='H')))bad.push(k)});
  d.fields.forEach(([k,,,o])=>{if(o&&o.auto&&!isFinite(q[k])){const v=o.auto(q);q[k]=isFinite(v)?v:0}});
  if(d.taps)(q.taps||[]).forEach((t,i)=>{for(const k of ['d','w','h','at','col'])if(!isFinite(t[k])||t[k]<0)bad.push('tap'+i);if(!isFinite(t.off))bad.push('tap'+i)});
  if(d.cuts)(q.cuts||[]).forEach((c,i)=>{for(const k of ['d','w','h','x','y'])if(!isFinite(c[k])||c[k]<0)bad.push('cut'+i)});
  if(p.type==='custom'&&p.legs.some(l=>!isFinite(l[0])||l[0]<=0||!isFinite(l[1])))bad.push('legs');
  return {q,bad};
}
function outShape(p){const {q,bad}=readPiece(p);if(bad.length)return null;const g=T[p.type].geom(q);if(!g.ports)return null;
  const s=Object.assign({},g.ports.out.shape);if(s.w&&(p.turn==='90'||p.turn==='270')){[s.w,s.h]=[s.h,s.w]}return s}
function geomBox(g,xf){
  const pts=[];g.parts.forEach(s=>{if(!s.ghost)pts.push(...s.b,...s.t)});g.plates.forEach(pl=>pl.outline.forEach(([x,y])=>pts.push([x,y,0])));
  g.members.forEach(m=>{const w=STOCK[m.s].a;pts.push(vadd(m.a,[w,w,w]),vsub(m.a,[w,w,w]),vadd(m.b,[w,w,w]),vsub(m.b,[w,w,w]))});
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];pts.forEach(v0=>{const v=xf?xf(v0):v0;for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],v[i]);mx[i]=Math.max(mx[i],v[i])}});
  if(!pts.length){mn=[0,0,0];mx=[0,0,0]}return {mn,mx};
}
// ---------- clash check: parts that run into each other (not at a joint) ----------
// samples every surface about every inch in world space, then looks for samples of two pieces closer than CL_D,
// leaving out contact near a joint the two pieces share (ends, tap collars). Supports touching duct are expected.
const CL_STEP=1,CL_D=0.6;
function clashSamples(g,xf){const pts=[];
  g.parts.forEach(s=>{if(s.ghost)return;const n=s.b.length,m=s.closed?n:n-1;for(let k=0;k<m;k++){const j=(k+1)%n,b0=s.b[k],b1=s.b[j],t0=s.t[k],t1=s.t[j];
    const nu=Math.max(1,Math.ceil(Math.max(vlen(vsub(b1,b0)),vlen(vsub(t1,t0)))/CL_STEP)),nv=Math.max(1,Math.ceil(Math.max(vlen(vsub(t0,b0)),vlen(vsub(t1,b1)))/CL_STEP));
    for(let u=0;u<nu;u++)for(let v=0;v<=nv;v++){const a=u/nu,c=v/nv;pts.push(xf(lerp(lerp(b0,b1,a),lerp(t0,t1,a),c)))}}});
  (g.members||[]).forEach(mb=>{const L=vlen(vsub(mb.b,mb.a)),n=Math.max(1,Math.ceil(L/CL_STEP));for(let k=0;k<=n;k++)pts.push(xf(lerp(mb.a,mb.b,k/n)))});
  return pts}
function clashJoints(g,xf){const J=[];if(g.ports){for(const k of ['in','out'])if(g.ports[k]){const sh=g.ports[k].shape||{};J.push({p:xf(g.ports[k].pos),r:sh.d?sh.d/2:Math.hypot(sh.w||0,sh.h||0)/2})}}
  g.parts.forEach(s=>{if(s.name==='tap collar'){const c=s.t.reduce((a,v)=>vadd(a,vmul(v,1/s.t.length)),[0,0,0]),b=s.b.reduce((a,v)=>vadd(a,vmul(v,1/s.b.length)),[0,0,0]),r=Math.max(...s.t.map(v=>vlen(vsub(v,c))));J.push({p:xf(c),r},{p:xf(b),r})}});return J}
function clashCheck(){const P=[];job.pieces.forEach((p,i)=>{const xf=pickXf[i];if(!xf)return;const {q,bad}=readPiece(p);if(bad.length)return;const g=T[p.type].geom(q);
    const pts=clashSamples(g,xf);let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];pts.forEach(v=>{for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],v[k]);mx[k]=Math.max(mx[k],v[k])}});
    P.push({i,p,pts,J:clashJoints(g,xf),mn,mx,sup:!!T[p.type].frame})});
  const key=(a,b,c)=>a+','+b+','+c,cell=v=>v.map(c=>Math.floor(c/CL_D)),out=[];
  for(let x=0;x<P.length;x++){const A=P[x];const H=new Map();A.pts.forEach(v=>{const c=cell(v),k=key(...c);(H.get(k)||H.set(k,[]).get(k)).push(v)});
    for(let y=x+1;y<P.length;y++){const B=P[y];if(B.mn.some((c,k)=>c>A.mx[k]+CL_D)||B.mx.some((c,k)=>c<A.mn[k]-CL_D))continue;
      const shared=[];A.J.forEach(a=>B.J.forEach(b=>{if(vlen(vsub(a.p,b.p))<2)shared.push({p:lerp(a.p,b.p,.5),r:Math.max(a.r,b.r)+3})}));
      let n=0,at=null;for(const v of B.pts){const c=cell(v);let hit=false;
        for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++)for(let dz=-1;dz<=1&&!hit;dz++){const L=H.get(key(c[0]+dx,c[1]+dy,c[2]+dz));if(L)for(const w of L)if(vlen(vsub(v,w))<CL_D){hit=true;break}}
        if(hit&&!shared.some(s=>vlen(vsub(v,s.p))<s.r)){n++;at=at||v}}
      if(n)out.push({a:A.i,b:B.i,n,at,sup:A.sup||B.sup})}}
  return out}
function pieceGeom(p){
  const g=T[p.type].geom(p);
  const {mn,mx}=geomBox(g);g.off=[-(mn[0]+mx[0])/2,-(mn[1]+mx[1])/2,-mn[2]];g.size=vsub(mx,mn);
  return g;
}

// ---------- runs: duct pieces join outlet to inlet, in list order ----------
function frameOf(pt){const d=vnorm(pt.dir),u=vnorm(pt.up),l=vcross(u,d);return {o:pt.pos,d,l,u}}
const shapeTxt=s=>s.d?fr(s.d)+' rd':`${fr(s.w)} × ${fr(s.h)}`;
function runLayout(){
  const out=[],side=[],msgs=[],fixes=[];let W={o:[0,0,0],d:[1,0,0],l:[0,1,0],u:[0,0,1]},last=null;
  job.pieces.forEach((p,i)=>{
    const {q,bad}=readPiece(p);if(bad.length){out.push(null);return}
    const g=T[p.type].geom(q);
    if(!g.ports){side.push(i);out.push({g});return}
    if(p.at&&p.at.mate){const m=p.at.mate,hi=job.pieces.findIndex(x=>x.id===m.h);
      if(hi>=0&&hi<i&&out[hi]&&out[hi].xf){const J=hostPort(hi,m.he,m.ti,out[hi].xf);if(J){const S=solveJoint(p,J,m.oe,m.spin);Object.assign(p.at,{x:S.o[0],y:S.o[1],z:S.o[2],d:clean3(S.d),u:clean3(S.u)})}}
      const jh=(()=>{const hi=job.pieces.findIndex(x=>x.id===m.h),xf=hi>=0&&hi<i&&out[hi]?out[hi].xf:pickXf[hi];return hi>=0&&xf?hostPort(hi,m.he,m.ti,xf):null})();
      if(jh){const S=solveJoint(p,jh,m.oe,m.spin);if(jointScore(S,jh)>0.07){const ours=Object.assign({},S.shape);if(ours.w&&m.spin%2)[ours.w,ours.h]=[ours.h,ours.w];
        msgs.push({t:`${pName(p,i)}: ${shapeTxt(S.shape)} does not match the ${shapeTxt(jh.shape)} it is mated to.`,fix:fixes.length});
        fixes.push(m.oe==='in'?{i,kind:'matein',up:Object.assign({},jh.shape),down:ours,m:Object.assign({},m)}:{i,kind:'mateout',up:ours,down:Object.assign({},jh.shape),m:Object.assign({},m)})}}}
    if(p.at){const a=p.at,r=(+a.r||0)*D2R,d=a.d||[Math.cos(r),Math.sin(r),0],u=a.u||[0,0,1];W={o:[a.x,a.y,a.z],d,u,l:vcross(u,d)};last=null}
    const F=frameOf(g.ports.in),roll=(+p.turn||0)*D2R,swap=p.turn==='90'||p.turn==='270';
    const loc=r=>{if(roll)r=vrot(r,F.d,roll);return [vdot(r,F.d),vdot(r,F.l),vdot(r,F.u)]};
    const xd=v=>{const c=loc(v);return vadd(vadd(vmul(W.d,c[0]),vmul(W.l,c[1])),vmul(W.u,c[2]))};
    const W0=W,xf=v=>vadd(W0.o,(()=>{const c=loc(vsub(v,F.o));return vadd(vadd(vmul(W0.d,c[0]),vmul(W0.l,c[1])),vmul(W0.u,c[2]))})());
    const si=Object.assign({},g.ports.in.shape),so=Object.assign({},g.ports.out.shape);
    if(swap){if(si.w)[si.w,si.h]=[si.h,si.w];if(so.w)[so.w,so.h]=[so.h,so.w]}
    if(last){const ok=last.d?(si.d&&Math.abs(last.d-si.d)<0.07):(si.w&&Math.abs(last.w-si.w)<0.07&&Math.abs(last.h-si.h)<0.07);
      if(!ok){const k=prevRun(i);msgs.push({t:`${pName(p,i)}: inlet ${shapeTxt(si)} does not match ${shapeTxt(last)} on the piece before it.`,fix:fixes.length});fixes.push({i,kind:'chain',up:Object.assign({},last),down:Object.assign({},si),uh:k>=0?job.pieces[k].id:null})}}
    const xfi=v=>{const r=vsub(v,W0.o),c=[vdot(r,W0.d),vdot(r,W0.l),vdot(r,W0.u)];let q=vadd(vadd(vmul(F.d,c[0]),vmul(F.l,c[1])),vmul(F.u,c[2]));if(roll)q=vrot(q,F.d,-roll);return vadd(q,F.o)};
    out.push({g,xf,xfi});
    const O=g.ports.out;const nd=vnorm(xd(O.dir));let nu=vnorm(xd(O.up));if(p.turn==='180')nu=vmul(nu,-1); // a right turn rolls the elbow over; keep the next piece right side up
    else if(swap)nu=vnorm(vcross(nd,nu)); // the outlet size was swapped above, so un-roll the frame too or the next piece comes out turned 90 deg
    W={o:xf(O.pos),d:nd,u:nu,l:vcross(nu,nd)};last=T[p.type].noOut&&T[p.type].noOut(q)?null:so;
  });
  return {out,side,msgs,fixes};
}

// ---------- 3D ----------
let three=null,showTags=store.tags!==false,showAll=store.view!=='piece',userMoved=false,forceFit=true,fitR=30,fitC=null;
const V=v=>new THREE.Vector3(v[0],v[2],-v[1]);
function initThree(){
  if(!window.THREE){$('loading').textContent='3D view could not load. Everything else still works.';return}
  let ren;try{ren=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})}catch(e){$('loading').textContent='3D view is not available on this device.';return}
  $('loading').remove();const el=$('view');
  ren.setPixelRatio(Math.min(devicePixelRatio,2));el.prepend(ren.domElement);
  const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(35,1,0.5,4000);
  scene.add(new THREE.HemisphereLight(0xffffff,0x6b7c72,0.85));
  const dl=new THREE.DirectionalLight(0xffffff,0.6);dl.position.set(60,120,80);scene.add(dl);
  const ctl=THREE.OrbitControls?new THREE.OrbitControls(cam,ren.domElement):null;
  if(ctl){ctl.enableDamping=true;ctl.addEventListener('start',()=>{userMoved=true})}
  const grid=new THREE.GridHelper(240,20,0x8c9399,0xb9bec3);grid.position.y=-0.02;scene.add(grid);
  const group=new THREE.Group();scene.add(group);
  three={ren,scene,cam,ctl,group,el,grid,tags:[]};initPick();
  const size=()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;ren.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();if(!userMoved)setView('iso')};
  new ResizeObserver(size).observe(el);size();
  (function loop(){requestAnimationFrame(loop);ctl&&ctl.update();ren.render(scene,cam);placeTags()})();
}
function measure(){const b=new THREE.Box3();three.group.children.forEach(o=>{if(o.isMesh&&!o.userData.ghost&&!o.userData.dot)b.expandByObject(o)});
  if(b.isEmpty())return;const sp=b.getBoundingSphere(new THREE.Sphere());fitR=Math.max(sp.radius,6);fitC=sp.center;three.grid.position.y=b.min.y-0.02}
function setView(v){
  if(!three)return;measure();const c=three.cam,t=fitC?fitC.clone():new THREE.Vector3();
  const vf=c.fov*D2R,hf=2*Math.atan(Math.tan(vf/2)*c.aspect),d=fitR/Math.sin(Math.min(vf,hf)/2)*1.12;
  const dir=({iso:[.8,.65,.9],top:[0,1,.001],side:[0,.05,1]})[v]||[.8,.65,.9],n=Math.hypot(...dir);
  c.position.set(t.x+dir[0]/n*d,t.y+dir[1]/n*d,t.z+dir[2]/n*d);c.near=d/100;c.far=d*20;c.updateProjectionMatrix();c.lookAt(t);
  if(three.ctl){three.ctl.target.copy(t);three.ctl.minDistance=fitR*0.3;three.ctl.maxDistance=d*4}
  three.grid.scale.setScalar(Math.max(0.25,fitR/60));
  if(v==='iso')userMoved=false;
}
const MAT={};
function mats(){if(MAT.m)return MAT;
  const sm=(c,m,r,x)=>new THREE.MeshStandardMaterial(Object.assign({color:c,metalness:m,roughness:r,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1},x||{}));
  MAT.m=sm(0xc4c9c6,.55,.45);MAT.sel=sm(0xffb27a,.35,.5);MAT.steel=sm(0x6f7780,.6,.45);MAT.steelSel=sm(0xff8a3d,.4,.5);
  MAT.ghost=sm(0x9fb4c8,.1,.8,{transparent:true,opacity:.25,depthWrite:false});MAT.collar=sm(0xd8dcda,.5,.45);MAT.hole=sm(0x15191c,0,1,{polygonOffsetFactor:-4,polygonOffsetUnits:-4});
  MAT.ok=sm(0x5cc98a,.25,.55);MAT.warn=sm(0xf2b33d,.25,.55);MAT.bad=sm(0xe5484d,.25,.55);
  MAT.e=new THREE.LineBasicMaterial({color:0x2b3a33});MAT.soft=new THREE.LineBasicMaterial({color:0x7d8a84});return MAT}
function stockShape(s){const S=STOCK[s],a=S.a,b=S.b,t=S.t||.1,sh=new THREE.Shape();
  const P=pts=>{sh.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(q=>sh.lineTo(q[0],q[1]));sh.closePath()};
  if(S.k==='rod'){sh.absarc(0,0,a/2,0,Math.PI*2,false);return sh}
  if(S.k==='fb'){P([[-a/2,-b/2],[a/2,-b/2],[a/2,b/2],[-a/2,b/2]]);return sh}
  if(S.k==='ang'){P([[-a/2,-b/2],[a/2,-b/2],[a/2,-b/2+t],[-a/2+t,-b/2+t],[-a/2+t,b/2],[-a/2,b/2]]);return sh}
  if(S.k==='tub'){P([[-a/2,-b/2],[a/2,-b/2],[a/2,b/2],[-a/2,b/2]]);const h=new THREE.Path();h.moveTo(-a/2+t,-b/2+t);h.lineTo(-a/2+t,b/2-t);h.lineTo(a/2-t,b/2-t);h.lineTo(a/2-t,-b/2+t);h.closePath();sh.holes.push(h);return sh}
  if(S.k==='ch'){P([[-a/2,-b/2],[a/2,-b/2],[a/2,-b/2+t],[-a/2+t,-b/2+t],[-a/2+t,b/2-t],[a/2,b/2-t],[a/2,b/2],[-a/2,b/2]]);return sh}
  const l=a*0.25;P([[-a/2,-b/2],[a/2,-b/2],[a/2,-b/2+t],[-a/2+t,-b/2+t],[-a/2+t,b/2-t],[-a/2+t+l,b/2-t],[-a/2+t+l,b/2-2*t],[-a/2+l+2*t,b/2-2*t],[-a/2+l+2*t,b/2],[-a/2,b/2]]);
  return sh; // strut: C with lips
}
function addPiece(g,geo,xf,hl,pi,tint){
  const M=mats(),mat=hl?M.sel:tint&&M[tint]||M.m;
  for(const s of geo.parts){
    const n=s.b.length,pos=[],lines=[],soft=[],m=s.closed?n:n-1,P=v=>V(xf(v));
    for(let i=0;i<m;i++){const j=(i+1)%n,b0=P(s.b[i]),t0=P(s.t[i]),b1=P(s.b[j]),t1=P(s.t[j]);
      if(t0.distanceTo(t1)>1e-6)pos.push(b0,t0,t1);if(b0.distanceTo(b1)>1e-6)pos.push(b0,t1,b1);
      lines.push(b0,b1,t0,t1)}
    for(let i=0;i<n;i++){const isEnd=!s.closed&&(i===0||i===n-1),isSeam=s.closed&&s.seams&&s.seams.includes(i)&&!s.roll;
      if(isEnd||(s.creases&&s.creases.has(i)&&!s.soft)||isSeam)lines.push(P(s.b[i]),P(s.t[i]));
      else if(s.creases&&s.creases.has(i))soft.push(P(s.b[i]),P(s.t[i]))}
    const gg=new THREE.BufferGeometry().setFromPoints(pos);gg.computeVertexNormals();
    const me=new THREE.Mesh(gg,s.ghost?M.ghost:s.name==='tap collar'&&!hl?M.collar:mat);me.userData={ghost:!!s.ghost,pi,tap:s.name==='tap collar'?s.tap:null};g.add(me);
    if(!s.ghost)g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),M.e));
    if(s.name==='tap collar'){ // dark opening so the hole reads as a hole, even with no collar
      const c=s.b.reduce((a,v)=>vadd(a,vmul(v,1/n)),[0,0,0]);let nv=vnorm(s.t.reduce((a,v,i)=>vadd(a,vsub(v,s.b[i])),[0,0,0]));
      if(!isFinite(nv[0]))nv=[0,0,1];const sag=Math.max(0,...s.b.map(v=>vdot(vsub(v,c),nv))),cc=vadd(c,vmul(nv,sag+0.02)),hp=[];
      for(let i=0;i<n;i++){const j=(i+1)%n;hp.push(P(cc),P(vadd(s.b[i],vmul(nv,.02))),P(vadd(s.b[j],vmul(nv,.02))))}
      const hg=new THREE.BufferGeometry().setFromPoints(hp);hg.computeVertexNormals();const hm=new THREE.Mesh(hg,M.hole);hm.userData={pi,tap:s.tap,hole:1};g.add(hm)}
    if(soft.length)g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(soft),M.soft));
  }
  for(const pl of geo.plates){
    const sh=new THREE.Shape(pl.outline.map(([x,y])=>new THREE.Vector2(x,y)));
    pl.holes.forEach(h=>sh.holes.push(new THREE.Path(h.map(([x,y])=>new THREE.Vector2(x,y)))));
    pl.circles.forEach(([cx,cy,r])=>{const h=new THREE.Path();h.absarc(cx,cy,r,0,Math.PI*2,true);sh.holes.push(h)});
    const gg=new THREE.ShapeGeometry(sh,32),a=gg.attributes.position;
    for(let i=0;i<a.count;i++){const v=V(xf([a.getX(i),a.getY(i),0.05]));a.setXYZ(i,v.x,v.y,v.z)}
    gg.computeVertexNormals();const me=new THREE.Mesh(gg,mat);me.userData={pi,plate:1};g.add(me);g.add(new THREE.LineSegments(new THREE.EdgesGeometry(gg),M.e));
  }
  for(const m of geo.members){
    const a=V(xf(m.a)),b=V(xf(m.b)),L=a.distanceTo(b);if(L<1e-4)continue;
    const z=b.clone().sub(a).normalize(),up0=V(vsub(xf(vadd(m.a,m.up)),xf(m.a))).normalize();
    let x=new THREE.Vector3().crossVectors(up0,z);if(x.length()<1e-3)x=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),z);if(x.length()<1e-3)x=new THREE.Vector3(1,0,0);x.normalize();
    const y=new THREE.Vector3().crossVectors(z,x);
    let shape;if(m.cut==='plate'){shape=new THREE.Shape();const h=FOOT.size/2;shape.moveTo(-h,-h);shape.lineTo(h,-h);shape.lineTo(h,h);shape.lineTo(-h,h);shape.closePath()}else shape=stockShape(m.s);
    const gg=new THREE.ExtrudeGeometry(shape,{depth:L,bevelEnabled:false,curveSegments:10});
    gg.applyMatrix4(new THREE.Matrix4().makeBasis(x,y,z).setPosition(a));
    {const me=new THREE.Mesh(gg,hl?M.steelSel:M.steel);me.userData={pi};g.add(me)}g.add(new THREE.LineSegments(new THREE.EdgesGeometry(gg,25),M.e));
  }
}
function clearGroup(){const g=three.group;while(g.children.length){const o=g.children.pop();o.geometry&&o.geometry.dispose()}
  three.tags.forEach(t=>t.el.remove());three.tags=[]}
function tag(txt,v,key){const d=document.createElement('div');d.className='tag';d.textContent=txt;three.el.appendChild(d);three.tags.push({el:d,v,key})}
let runMsgs=[],runFixes=[],pickInv={},pickXf={},airNow={on:false,pc:{},terms:[],msgs:[]};
// a placed part: p.at={x,y,z,r,top} puts its base (or top) center at x,y,z, turned r degrees. Hangers use their own origin (bottom of the duct).
// orientation: at.d (part's own X) and at.u (part's own up); older jobs only have at.r, a turn about vertical
const frameOfAt=a=>{if(a.d&&a.u)return {d:a.d,u:a.u};const r=(+a.r||0)*D2R;return {d:[Math.cos(r),Math.sin(r),0],u:[0,0,1]}};
const clean3=v=>v.map(x=>Math.abs(x)<1e-9?0:Math.round(x*1e9)/1e9);
const sideAnchor=(p,g)=>{const b=geomBox(g);return p.type==='hanger'?[0,0,0]:[(b.mn[0]+b.mx[0])/2,(b.mn[1]+b.mx[1])/2,p.at&&p.at.top?b.mx[2]:b.mn[2]]};
function placeFns(p,g){const a=p.at,anc=sideAnchor(p,g),o=[a.x,a.y,a.z],{d,u}=frameOfAt(a),l=vcross(u,d);
  return {xf:v=>{const r=vsub(v,anc);return vadd(o,vadd(vadd(vmul(d,r[0]),vmul(l,r[1])),vmul(u,r[2])))},xfi:v=>{const r=vsub(v,o);return vadd(anc,[vdot(r,d),vdot(r,l),vdot(r,u)])}}}
const isSide=p=>!RUN_TYPES.includes(p.type);
function build(runOnly){
  if(!three)return;clearGroup();runMsgs=[];pickInv={};pickXf={};
  if(showAll){const {out,side,msgs,fixes}=runLayout();runMsgs=msgs;runFixes=fixes;airNow=airCalc();const AP=airNow.pc;const box={mn:[1e9,1e9,1e9],mx:[-1e9,-1e9,-1e9]};let any=false;
    const grow=b=>{for(let k=0;k<3;k++){box.mn[k]=Math.min(box.mn[k],b.mn[k]);box.mx[k]=Math.max(box.mx[k],b.mx[k])}};
    out.forEach((r,i)=>{if(!r||!r.xf)return;addPiece(three.group,r.g,r.xf,i===job.sel,i,AP[i]&&AP[i].lvl!=='none'?AP[i].lvl:null);pickInv[i]=r.xfi;pickXf[i]=r.xf;any=true;
      const b=geomBox(r.g,r.xf);for(let k=0;k<3;k++){box.mn[k]=Math.min(box.mn[k],b.mn[k]);box.mx[k]=Math.max(box.mx[k],b.mx[k])}
      if(i===job.sel)r.g.tags.forEach(([t,v])=>tag(t,V(r.xf(v))));
      const c=b.mn.map((v,k)=>(v+b.mx[k])/2);tag(`${i+1}`+(job.pieces[i].qty>1?` ×${job.pieces[i].qty}`:'')+(AP[i]?` · ${Math.round(AP[i].cfm)} CFM`:''),V([c[0],c[1],b.mx[2]+2]),1)});
    let x=any?box.mn[0]:0;const y=any?box.mn[1]-12:0,z0=any?box.mn[2]:0;
    if(moveMode&&!isSide(cur()))addSnapDots(out);
    const loose=side.filter(i=>!job.pieces[i].at);
    side.filter(i=>job.pieces[i].at).forEach(i=>{const p=job.pieces[i],g=out[i].g;if(p.type==='hanger')g.parts=g.parts.filter(s=>!s.ghost);
      const f=placeFns(p,g);addPiece(three.group,g,f.xf,i===job.sel,i);pickInv[i]=f.xfi;pickXf[i]=f.xf;if(i===job.sel)g.tags.forEach(([t,v])=>tag(t,V(f.xf(v))));
      const b=geomBox(g,f.xf);tag(`${i+1}`+(p.qty>1?` ×${p.qty}`:''),V([(b.mn[0]+b.mx[0])/2,(b.mn[1]+b.mx[1])/2,b.mx[2]+2]),1)});
    if(!runOnly)loose.forEach(i=>{const g=out[i].g,b=geomBox(g),w=b.mx[0]-b.mn[0];const off=[x-b.mn[0],y-b.mx[1],z0-b.mn[2]];
      addPiece(three.group,g,v=>vadd(v,off),i===job.sel,i);pickInv[i]=v=>vsub(v,off);pickXf[i]=v=>vadd(v,off);tag(`${i+1}`+(job.pieces[i].qty>1?` ×${job.pieces[i].qty}`:''),V([x+w/2,y-(b.mx[1]-b.mn[1])-3,z0]),1);x+=w+8});
  }else{const {q,bad}=readPiece(cur());if(bad.length)return;const g=pieceGeom(q),xf=v=>vadd(v,g.off);addPiece(three.group,g,xf,false,job.sel);pickInv[job.sel]=v=>vsub(v,g.off);
    g.tags.forEach(([t,v])=>tag(t,V(xf(v))))}
}
// green snap dots: open duct ends and hole collars you can mate the picked piece to
function addSnapDots(out){
  const ends=[];out.forEach((r,i)=>{if(!r||!r.xf||!r.g.ports)return;const shut=closedOut(job.pieces[i]);for(const k of ['in','out']){if(k==='out'&&shut)continue;const pt=r.g.ports[k],s=pt.shape;ends.push({i,o:r.xf(pt.pos),rad:Math.max(1.5,(s.d||Math.max(s.w,s.h))*0.18)})}});
  const mat=new THREE.MeshBasicMaterial({color:0x22c55e,depthTest:false,transparent:true,opacity:.9}),geo=new THREE.SphereGeometry(1,20,14);
  const dot=(o,rad,ud)=>{const m=new THREE.Mesh(geo,mat);m.position.copy(V(o));m.scale.setScalar(rad);m.renderOrder=10;m.userData=Object.assign({dot:1},ud);three.group.add(m)};
  ends.forEach(e=>{if(e.i===job.sel)return;if(ends.some(f=>f!==e&&f.i!==e.i&&dist(f.o,e.o)<0.3))return;dot(e.o,e.rad,{pi:e.i})});
  out.forEach((r,i)=>{if(!r||!r.xf||i===job.sel)return;r.g.parts.forEach(s=>{if(s.name!=='tap collar')return;const c=s.t.reduce((a,v)=>vadd(a,vmul(v,1/s.t.length)),[0,0,0]);dot(r.xf(c),1.5,{pi:i,tap:s.tap})})});
}
function placeTags(){
  if(!three)return;const w=three.el.clientWidth,h=three.el.clientHeight;
  for(const t of three.tags){const v=t.v.clone().project(three.cam);
    const vis=showTags&&v.z<1&&Math.abs(v.x)<.97&&Math.abs(v.y)<.97;t.el.style.display=vis?'':'none';
    if(vis){t.el.style.left=((v.x+1)/2*w)+'px';t.el.style.top=((1-v.y)/2*h)+'px'}}
}
function zoom(f){if(!three)return;const c=three.cam,t=three.ctl?three.ctl.target:new THREE.Vector3();
  const d=c.position.clone().sub(t).multiplyScalar(f);if(three.ctl&&(d.length()<three.ctl.minDistance||d.length()>three.ctl.maxDistance))return;userMoved=true;c.position.copy(t).add(d)}
// picture of one piece (or the whole run), for the print and the email
// pictures for the print and the email: set the renderer up once, reuse the picture for pieces that look the same, rebuild the view once at the end
function snapshots(list){
  if(!three)return list.map(()=>null);const {ren,cam,el}=three;
  const keep=[cam.position.clone(),cam.aspect,three.ctl?three.ctl.target.clone():null,userMoved,showAll],cache={},out=[];
  ren.setPixelRatio(1);three.grid.visible=false;
  for(const [p,W,H] of list){
    const key=p==='run'?null:JSON.stringify(Object.assign({},p,{id:'',label:'',qty:0,note:'',at:null,gauge:''}))+W+'x'+H;
    if(key&&cache[key]){out.push(cache[key]);continue}
    clearGroup();
    if(p==='run'){showAll=true;build(true);three.tags.forEach(t=>t.el.remove());three.tags=[]}
    else{const {q,bad}=readPiece(p);if(!bad.length){const g=pieceGeom(q);addPiece(three.group,g,v=>vadd(v,g.off),false)}}
    ren.setSize(W,H,false);cam.aspect=W/H;cam.updateProjectionMatrix();setView(p!=='run'&&p.type==='plate'?'top':'iso');ren.render(three.scene,cam);
    const url=ren.domElement.toDataURL('image/png');if(key)cache[key]=url;out.push(url)}
  three.grid.visible=true;ren.setPixelRatio(Math.min(devicePixelRatio,2));showAll=keep[4];cam.position.copy(keep[0]);cam.aspect=keep[1];if(keep[2]){three.ctl.target.copy(keep[2]);cam.lookAt(keep[2])}userMoved=keep[3];
  const w=el.clientWidth,h=el.clientHeight;if(w&&h){ren.setSize(w,h,false);cam.aspect=w/h}cam.updateProjectionMatrix();
  build();return out;
}
// plain 2D drawing of a flat sheet with dimensions, for the print
function sheetSvg(q){
  const W=q.W,H=q.H,pad=Math.max(W,H)*0.12+2,s=v=>+v.toFixed(3),Y=y=>H-y;
  const g=T.plate.geom(q),pl=g.plates[0],path=pts=>'M'+pts.map(([x,y])=>`${s(x)} ${s(Y(y))}`).join('L')+'Z';
  const fs=Math.max(W,H)/32;let d=`<path d="${path(pl.outline)}" fill="#eef0f2" stroke="#111" stroke-width="${s(fs/8)}"/>`;
  pl.holes.forEach(h=>d+=`<path d="${path(h)}" fill="#fff" stroke="#111" stroke-width="${s(fs/8)}"/>`);
  pl.circles.forEach(([x,y,r])=>d+=`<circle cx="${s(x)}" cy="${s(Y(y))}" r="${s(r)}" fill="#fff" stroke="#111" stroke-width="${s(fs/8)}"/>`);
  (q.cuts||[]).forEach((c,i)=>d+=`<text x="${s(c.x)}" y="${s(Y(c.y)+fs*.35)}" font-size="${s(fs)}" text-anchor="middle" font-weight="700" fill="#c24e0c">${i+1}</text>`);
  d+=`<text x="${s(W/2)}" y="${s(H+pad*.6)}" font-size="${s(fs*1.1)}" text-anchor="middle">${esc(fr(W))}</text><text x="${s(-pad*.5)}" y="${s(H/2)}" font-size="${s(fs*1.1)}" text-anchor="middle" transform="rotate(-90 ${s(-pad*.5)} ${s(H/2)})">${esc(fr(H))}</text>`;
  return `<svg viewBox="${s(-pad)} ${s(-pad*.4)} ${s(W+pad*1.4)} ${s(H+pad*1.2)}" style="width:100%;height:auto;background:#fff;border-radius:8px" role="img" aria-label="Flat sheet drawing">${d}</svg>`;
}


// ---------- touch the model: pick parts, add holes ----------
let holeMode=false,pop=null; // pop: {pi,kind:'tap'|'cut',i}
const toModel=v=>[v.x,-v.z,v.y];
function initPick(){
  const el=three.ren.domElement,rc=new THREE.Raycaster(),m=new THREE.Vector2();let down=null;
  el.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
  el.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>8){down=null;return}down=null;
    const b=el.getBoundingClientRect();m.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);
    rc.setFromCamera(m,three.cam);
    if(moveMode){const dh=rc.intersectObjects(three.group.children.filter(o=>o.userData.dot))[0];
      if(dh){const u=dh.object.userData;placeAt(toModel(dh.object.position),[0,0,1],u.pi,u.tap);return}
      const hit=rc.intersectObjects(three.group.children.filter(o=>o.isMesh&&!o.userData.ghost&&!o.userData.dot&&o.userData.pi!=null&&o.userData.pi!==job.sel))[0];
      if(hit){const nn=hit.face?hit.face.normal.clone():new THREE.Vector3(0,1,0);if(nn.dot(rc.ray.direction)>0)nn.negate();placeAt(toModel(hit.point),toModel(nn),hit.object.userData.pi,hit.object.userData.tap)}
      else{const gp=new THREE.Vector3();if(rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-three.grid.position.y),gp))placeAt(toModel(gp),[0,0,1],null);else say('Tap a part or the floor grid.')}
      return}const hit=rc.intersectObjects(three.group.children.filter(o=>o.isMesh&&!o.userData.ghost&&!o.userData.dot&&o.userData.pi!=null))[0];
    onPick(hit)});
}
function onPick(hit){
  if(!hit){if(holeMode)say('Tap right on the duct, pipe or sheet.');else closePop();return}
  const u=hit.object.userData,pi=u.pi,inv=pickInv[pi];if(pi==null||!job.pieces[pi])return;
  const pt=inv?inv(toModel(hit.point)):null;
  if(holeMode&&pt){addHoleAt(pi,pt);return}
  if(u.tap!=null){if(job.sel!==pi)selectKeep(pi);openPop(pi,'tap',u.tap);return}
  const p=job.pieces[pi];
  if(p.type==='plate'&&pt){const i=(p.cuts||[]).findIndex(c=>Math.hypot(c.x-pt[0],c.y-pt[1])<=Math.max(c.d||0,c.w||0,c.h||0)/2+0.75);if(i>=0){if(job.sel!==pi)selectKeep(pi);openPop(pi,'cut',i);return}}
  closePop();if(job.sel!==pi)selectKeep(pi);
}
function selectKeep(i){job.sel=i;renderEditor();update();phTab('edit')}
let sayT=0;function say(t){const h=$('hint');h.textContent=t;h.classList.add('on');clearTimeout(sayT);sayT=setTimeout(()=>{h.classList.remove('on');h.textContent=holeMode?'Tap a surface to put a hole there':'Drag to spin · pinch to zoom · tap a part to pick it'},3500)}
function setHoleMode(on){holeMode=on;$('holeBtn').setAttribute('aria-pressed',on);$('view').classList.toggle('holing',on);
  $('hint').textContent=on?'Tap a surface to put a hole there':'Drag to spin · pinch to zoom · tap a part to pick it';if(on)closePop()}
const HOLE_TYPES=['rect','plenum','trans','pipe','wye','offset','plate','rabox','fbase'];
// ---------- move a part into place in the assembly ----------
let moveMode=false;
const HINT0='Drag to spin · pinch to zoom · tap a part to pick it';
function setMoveMode(on){
  if(on){
    if(holeMode)setHoleMode(false);closePop();if(!showAll){showAll=true;store.view='run';$('allBtn').setAttribute('aria-pressed',true);update()}}
  moveMode=on;$('moveBtn').setAttribute('aria-pressed',on);$('view').classList.toggle('holing',on);
  const p=cur(),n=pName(p,job.sel);$('placeBar').hidden=!on;
  $('placeTxt').textContent=p.type==='hanger'?`Where does ${n} go? Tap the duct to hang it.`:isSide(p)?`Where does ${n} go? Tap a spot on a duct, another part or the floor.`
    :`Where does ${n} go? Tap a green dot to snap it onto that end or hole.`+(p.at||job.sel===0?'':' Right now it is on the end of the piece before it.');
  $('placeKeep').textContent=isSide(p)&&!p.at?'Leave it aside':'Keep it here';build();
  $('hint').textContent=on?(cur().type==='hanger'?'Tap the duct to hang it there':isSide(cur())?'Tap where it goes: a duct, another part or the floor':'Tap a duct end or a hole to mate to it, or tap where this run starts'):HINT0}
const s16=v=>Math.round(v*16)/16;
function placeAt(P,nrm,hostPi,tapIx){
  const p=cur(),host=hostPi!=null?job.pieces[hostPi]:null;let r=p.at?+p.at.r||0:0;
  const dirAt=l=>{const xf=pickXf[hostPi];const d=vsub(xf(vadd(l,[1,0,0])),xf(l));return Math.abs(d[2])>0.7?null:Math.round(Math.atan2(d[1],d[0])/D2R)};
  if(!isSide(p)){ // a duct piece starts its own run (a branch, or a second line of duct)
    if(hostPi===job.sel)return;
    const g0=T[p.type].geom(readPiece(p).q),sh=g0.ports.in.shape,half=sh.d?sh.d/2:sh.h/2;
    if(host&&tapIx!=null&&pickXf[hostPi]&&hostPort(hostPi,'tap',tapIx,pickXf[hostPi])){mateTo(p,hostPi,'tap',tapIx);return}
    if(host&&!isSide(host)&&tapIx==null&&mateEnd(p,host,hostPi,P))return;
    if(host&&!isSide(host)&&pickXf[hostPi]){const a=dirAt(pickInv[hostPi](P));if(a!=null)r=a}
    const up=T[p.type].upright,o=up?P:vadd(P,vmul(nrm,half));pushUndo();p.at={x:s16(o[0]),y:s16(o[1]),z:s16(o[2]),r,top:0};
    if(up){p.at.d=[0,0,1];p.at.u=[-Math.cos(r*D2R),-Math.sin(r*D2R),0].map(v=>Math.round(v*1e9)/1e9)}
    setMoveMode(false);renderEditor();update();say('This piece now starts its own run. The pieces after it follow it.');return}
  if(p.type==='hanger'){
    if(!host||!['rect','pipe','wye'].includes(host.type)||!pickXf[hostPi]){say('Tap a straight duct or round pipe to hang it on.');return}
    const {q}=readPiece(host),l=pickInv[hostPi](P),hh=host.type==='rect'?q.H/2:q.D/2,ang=dirAt([l[0],0,0]);
    if(ang==null){say('That duct runs straight up. Hangers go on level duct.');return}
    pushUndo();const base=pickXf[hostPi]([l[0],0,-hh]);
    if(host.type==='rect'){p.W=q.W;p.H=q.H}else{p.W=q.D;p.H=q.D}
    p.at={x:s16(base[0]),y:s16(base[1]),z:s16(base[2]),r:ang,top:0};
  }else{
    if(host&&!isSide(host)&&pickXf[hostPi]){const a=dirAt(pickInv[hostPi](P));if(a!=null)r=a}
    pushUndo();const keep=p.at&&p.at.d&&Math.abs(p.at.u[2]-1)>1e-6?{d:p.at.d,u:p.at.u}:{};p.at=Object.assign({x:s16(P[0]),y:s16(P[1]),z:s16(P[2]),r,top:nrm[2]<-0.5?1:0},keep);
  }
  setMoveMode(false);renderEditor();update();
  say(p.type==='hanger'?`Hung on ${pName(host,hostPi)}. Sized ${fr(p.W)} × ${fr(p.H)}.`:p.at.top?'Placed under it. Turn it or nudge it with the numbers.':'Placed. Turn it or nudge it with the numbers.')}
// ---------- rotate ----------
const prevRun=j=>{for(let k=j-1;k>=0;k--)if(!isSide(job.pieces[k]))return k;return -1};
function rotatePart(kind){
  if(['align','spin','flip'].includes(kind)){jointAction(kind);return}
  const i=job.sel,p=cur();let t=p,i0=i,whole=false;if(p.at&&p.at.mate)delete p.at.mate;
  if(!isSide(p)&&!p.at){
    if(kind==='roll'&&T[p.type].turn){pushUndo();const order=['0','90','180','270'],v=order[(order.indexOf(p.turn||'0')+1)%4],vert=x=>x==='90'||x==='270';
      if(p.type==='elbow'&&vert(v)!==vert(p.turn||'0'))[p.W,p.H]=[p.H,p.W];p.turn=v;renderEditor();update();say(`Elbow now turns ${TURNS.find(x=>x[0]===v)[1].toLowerCase()}.`);return}
    let j=i;while(!job.pieces[j].at){const k=prevRun(j);if(k<0)break;j=k}t=job.pieces[j];i0=j;whole=true}
  pushUndo();
  if(!t.at){if(isSide(t)){const g=T[t.type].geom(readPiece(t).q),w=pickXf[i0]?pickXf[i0](sideAnchor(t,g)):[0,0,0];t.at={x:s16(w[0]),y:s16(w[1]),z:s16(w[2]),r:0,top:0}}
    else t.at={x:0,y:0,z:0,r:0,top:0}}
  const a=t.at,F=frameOfAt(a),l=vcross(F.u,F.d),ax=kind==='tip'?l:kind==='roll'?F.d:[0,0,1],ang=(kind==='turnR'?-90:90)*D2R;
  a.d=clean3(vrot(F.d,ax,ang));a.u=clean3(vrot(F.u,ax,ang));a.r=Math.round(Math.atan2(a.d[1],a.d[0])/D2R);
  renderEditor();update();if(whole)say(i0===i?'Turned this run.':`Turned the whole run, from ${pName(t,i0)}.`)}
function openRot(){closePop();pop={pi:job.sel,kind:'rot',i:0};renderPop()}
// ---------- mate a duct piece onto another piece's open end ----------
function mateEnd(p,host,hostPi,P){
  const hg=T[host.type].geom(readPiece(host).q);if(!hg.ports||!pickXf[hostPi])return false;
  const l=pickInv[hostPi](P),sz=s=>s.d||Math.max(s.w,s.h),dIn=dist(l,hg.ports.in.pos),dOut=dist(l,hg.ports.out.pos),he=dOut<=dIn?'out':'in',pt=hg.ports[he];
  if(Math.min(dIn,dOut)>sz(pt.shape)*0.6+3)return false;mateTo(p,hostPi,he);return true}
// ---------- joints: at.mate={h:host id, he:'in'|'out'|'tap', ti, oe: our end 'in'|'out', spin:0-3} ----------
function hostPort(hi,he,ti,xf){const host=job.pieces[hi];if(!host||!xf)return null;const hg=T[host.type].geom(readPiece(host).q);
  if(he==='tap'){const c=hg.parts.find(s=>s.name==='tap collar'&&s.tap===ti),tp=(host.taps||[])[ti];if(!c||!tp)return null;const avg=a=>a.reduce((m,v)=>vadd(m,vmul(v,1/a.length)),[0,0,0]),cb=avg(c.b),ct=avg(c.t),o=xf(ct),d=vnorm(vsub(o,xf(cb)));
    let u=vnorm(vsub(xf(vadd(cb,[1,0,0])),xf(cb)));u=vnorm(vsub(u,vmul(d,vdot(u,d))));return {o,d,u,shape:tp.shape==='rect'&&!isPipe(host.type)?{w:tp.h,h:tp.w}:{d:tp.d},flow:'out'}}
  if(!hg.ports)return null;const pt=hg.ports[he],o=xf(pt.pos);return {o,d:vnorm(vsub(xf(vadd(pt.pos,pt.dir)),o)),u:vnorm(vsub(xf(vadd(pt.pos,pt.up)),o)),shape:pt.shape,flow:he}}
function solveJoint(p,J,oe,spin){
  const g0=T[p.type].geom(readPiece(p).q),F=frameOf(g0.ports.in),roll=(+p.turn||0)*D2R,loc=r=>{if(roll)r=vrot(r,F.d,roll);return [vdot(r,F.d),vdot(r,F.l),vdot(r,F.u)]};
  const M=g0.ports[oe],c=loc(vsub(M.pos,F.o)),dM=vnorm(loc(M.dir)),uM=vnorm(loc(M.up)),lM=vcross(uM,dM);
  const sg=(oe==='in')!==(J.flow==='in')?1:-1,d2=vmul(J.d,sg),u2=vrot(J.u,J.d,(spin||0)*Math.PI/2),l2=vcross(u2,d2);
  const Rm=v=>{const k=[vdot(v,dM),vdot(v,lM),vdot(v,uM)];return vadd(vadd(vmul(d2,k[0]),vmul(l2,k[1])),vmul(u2,k[2]))};
  const d=Rm([1,0,0]),u=Rm([0,0,1]);return {o:vsub(J.o,Rm(c)),d,u,shape:M.shape,uW:u2}}
function jointScore(S,J){const a=S.shape,b=J.shape;if(!!a.d!==!!b.d)return 50;if(a.d)return Math.abs(a.d-b.d);const al=Math.abs(vdot(S.uW,J.u))>0.5,[w,h]=al?[a.w,a.h]:[a.h,a.w];return Math.abs(w-b.w)+Math.abs(h-b.h)}
function jointHost(p){const m=p.at&&p.at.mate;if(!m)return null;const hi=job.pieces.findIndex(x=>x.id===m.h);if(hi<0||!pickXf[hi])return null;const J=hostPort(hi,m.he,m.ti,pickXf[hi]);return J?{m,hi,J}:null}
function setJoint(p,m,J){const S=solveJoint(p,J,m.oe,m.spin);p.at={x:s16(S.o[0]),y:s16(S.o[1]),z:s16(S.o[2]),r:Math.round(Math.atan2(S.d[1],S.d[0])/D2R),top:0,d:clean3(S.d),u:clean3(S.u),mate:m};return S}
// pick the end and spin that make the openings line up; size the piece to match when it can
function bestJoint(p,m,J,anyEnd){let best=null;for(const oe of anyEnd?[m.oe,m.oe==='in'?'out':'in']:[m.oe])for(let sp=0;sp<4;sp++){const S=solveJoint(p,J,oe,sp),sc=jointScore(S,J)+(oe===m.oe?0:0.01)+sp*0.0001+(1-S.u[2])*0.002;if(!best||sc<best.sc)best={oe,sp,sc}}m.oe=best.oe;m.spin=best.sp;return best.sc}
function uprightSpin(p,m,J){let b=0,bv=-1;for(let sp=0;sp<4;sp++){const v=solveJoint(p,J,m.oe,sp).u[2]-sp*1e-4;if(v>bv){bv=v;b=sp}}return b}
function fitJoint(p,m,J){if(m.oe!=='in'||!T[p.type].inherit)return;const s=Object.assign({},J.shape);if(s.w&&m.spin%2)[s.w,s.h]=[s.h,s.w];T[p.type].inherit(p,s)}
function mateTo(p,hi,he,ti){const host=job.pieces[hi],J=hostPort(hi,he,ti,pickXf[hi]);if(!J)return;pushUndo();
  const m={h:host.id,he,ti:ti||0,oe:T[p.type].noOut||he!=='in'?'in':'out',spin:0};if(bestJoint(p,m,J,false)>0.07){m.spin=uprightSpin(p,m,J);fitJoint(p,m,J)}setJoint(p,m,J);
  setMoveMode(false);renderEditor();update();openRot();
  const off=jointScore(solveJoint(p,J,m.oe,m.spin),J)>0.07;
  say((he==='tap'?`Branched off tap ${(ti||0)+1} on ${pName(host,hi)}.`:`Mated to the ${he==='out'?'outlet':'inlet'} of ${pName(host,hi)}.`)+(off?' Sizes differ: see the standard fix under the part.':' Spin or flip it if it faces wrong.'))}
function jointAction(kind){const p=cur(),i=job.sel,jh=jointHost(p);
  if(!jh){if(kind!=='align')return;if(isSide(p)||p.at){say('Mate it to a duct end or hole first.');return}const k=prevRun(i);if(k<0){say('This is the first piece. Nothing to line up with yet.');return}
    const pq=job.pieces[k],pg=T[pq.type].geom(readPiece(pq).q),vert=t=>t==='90'||t==='270',so=Object.assign({},pg.ports.out.shape);if(vert(pq.turn)&&so.w)[so.w,so.h]=[so.h,so.w];if(vert(p.turn)&&so.w)[so.w,so.h]=[so.h,so.w];
    if(!T[p.type].inherit){say('This part sizes itself. Check its sizes by hand.');return}pushUndo();T[p.type].inherit(p,so);renderEditor();update();say(`Sized to match the outlet of ${pName(pq,k)}.`);return}
  const {m,J}=jh;pushUndo();
  if(kind==='spin'){m.spin=(m.spin+1)%4;setJoint(p,m,J);say(`Spun ${m.spin*90}° on the joint.`)}
  else if(kind==='flip'){m.oe=m.oe==='in'?'out':'in';bestJoint(p,m,J,false);setJoint(p,m,J);say(`Flipped. Its ${m.oe==='in'?'inlet':'outlet'} is on the joint now.`)}
  else{const sc=bestJoint(p,m,J,true);if(sc>0.07){m.spin=uprightSpin(p,m,J);fitJoint(p,m,J)}setJoint(p,m,J);const sc2=jointScore(solveJoint(p,J,m.oe,m.spin),J);say(sc2<=0.07?'Openings lined up and matched.':'Lined up as close as it goes. The sizes differ: see the standard fix under the part.')}
  renderEditor();update()}
// ---------- recommend the standard adapter between two openings ----------
function adapterFor(up,down){
  if(!up||!down)return null;const sz=s=>s.d?fr(s.d)+' rd':`${fr(s.w)} × ${fr(s.h)}`;
  if(up.w&&down.w)return {type:'trans',fwd:true,set:{W1:up.w,H1:up.h,W2:down.w,H2:down.h,flat:'center',L:null},label:`${sz(up)} to ${sz(down)} transition`,why:'A transition, sized at 30° max taper.'};
  if(up.d&&down.d)return {type:'reducer',fwd:true,set:{D1:up.d,D2:down.d,ecc:'con',L:null},label:`${sz(up)} to ${sz(down)} ${up.d>down.d?'reducer':'increaser'}`,why:'A concentric reducer, sized at 30° max taper.'};
  if(up.w&&down.d)return {type:'s2r',fwd:true,set:{W:up.w,H:up.h,D:down.d,L:null},label:`${sz(up)} square to ${sz(down)}`,why:'A square to round, sized at 30° max taper.'};
  return {type:'s2r',fwd:false,set:{W:down.w,H:down.h,D:up.d,L:null},label:`${sz(up)} round to ${sz(down)} square`,why:'A square to round turned around, sized at 30° max taper.'};
}
function applyFix(k){
  const f=runFixes[k];if(!f)return;const a=adapterFor(f.up,f.down),p=job.pieces[f.i];if(!a||!p)return;pushUndo();
  const ad=newPiece(a.type);Object.assign(ad,a.set);if(T[a.type].ends==='rect')ad.ends=stdEnds(ad);
  if(f.kind==='chain'&&a.fwd){job.pieces.splice(f.i,0,ad)}
  else if(f.kind==='chain'){ad.at={x:0,y:0,z:0,r:0,top:0,mate:{h:f.uh,he:'out',ti:0,oe:'out',spin:0}};p.at={x:0,y:0,z:0,r:0,top:0,mate:{h:ad.id,he:'in',ti:0,oe:'in',spin:0}};job.pieces.splice(f.i,0,ad)}
  else if(f.kind==='matein'){ad.at={x:0,y:0,z:0,r:0,top:0,mate:{h:f.m.h,he:f.m.he,ti:f.m.ti,oe:a.fwd?'in':'out',spin:0}};p.at.mate={h:ad.id,he:a.fwd?'out':'in',ti:0,oe:'in',spin:f.m.spin%2};job.pieces.splice(f.i,0,ad)}
  else{ad.at={x:0,y:0,z:0,r:0,top:0,mate:{h:f.m.h,he:f.m.he,ti:f.m.ti,oe:a.fwd?'out':'in',spin:0}};p.at.mate={h:ad.id,he:a.fwd?'in':'out',ti:0,oe:'out',spin:f.m.spin%2};job.pieces.splice(f.i,0,ad)}
  job.sel=f.i+1;renderEditor();update();resolveJoints();say(`Added ${a.label}.`)}
// joints whose host comes later in the list are not live; settle them after a change
function resolveJoints(){for(let n=0;n<3;n++){let moved=false;job.pieces.forEach(p=>{const jh=jointHost(p);if(!jh)return;const b=[p.at.x,p.at.y,p.at.z].join();setJoint(p,jh.m,jh.J);if([p.at.x,p.at.y,p.at.z].join()!==b)moved=true});update();if(!moved)break}}
function renderPlace(){
  const p=cur(),a=p.at,A=k=>`data-at="${k}"`;$('placeBox').hidden=false;
  if(!isSide(p)&&!a){$('placeBox').innerHTML=`<label>Place in the assembly</label><p class="hint">${job.sel?'Joined to the end of the piece before it.':'Starts the first run.'} To start a separate run, mate it to another duct end or a hole, or start a second line, tap <b>Move / mate</b>.</p><div class="btns"><button id="atMove">Move / mate</button><button id="atRot">Rotate / align</button></div>`;return}
  $('placeBox').innerHTML=`<label>Place in the assembly</label>`+(a?
    `<div class="row">${inp('at_x',A('x'),'Along (X)',a.x,'text')}${inp('at_y',A('y'),'Across (Y)',a.y,'text')}</div>
     <div class="row">${inp('at_z',A('z'),'Height (Z)',a.z,'text')}<div></div></div>
     <div class="btns"><button id="atMove" class="pri">Move / mate</button><button id="atRot">Rotate / align</button><button id="atClear">${isSide(p)?'Set aside':'Join to the piece before'}</button></div>`
   :`<p class="hint">Sits off to the side for now. Tap <b>Move / mate</b>, then tap where it goes${p.type==='hanger'?' on the duct':''}.</p><div class="btns"><button id="atMove" class="pri">Move / mate</button><button id="atRot">Rotate / align</button></div>`)}
function addHoleAt(pi,pt){
  const p=job.pieces[pi];
  if(!HOLE_TYPES.includes(p.type)){say('Holes go on straight duct, plenums, transitions, round pipe and flat sheets. Pick one of those.');return}
  const {q,bad}=readPiece(p);if(bad.length){say('Fix that piece\'s sizes first.');return}
  pushUndo();
  if(p.type==='plate'){const c=newCut(q);c.x=Math.round(pt[0]*16)/16;c.y=Math.round(pt[1]*16)/16;p.cuts.push(c);finishHole(pi,'cut',p.cuts.length-1);return}
  const t=newTap();t.at=Math.round(Math.max(0,Math.min(q.L,pt[0]))*16)/16;
  if(isPipe(p.type)){const R=q.D/2;let th=Math.atan2(pt[2],pt[1])/D2R;if(th<0)th+=360;
    const near=Object.entries(FACE_ANG).map(([f,a])=>[f,a,Math.abs(((th-a+540)%360)-180)]).sort((x,y)=>x[2]-y[2])[0];
    t.face=near[0];t.off=Math.round(R*Math.sin((near[1]-th)*D2R)*16)/16;t.d=Math.max(3,Math.min(6,Math.floor(q.D*0.6)));
  }else{const g=T[p.type].geom(q),b=g.parts[0].b,tt=g.parts[0].t,s=Math.max(0,Math.min(1,pt[0]/q.L));let best=null;
    for(const [f,fi] of Object.entries(FACE_IX)){const P1=lerp(b[fi],tt[fi],s),P2=lerp(b[(fi+1)%4],tt[(fi+1)%4],s),mid=lerp(P1,P2,.5),ac=vnorm(vsub(P2,P1));
      const n=vnorm(vcross(vsub(lerp(tt[fi],tt[(fi+1)%4],.5),lerp(b[fi],b[(fi+1)%4],.5)),ac)),dd=Math.abs(vdot(vsub(pt,mid),n));
      if(!best||dd<best.dd)best={f,dd,off:vdot(vsub(mid,pt),ac),w:dist(P1,P2)}}
    t.face=best.f;t.off=Math.round(best.off*16)/16;t.d=Math.max(3,Math.min(6,Math.floor(best.w-2)));t.w=Math.max(4,Math.min(10,Math.floor(best.w-2)));t.h=Math.max(3,Math.min(6,Math.floor(best.w/2)));const lim=Math.max(0,best.w/2-0.5-(t.shape==='rect'?t.h:t.d)/2);t.off=Math.max(-lim,Math.min(lim,t.off))}
  p.taps.push(t);finishHole(pi,'tap',p.taps.length-1);
}
function finishHole(pi,kind,i){setHoleMode(false);job.sel=pi;renderEditor();update();openPop(pi,kind,i);say('Hole added. Set its size, or drag it with the numbers.')}
function openPop(pi,kind,i){pop={pi,kind,i};renderPop()}
function closePop(){pop=null;$('pop').hidden=true}
function renderPop(){
  if(!pop)return;
  if(pop.kind==='rot'){const p=job.pieces[pop.pi];if(!p||pop.pi!==job.sel){closePop();return}const elb=!isSide(p)&&!p.at&&T[p.type].turn;
    $('pop').innerHTML=`<div class="sh"><b>Rotate / align ${esc(pName(p,pop.pi))}</b><button id="popX">Done</button></div>
      ${!isSide(p)?`<div class="rgrid jgrid"><button data-rot="align" class="pri">✓ Align openings</button>${p.at&&p.at.mate?`<button data-rot="spin">⟳ Spin on joint</button><button data-rot="flip">⇄ Flip ends</button>`:''}</div>`:''}
      <div class="rgrid"><button data-rot="turnL">⟲ Turn left</button><button data-rot="turnR">⟳ Turn right</button><button data-rot="tip">⤒ Tip 90°</button><button data-rot="roll">↻ ${elb?'Point elbow':'Roll 90°'}</button></div>
      <p class="hint">${!isSide(p)&&!p.at?(elb?'Point elbow swings it left, up, right or down. ':'')+'Turn and tip move the whole run this piece is on.':'Each tap turns it 90°.'}</p>`;$('pop').hidden=false;return}const p=job.pieces[pop.pi],x=pop.kind==='tap'?(p.taps||[])[pop.i]:(p.cuts||[])[pop.i];if(!x){closePop();return}
  const a=k=>`data-pk="${k}"`,rd=isPipe(p.type);let h;
  if(pop.kind==='tap'){h=`<div class="sh"><b>Tap ${pop.i+1} · ${esc((T[p.type].faces||FACES_R).find(f=>f[0]===x.face)[1])}</b><button id="popX">Done</button></div><div class="shf">`+
    (rd?'':`<div style="grid-column:1/-1"><label for="pp_shape">Shape</label><select id="pp_shape" ${a('shape')}>${opts([['round','Round'],['rect','Rectangular']],x.shape)}</select></div>`)+
    (x.shape==='round'||rd?inp('pp_d',a('d'),'Diameter',x.d):inp('pp_w',a('w'),'Along the run',x.w)+inp('pp_h',a('h'),'Across',x.h))+
    inp('pp_col',a('col'),'Collar',x.col)+(x.shape==='round'||rd?'<div></div>':'')+`<div style="grid-column:1/-1"><label for="pp_thru">Cut</label><select id="pp_thru" ${a('thru')}>${opts(THRU,String(x.thru?1:0))}</select></div>`+inp('pp_at',a('at'),'Center from inlet',x.at)+inp('pp_off',a('off'),'Off center',x.off,'text')+'</div>'}
  else{h=`<div class="sh"><b>Cutout ${pop.i+1}</b><button id="popX">Done</button></div><div class="shf"><div style="grid-column:1/-1"><label for="pp_shape">Shape</label><select id="pp_shape" ${a('shape')}>${opts(CUT_SHAPES,x.shape)}</select></div>`+
    (x.shape==='round'?inp('pp_d',a('d'),'Diameter',x.d)+'<div></div>':inp('pp_w',a('w'),x.shape==='slot'?'Slot length':'Width',x.w)+inp('pp_h',a('h'),x.shape==='slot'?'Slot width':'Height',x.h))+
    inp('pp_x',a('x'),'From left edge',x.x)+inp('pp_y',a('y'),'Up from bottom',x.y)+'</div>'}
  $('pop').innerHTML=h+`<div class="btns"><button id="popDel">Delete hole</button></div>`;$('pop').hidden=false;
}
function popInput(e){const k=e.target.dataset.pk;if(!k||!pop)return;const p=job.pieces[pop.pi],x=pop.kind==='tap'?p.taps[pop.i]:p.cuts[pop.i];
  if(k==='shape'){x.shape=e.target.value;renderPop()}else if(k==='thru')x.thru=+e.target.value;else x[k]=parse(e.target.value);
  if(pop.kind==='tap')renderTaps();else renderCuts();update()}
// undo: a short history of the job
const undoStack=[];
function pushUndo(){undoStack.push(JSON.stringify(job));if(undoStack.length>40)undoStack.shift();$('undoBtn').disabled=false}
function undo(){const s=undoStack.pop();if(!s)return;try{const j=cleanJob(JSON.parse(s)),o=JSON.parse(s);j.id=o.id;j.sel=Math.min(o.sel||0,j.pieces.length-1);closePop();loadJob(j);say('Undone.')}catch(e){}$('undoBtn').disabled=!undoStack.length}
// ---------- end caps and plenums, the easy way ----------
function capEnd(i,k){const host=job.pieces[i];if(!host)return;
  if(!pickXf[i]){showAll=true;store.view='run';update()}const J=pickXf[i]?hostPort(i,k,0,pickXf[i]):null;if(!J){say('Fix that piece\'s sizes first.');return}
  pushUndo();const c=newPiece('cap');T.cap.inherit(c,Object.assign({},J.shape));if(host.ends==='tdc'&&!J.shape.d)c.style='tdc';
  const m={h:host.id,he:k,ti:0,oe:'in',spin:0};bestJoint(c,m,J,false);setJoint(c,m,J);
  if(job.air&&job.air.ends)delete job.air.ends[host.id+':'+k];
  const at=k==='out'?i+1:job.pieces.length;job.pieces.splice(at,0,c);job.sel=at;renderEditor();update();
  say(`Capped the ${k==='out'?'outlet':'inlet'} of ${pName(host,i)}: ${c.shape==='round'?fr(c.D)+' dia':fr(c.W)+' × '+fr(c.H)} ${c.style==='tdc'&&c.shape!=='round'?'TDC blank-off':'end cap'}.`)}
const capHtml=i=>{const e=openEnds(i);if(!e.length)return '';const p=job.pieces[i];
  return `<label>Open ${e.length>1?'ends':'end'}</label><p class="hint">${e.length>1?'Both ends are open.':`The ${e[0]==='out'?'outlet':'inlet'} is open.`} If the duct stops here, close it with an end cap sized to match.</p><div class="btns">${e.map(k=>`<button class="pri" data-capend="${k}">Cap the ${k==='out'?'outlet':'inlet'}</button>`).join('')}</div>`};
// a plenum goes on the unit, first in the list, and the first run hooks onto its takeoff
function addPlenum(){pushUndo();const p=newPiece('plenum');p.at={x:0,y:0,z:0,r:0,top:0,d:[0,0,1],u:[-1,0,0]};
  const k=job.pieces.findIndex(x=>RUN_TYPES.includes(x.type)),r0=k>=0?job.pieces[k]:null;
  const hook=r0&&!(r0.at&&r0.at.mate)&&!['plenum','cap'].includes(r0.type)&&!readPiece(r0).bad.length;
  if(hook){const g=T[r0.type].geom(readPiece(r0).q),s=Object.assign({},g.ports.in.shape),t=p.taps[0];if(s.w&&(r0.turn==='90'||r0.turn==='270'))[s.w,s.h]=[s.h,s.w];
    if(s.d){t.shape='round';t.d=s.d}else{t.shape='rect';t.w=s.h;t.h=s.w}
    const across=s.d||s.w,along=s.d||s.h;if(across>p.W-2)p.W=Math.ceil(across+4);p.L=Math.max(24,Math.ceil(along+8));t.at=p.L-along/2-2;
    if(job.air&&job.air.src===r0.id)job.air.src='';
    r0.at={x:0,y:0,z:0,r:0,top:0,mate:{h:p.id,he:'tap',ti:0,oe:'in',spin:0}}}
  else if(job.pieces.length){const xs=Object.values(pickXf).length?job.pieces.map((q,i)=>pickXf[i]?pickXf[i]([0,0,0])[0]:0):[0];p.at.x=Math.min(...xs)-p.W-24}
  job.pieces.unshift(p);$('addDlg').close();job.sel=0;renderEditor();update();
  if(hook){const J=pickXf[0]?hostPort(0,'tap',0,pickXf[0]):null;if(J){const m=r0.at.mate;bestJoint(r0,m,J,false);setJoint(r0,m,J)}renderEditor();update();resolveJoints()}
  say(hook?`Plenum added on the unit, with ${pName(r0,k+1)} hooked to its takeoff. Set the unit's opening size. Undo if you did not want that.`:'Plenum added. Set the unit opening size, then add the trunk.')}
// add-part picker
const BLURB={frack:'Duct section with a filter slot, channels and cover',rabox:'Box behind a return grille with a collar to the duct',fbase:'Box under the furnace: side return, filter slot',offset:'Moves the duct over or up around a beam',boot:'Floor or ceiling register boot with a round collar',wye:'Round branch at 45° (wye) or 90° (tee)',damper:'Balancing damper, round or rectangular',door:'Access door and frame, flat cut parts',rect:'Rectangular duct, W × H × length',plenum:'Box on the furnace or unit: closed top, trunk takeoff',cap:'Closes the end of a duct or pipe, sized to match',trans:'Rectangle to rectangle, with offsets',elbow:'Rectangular radius elbow, any angle',s2r:'Rectangle to round',pipe:'Round pipe',relbow:'Gored round elbow',reducer:'Round to smaller round',union:'Couplings, draw bands, flex, TDC and S and drive joints',
  plate:'Flat sheet, place round, square and slot cutouts',custom:'Flashing, caps, Z-bars from legs and bends',stand:'Legs, top frame, bracing, foot plates',bracket:'Wall arms with braces, shelf rails',mount:'Rails and cross members, legs optional',hanger:'Trapeze or strap, rod size and spacing',member:'One piece of angle, tube, channel, strut, bar or rod'};
function openAdd(){
  $('addTabs').innerHTML=GROUPS.map((g,i)=>`<button data-g="${i}" aria-pressed="${i===addG}">${esc(GSHORT[g]||g)}</button>`).join('');
  $('addGrid').dataset.g=addG;
  $('addTabs').insertAdjacentHTML('beforeend',`<button data-g="${GROUPS.length}" aria-pressed="${addG===GROUPS.length}">★ Favorites</button>`);
  $('addGrid').innerHTML=GROUPS.map((g,i)=>`<section data-gi="${i}"><h3>${esc(g)}</h3><div class="tgrid">${TYPES.filter(k=>T[k].grp===g).map(k=>`<button data-add="${k}"><b>${esc(T[k].name)}</b><small>${esc(BLURB[k]||'')}</small></button>`).join('')}</div></section>`).join('')+favSection();
  if(!$('addDlg').open)$('addDlg').showModal()}
let addG=0;const GSHORT={'Duct':'Duct','Fittings and unions':'Fittings','Flat and bent':'Flat / bent','Racks, stands and hangers':'Racks & hangers'};
// phone: one panel section at a time (Parts / Edit part / Job info) instead of one long scroll
const phone=()=>matchMedia('(max-width:860px)').matches;
function phTab(t){$('side').dataset.tab=t;document.querySelectorAll('.ptabs [data-pt]').forEach(b=>b.setAttribute('aria-selected',b.dataset.pt===t));if(t==='job')$('jobDet').open=true}
// ---------- favorites: saved parts or whole setups, dropped into any job ----------
if(!Array.isArray(store.favs))store.favs=[];
function favSection(){const F=store.favs,c=cur();
  return `<section data-gi="${GROUPS.length}"><h3>★ Favorites</h3><p class="hint">Your saved parts and setups. Tap one to add it after the part you have picked.</p><div class="tgrid">${F.map((f,i)=>`<div class="favc"><button data-fav="${i}"><b>${esc(f.name)}</b><small>${f.pieces.length===1?esc(T[f.pieces[0].type].name):f.pieces.length+' parts'}</small></button><button class="favx" data-favdel="${i}" aria-label="Delete favorite ${esc(f.name)}">✕</button></div>`).join('')||'<p class="hint">None yet.</p>'}</div>
  <div class="btns"><button data-favsave="one"${c?'':' disabled'}>★ Save picked part${c?`: ${esc(pName(c,job.sel))}`:''}</button><button data-favsave="all">★ Save the whole job as a setup</button></div></section>`}
function saveFav(kind){const ps=kind==='one'?[cur()]:job.pieces;if(!ps[0])return;const def=kind==='one'?pName(ps[0],job.sel):(job.name||'My setup');
  const name=(prompt('Name this favorite',def)||'').trim();if(!name)return;
  const keep=new Set(ps.map(p=>p.id)),cp=JSON.parse(JSON.stringify(ps)).map(p=>{if(p.at&&p.at.mate&&!keep.has(p.at.mate.h))delete p.at.mate;if(kind==='one')delete p.at;return p});
  store.favs.unshift({id:uid(),name:name.slice(0,60),pieces:cp});save();openAdd();say(`Saved "${name}" to Favorites.`)}
function addFav(i){const f=store.favs[i];if(!f)return;pushUndo();const map={};
  const ps=JSON.parse(JSON.stringify(f.pieces)).map(p=>{const n=uid();map[p.id]=n;p.id=n;return p});
  ps.forEach(p=>{if(p.at&&p.at.mate){if(map[p.at.mate.h])p.at.mate.h=map[p.at.mate.h];else delete p.at.mate}});
  const clean=ps.map(cleanPiece).filter(Boolean);if(!clean.length)return;clean.forEach((p,k)=>p.id=ps[k].id);
  job.pieces.splice(job.sel+1,0,...clean);$('addDlg').close();select(job.sel+1);forceFit=true;update();
  say(clean.length>1?`Added ${f.name} (${clean.length} parts). Use Move / mate to put it in place.`:`Added ${f.name}.`)}
function addPart(type){if(type==='plenum'){addPlenum();return}pushUndo();const p=newPiece(type,cur());if(type==='fbase')p.at={x:0,y:0,z:-60,r:0,top:0,d:[0,0,1],u:[-1,0,0]};job.pieces.splice(job.sel+1,0,p);$('addDlg').close();select(job.sel+1);
  if(three&&job.pieces.length>1)setMoveMode(true);else say(`Added ${T[type].name}.`)}
function step(n){
  if(n==='1')openAdd();
  else if(n==='2'){if(job.pieces.length<2&&!isSide(cur())){say('Add a second part first, then snap it on.');openAdd()}else setMoveMode(true)}
  else if(n==='3'){showTags=true;store.tags=true;$('tagBtn').setAttribute('aria-pressed',true);$('tagBtn').textContent='Labels on';if(!showAll){showAll=true;store.view='run';$('allBtn').setAttribute('aria-pressed',true)}update();say('Checking for clashes…');setTimeout(()=>{const c=clashCheck().filter(x=>!x.sup);if(c.length){const names=c.slice(0,3).map(x=>`${x.a+1} and ${x.b+1}`).join(', ');select(c[0].a);say(`Clash: parts ${names}${c.length>3?` and ${c.length-3} more`:''} run into each other. Move one of them.`)}else say('No clashes found. Tap any part to see its sizes on the model. Every size is on the quote sheet too.')},40)}
  else if(n==='4')location.hash='#print'}
function removePart(){if(job.pieces.length<2){say('A job needs at least one part.');return}pushUndo();const n=pName(cur(),job.sel);job.pieces.splice(job.sel,1);closePop();select(Math.max(0,job.sel-1));say(`Removed ${n}. Tap Undo to bring it back.`)}

// ---------- editor UI ----------
function opts(list,v){return list.map(([k,l])=>`<option value="${esc(k)}"${String(k)===String(v)?' selected':''}>${esc(l)}</option>`).join('')}
function typeOpts(){return GROUPS.map(g=>`<optgroup label="${esc(g)}">${TYPES.filter(k=>T[k].grp===g).map(k=>`<option value="${k}">${esc(T[k].name)}</option>`).join('')}</optgroup>`).join('')}
function summary(p){const {q,bad}=readPiece(p);if(bad.length)return T[p.type].name;const d=T[p.type].dims(q)[0];return d?d[1]:T[p.type].name}
function renderList(){
  $('plist').innerHTML=job.pieces.map((p,i)=>`<li><button data-i="${i}" aria-current="${i===job.sel}"><span>${esc(pName(p,i))}</span><small>${esc(summary(p))} · ×${p.qty}</small></button></li>`).join('');
  $('jobTitle').textContent=job.name||'untitled';stripUI();
}
function renderEditor(){
  const p=cur(),d=T[p.type];
  $('edT').textContent=`${job.sel+1}. ${d.name}`;$('pLabel').value=p.label;$('pQty').value=p.qty;$('pNote').value=p.note||'';
  $('gaugeBox').hidden=!!d.frame;
  $('endsBox').hidden=!d.ends;if(d.ends)$('pEnds').innerHTML=opts(ENDS[d.ends],p.ends);
  $('splitBox').hidden=!d.split;if(d.split)$('pSplit').innerHTML=opts(d.split,p.split);
  $('turnBox').hidden=!d.turn;if(d.turn)$('pTurn').innerHTML=opts(TURNS,p.turn);
  $('insBox').hidden=!insOk(p);if(insOk(p))$('pIns').innerHTML=opts(INS,p.ins||'');
  $('fields').innerHTML=fieldRows(d.fields.filter(f=>!(f[3]&&f[3].adv)),p);
  const adv=d.fields.filter(f=>f[3]&&f[3].adv);$('advBox').hidden=!adv.length&&!d.split&&!d.ends;$('advFields').innerHTML=fieldRows(adv,p);
  $('profEd').hidden=p.type!=='custom';if(p.type==='custom')renderProf();
  $('tapBox').hidden=!d.taps;if(d.taps)renderTaps();
  $('cutBox').hidden=!d.cuts;if(d.cuts)renderCuts();
  renderPlace();{const ch=capHtml(job.sel);if(ch)$('placeBox').insertAdjacentHTML('beforeend',ch)}
  $('delBtn').disabled=job.pieces.length<2;$('upBtn').disabled=job.sel===0;$('dnBtn').disabled=job.sel===job.pieces.length-1;
  refreshAuto();
}
function refreshAuto(){
  const p=cur(),d=T[p.type],{q}=readPiece(p),hid=d.hide?d.hide(p):[];
  d.fields.forEach(([k,,,o])=>{const el=$('f_'+k);if(!el)return;el.closest('.fw').hidden=hid.includes(k);if(o&&o.auto)el.placeholder='Standard: '+fr(q[k])});
  if(!d.frame)$('pGauge').innerHTML=`<option value="">${job.gauge==='auto'?'Standard ('+esc(pGauge(Object.assign({},p,{gauge:''})))+')':'Job default ('+esc(job.gauge)+')'}</option>`+opts(GAUGES.map(g=>[g,g]),p.gauge);
}
function fieldRows(fs,p){
  const one=([k,l,,o])=>`<div class="fw"><label for="f_${k}">${esc(l)}</label>${o&&o.sel?`<select id="f_${k}" data-k="${k}">${opts(o.sel,p[k])}</select>`:`<input id="f_${k}" data-k="${k}" inputmode="${o&&o.neg?'text':'decimal'}" value="${p[k]==null||!isFinite(p[k])?'':esc(fr(p[k]))}">`}${o&&o.hint?`<p class="hint">${esc(o.hint)}</p>`:''}</div>`;
  let h='',i=0;
  while(i<fs.length){const a=fs[i],b=fs[i+1];
    if(b&&!(a[3]&&a[3].hint)&&!(b[3]&&b[3].hint)){h+=`<div class="row">${one(a)}${one(b)}</div>`;i+=2}else{h+=one(a);i++}}
  return h;
}
function renderProf(){
  const p=cur();
  $('profEd').innerHTML=`<div class="phead"><span>#</span><span>Leg length</span><span>Then bend °</span><span></span></div>`+
    p.legs.map((l,i)=>`<div class="prow"><span>${i+1}</span><input data-leg="${i}" data-j="0" inputmode="decimal" aria-label="Leg ${i+1} length" value="${esc(fr(l[0]))}">`+
      (i<p.legs.length-1?`<input data-leg="${i}" data-j="1" inputmode="text" aria-label="Bend after leg ${i+1}" value="${esc(fr(l[1]))}">`:'<span class="hint">end</span>')+
      `<button data-rm="${i}" aria-label="Remove leg ${i+1}">✕</button></div>`).join('')+
    `<div class="btns"><button id="legAdd">Add leg</button></div><p class="hint">Bends: + turns up, − turns down. 90 is a square bend, 180 is a hem. Legs are outside sizes.</p>`;
}
const inp=(id,attrs,label,v,mode='decimal')=>`<div><label for="${id}">${label}</label><input id="${id}" ${attrs} inputmode="${mode}" value="${esc(fr(v))}"></div>`;
function renderTaps(){
  const p=cur(),rd=isPipe(p.type);
  $('tapList').innerHTML=(p.taps||[]).map((t,i)=>{const a=k=>`data-tap="${i}" data-tk="${k}"`;return `<fieldset class="tap"><legend>Tap ${i+1}</legend>
    <div class="row"><div><label for="tp${i}face">Face</label><select id="tp${i}face" ${a('face')}>${opts(T[p.type].faces||FACES_R,t.face)}</select></div>
    ${rd?'<div></div>':`<div><label for="tp${i}shape">Shape</label><select id="tp${i}shape" ${a('shape')}>${opts([['round','Round'],['rect','Rectangular']],t.shape)}</select></div>`}</div>
    ${t.shape==='round'||rd?`<div class="row">${inp(`tp${i}d`,a('d'),'Diameter',t.d)}${inp(`tp${i}col`,a('col'),'Collar',t.col)}</div>`
      :`<div class="row">${inp(`tp${i}w`,a('w'),'Along the run',t.w)}${inp(`tp${i}h`,a('h'),'Across',t.h)}</div><div class="row">${inp(`tp${i}col`,a('col'),'Collar',t.col)}<div></div></div>`}
    ${rd?`<div class="row"><div><label for="tp${i}ang">Branch angle</label><select id="tp${i}ang" ${a('ang')}>${opts([['90','90° (tee, straight out)'],['45','45° (wye)']],String(t.ang&&t.ang<90?45:90))}</select></div><div><label for="tp${i}thru">Cut</label><select id="tp${i}thru" ${a('thru')}>${opts(THRU,String(t.thru?1:0))}</select></div></div>`
    :`<div><label for="tp${i}thru">Cut</label><select id="tp${i}thru" ${a('thru')}>${opts(THRU,String(t.thru?1:0))}</select></div>`}
    <div class="row">${inp(`tp${i}at`,a('at'),'Center from inlet end',t.at)}${inp(`tp${i}off`,a('off'),'Off center',t.off,'text')}</div>
    <button data-tapdel="${i}">Remove tap ${i+1}</button></fieldset>`}).join('');
}
function renderCuts(){
  const p=cur();
  $('cutList').innerHTML=(p.cuts||[]).map((c,i)=>{const a=k=>`data-cut="${i}" data-ck="${k}"`;return `<fieldset class="tap"><legend>Cutout ${i+1}</legend>
    <label for="ct${i}shape">Shape</label><select id="ct${i}shape" ${a('shape')}>${opts(CUT_SHAPES,c.shape)}</select>
    ${c.shape==='round'?`<div class="row">${inp(`ct${i}d`,a('d'),'Diameter',c.d)}<div></div></div>`:`<div class="row">${inp(`ct${i}w`,a('w'),c.shape==='slot'?'Slot length':'Width',c.w)}${inp(`ct${i}h`,a('h'),c.shape==='slot'?'Slot width':'Height',c.h)}</div>`}
    <div class="row">${inp(`ct${i}x`,a('x'),'Center from left edge',c.x)}${inp(`ct${i}y`,a('y'),'Center up from bottom',c.y)}</div>
    <div class="btns"><button data-cutc="${i}">Center it</button><button data-cutdup="${i}">Copy</button><button data-cutdel="${i}">Remove</button></div></fieldset>`}).join('');
}
function update(){
  const p=cur(),{bad}=readPiece(p);
  document.querySelectorAll('#ed [data-k]').forEach(i=>i.style.borderColor=bad.includes(i.dataset.k)?'var(--warn)':'');
  document.querySelectorAll('#tapList fieldset').forEach((f,i)=>f.style.borderColor=bad.includes('tap'+i)?'var(--warn)':'');
  document.querySelectorAll('#cutList fieldset').forEach((f,i)=>f.style.borderColor=bad.includes('cut'+i)?'var(--warn)':'');
  save();renderList();refreshAuto();build();if(pop&&!$('pop').contains(document.activeElement))renderPop();
  let w=bad.length?['Fix the boxes outlined in red.']:T[p.type].geom(readPiece(p).q).warn;
  if(T[p.type].ends==='rect'&&!bad.length&&p.ends==='sd'&&stdEnds(p)==='tdc')w=w.concat([{t:'Over 30 in: TDC flanged joints are the standard here, not S and drive.',ends:1}]);
  if(showAll)w=w.concat(runMsgs);
  $('pwarn').innerHTML=w.map(x=>{if(typeof x==='string')return `<p class="warn">${esc(x)}</p>`;if(x.ends)return `<p class="warn">${esc(x.t)} <button class="pri" data-ends="tdc">Use TDC</button></p>`;const f=runFixes[x.fix],a=f&&adapterFor(f.up,f.down);
    return `<p class="warn">${esc(x.t)}${a?`<br><b>Standard fix:</b> ${esc(a.why)} <button class="pri" data-fix="${x.fix}">Add ${esc(a.label)}</button>`:''}</p>`}).join('');
  fixBarUI();airBarUI();{const oe=showAll&&!bad.length?openEnds(job.sel):[];$('capBtn').hidden=!oe.length;$('capBtn').dataset.end=oe.includes('out')?'out':oe[0]||''}
  const ao=showAll&&airNow.on&&!bad.length?airNow.pc[job.sel]:null;
  const airH=ao?`<p class="airln a-${ao.lvl}"><b>Airflow:</b> ${esc(airLine(ao))}${ao.lvl==='ok'?' · OK':''}</p>${ao.why?`<p class="${ao.lvl==='ok'?'hint':'warn'}">${esc(ao.why)}${ao.fix?` <button class="pri" data-airfix="${job.sel}">Change to ${esc(shapeTxt(ao.fix))}</button>`:''}</p>`:''}`:'';
  if($('pAir').innerHTML!==airH)$('pAir').innerHTML=airH; // keep the button in place so a tap right after typing still lands
  if(forceFit||!userMoved)setView(p.type==='plate'&&!showAll?'top':'iso');forceFit=false;
}
function select(i){job.sel=i;forceFit=!showAll;renderEditor();update();phTab('edit')}
// adapter recommendations shown right in the 3D view, so they can't be missed
let fixAt=0,fixHide='';
function fixBarUI(){const L=runMsgs.filter(x=>typeof x==='object'&&x.fix!=null&&runFixes[x.fix]&&adapterFor(runFixes[x.fix].up,runFixes[x.fix].down));
  const key=L.map(x=>x.t).join('|'),bar=$('fixBar');if(!L.length||key===fixHide){bar.hidden=true;return}
  fixAt=fixAt%L.length;const x=L[fixAt],f=runFixes[x.fix],a=adapterFor(f.up,f.down);
  bar.innerHTML=`<p><b>Openings don't match${L.length>1?` (${fixAt+1} of ${L.length})`:''}.</b> ${esc(x.t)} ${esc(a.why)}</p><div class="fb"><button class="pri" data-fix="${x.fix}">Add ${esc(a.label)}</button>${L.length>1?'<button class="sec" data-fnext>Next</button>':''}<button class="sec" data-fshow="${f.i}">Show me</button><button class="sec" data-fhide>Not now</button></div>`;
  bar.dataset.key=key;bar.hidden=false}

// airflow bar across the top of the 3D view, and the unit / outlets card
let airAt=0;
function airBarUI(){const bar=$('airBar'),runs=job.pieces.filter(p=>RUN_TYPES.includes(p.type)).length;
  const show=showAll&&runs>=1&&(airOn()||runs>=2);bar.hidden=!show;$('view').classList.toggle('hasAir',show);if(!show)return;
  const A=job.air;bar.classList.toggle('off',!airOn());
  if(!airOn()){bar.innerHTML=`<span><b>Airflow</b>Enter the unit's CFM to check every duct size</span><span class="ab"><button class="pri" data-air="open">Add airflow</button></span>`;airH();return}
  const c=airCount(airNow),probs=c.warn+c.bad;
  bar.innerHTML=`<span><b>Airflow</b>${Math.round(A.cfm)} CFM ${esc(A.kind)}</span><span class="lg"><span><i class="a-ok"></i>${c.ok}<em> OK</em></span><span><i class="a-warn"></i>${c.warn}<em> check</em></span><span><i class="a-bad"></i>${c.bad}<em> too fast</em></span>${airNow.st&&airNow.st.asp!=null?`<span class="st ${airNow.st.dp>airNow.st.asp+0.005?'a-badt':airNow.st.dp>airNow.st.asp*0.85?'a-warnt':''}">Static ${airNow.st.dp.toFixed(2)} / ${airNow.st.asp.toFixed(2)}<em> in.</em></span>`:''}</span>`+
    `<span class="ab">${probs?`<button data-air="next">Next<em> problem</em></button>`:''}<button class="pri" data-air="open"><em>Unit and outlets</em><span class="ph">Edit unit</span></button></span>`;airH()}
const airH=()=>requestAnimationFrame(()=>$('view').style.setProperty('--airH',$('airBar').offsetHeight+'px'));
function airNext(){const L=Object.entries(airNow.pc).filter(([,o])=>o.lvl==='bad').concat(Object.entries(airNow.pc).filter(([,o])=>o.lvl==='warn'));if(!L.length)return;
  airAt=airAt%L.length;const [i,o]=L[airAt++];select(+i);say(`${pName(job.pieces[i],+i)}: ${o.why}`)}
function airSrcOpts(){const A=job.air,rows=[['','Automatic (first duct piece)']];job.pieces.forEach((p,i)=>{if(RUN_TYPES.includes(p.type))rows.push([p.id,pName(p,i)])});return opts(rows,A.src)}
function openAir(){const A=job.air;
  $('airForm').innerHTML=`<div class="row"><div><label for="a_cfm">Unit CFM (rated airflow)</label><input id="a_cfm" data-a="cfm" inputmode="decimal" placeholder="e.g. 1200" value="${A.cfm?esc(String(A.cfm)):''}"></div>
    <div><label for="a_tons">Or pick tons</label><select id="a_tons" data-a="tons">${opts([['','Tons (400 CFM each)'],...TONS.map(t=>[t,t+' ton'])],A.tons)}</select></div></div>
    <div class="row"><div><label for="a_esp">Available static (in. w.c.)</label><input id="a_esp" data-a="esp" inputmode="decimal" placeholder="e.g. 0.50" value="${A.esp!=null?esc(String(A.esp)):''}"></div>
    <div><label for="a_unit">Unit (make, model)</label><input id="a_unit" data-a="unit" placeholder="e.g. Gas furnace, 3 ton" value="${esc(A.unit)}"></div></div>
    <div class="row"><div><label for="a_sys">Job type</label><select id="a_sys" data-a="sys">${opts([['res','Residential'],['com','Commercial']],A.sys)}</select></div>
    <div><label for="a_kind">This run is</label><select id="a_kind" data-a="kind">${opts([['supply','Supply'],['return','Return']],A.kind)}</select></div></div>
    <label for="a_src">Piece on the unit (where the air starts)</label><select id="a_src" data-a="src">${airSrcOpts()}</select>
    <label class="chk"><input type="checkbox" id="a_ca" data-a="ca"${A.ca?' checked':''}> Job is in California (Title 24 checks)</label>
    <details class="more"${A.tel||A.loss!=null?' open':''}><summary>Friction rate (Manual D)</summary>
    <p class="hint">Manual D sets the friction rate from the unit: (unit static − coil, filter, grille and damper losses) × 100 ÷ total effective length of the longest run. Enter the unit static above and the losses here; the app measures the effective length from the model (duct plus fittings) unless you type one. Otherwise the typed rate below is used.</p>
    <div class="row"><div><label for="a_loss">Coil, filter, grilles, dampers (in. w.c.)</label><input id="a_loss" data-a="loss" inputmode="decimal" placeholder="from the spec sheets" value="${A.loss!=null?esc(String(A.loss)):''}"></div>
    <div><label for="a_tel">Total effective length (ft)</label><input id="a_tel" data-a="tel" inputmode="decimal" placeholder="blank = measured from the model" value="${A.tel?esc(String(A.tel)):''}"></div></div>
    <label for="a_fr">Typed friction rate (in. w.c. per 100 ft)</label><input id="a_fr" data-a="fr" inputmode="decimal" value="${esc(String(A.fr))}">
    <p class="hint" id="a_rate"></p></details>
    <details class="more"><summary>Speed limits and sources</summary><div id="airLim"></div></details>`;
  airDlgRefresh(true);if(!$('airDlg').open)$('airDlg').showModal();if(!A.cfm)setTimeout(()=>$('a_cfm').focus(),50)}
function airDlgRefresh(rebuild){const R=airCalc(),A=job.air,L=AIR_LIM[A.sys];
  if($('a_rate')){const RT=airRate(A,R.st&&R.st.tel);$('a_rate').textContent=RT.from==='unit'?`Design friction rate from the unit: ${RT.r.toFixed(3)} in. per 100 ft (${Math.round(RT.tel)} ft effective length${RT.auto?', measured from the model':''}).`:'Using the typed rate. 0.08 is a common starting point; Manual D warns that a fixed 0.10 tends to undersize ducts.'}
  if($('airLim'))$('airLim').innerHTML=`<table class="airtbl"><thead><tr><th>${A.sys==='res'?'Residential':'Commercial'}</th><th class="c">Target FPM</th><th class="c">Max FPM</th></tr></thead><tbody>${[['supplyT','Supply trunk'],['supplyB','Supply branch'],['returnT','Return trunk'],['returnB','Return branch']].map(([k,n])=>`<tr><td>${n}</td><td class="c">${L[k].t}</td><td class="c">${L[k].m}</td></tr>`).join('')}</tbody></table><p class="hint">${A.sys==='res'?'Max: ACCA Manual D (supply 900, return 700), required by IRC M1601.1 and IMC 603.2. Targets are usual design practice, not code.':'IMC 603.2 sizes commercial duct by the ASHRAE Fundamentals Handbook. Low velocity systems run up to 2000 FPM; mains 1000 to 1500, branches 500 to 600 are typical.'} No code sets a minimum speed, so under ${L.low} FPM only suggests a smaller size.</p>`;
  if(!R.on){$('airTerms').innerHTML='<p class="hint">Enter the unit CFM or pick tons first.</p>';$('airSum').innerHTML='';return}
  if(rebuild||$('airTerms').querySelectorAll('[data-end]').length!==R.terms.length||$('airTerms').querySelectorAll('[data-open]').length!==R.caps.length){
    $('airTerms').innerHTML=`<div class="aterm h"><span>Opening</span><span>CFM</span><span style="text-align:right">FPM</span><span>Closed</span></div>`+
      R.terms.map(t=>`<div class="aterm"><span>${esc(t.label)}<small>${esc(shapeTxt(t.s))}${t.k==='in'||t.k==='out'?` <button class="capb" data-addcap="${esc(t.key)}">+ End cap</button>`:''}</small></span><input type="text" inputmode="decimal" data-end="${esc(t.key)}" aria-label="CFM for ${esc(t.label)}" value="${t.ov!=null?esc(String(t.ov)):''}" placeholder="${Math.round(t.cfm)}"><span class="fpm a-${t.lvl}" data-fpm="${esc(t.key)}">${Math.round(t.v)}</span><label><input type="checkbox" data-cap="${esc(t.key)}"> Closed</label></div>`).join('')+
      R.caps.map(t=>`<div class="aterm cap"><span>${esc(t.label)}<small>${esc(shapeTxt(t.s))}</small></span><span>closed</span><span></span><label><input type="checkbox" data-open="${esc(t.key)}" checked> Closed</label></div>`).join('')}
  else R.terms.forEach(t=>{const i=$('airTerms').querySelector(`[data-end="${t.key}"]`),f=$('airTerms').querySelector(`[data-fpm="${t.key}"]`);if(i)i.placeholder=Math.round(t.cfm);if(f){f.textContent=Math.round(t.v);f.className='fpm a-'+t.lvl}});
  const c=airCount(R);
  $('airSum').innerHTML=`<p><b>${R.terms.length} open outlet${R.terms.length===1?'':'s'} · ${Math.round(R.total)} of ${Math.round(A.cfm)} CFM.</b> Duct pieces: <span class="airdot a-ok"></span>${c.ok} OK · <span class="airdot a-warn"></span>${c.warn} check · <span class="airdot a-bad"></span>${c.bad} too fast.</p>`+(R.st?`<p>${esc(airStaticLine(R))}</p>`:'')+R.msgs.map(m=>`<p class="warn">${esc(m)}</p>`).join('')}
function airInput(e){const t=e.target,A=job.air;
  if(t.dataset.a){const k=t.dataset.a;
    if(k==='cfm'){const v=parse(t.value);A.cfm=isFinite(v)&&v>0?v:null}
    else if(k==='ca')A.ca=t.checked
    else if(k==='tel'){const v=parse(t.value);A.tel=isFinite(v)&&v>0?v:null}
    else if(k==='loss'){const v=parse(t.value);A.loss=isFinite(v)&&v>=0&&t.value.trim()!==''?v:null}
    else if(k==='tons'){A.tons=t.value;if(t.value){A.cfm=Math.round(+t.value*400);$('a_cfm').value=A.cfm}}
    else if(k==='esp'){const v=parse(t.value);A.esp=isFinite(v)&&v>=0?v:null}
    else if(k==='fr'){const v=parse(t.value);if(isFinite(v)&&v>0)A.fr=v}
    else A[k]=k==='unit'?t.value.slice(0,120):t.value;
    update();airDlgRefresh(k==='src'||k==='cfm'||k==='tons');if(k==='sys')openAir();return}
  if(t.dataset.end){const v=parse(t.value);if(t.value.trim()===''||!isFinite(v)||v<0)A.ends[t.dataset.end]='open';else A.ends[t.dataset.end]=v;update();airDlgRefresh(false);return}
  if(t.dataset.cap){A.ends[t.dataset.cap]='cap';update();airDlgRefresh(true);return}
  if(t.dataset.open){A.ends[t.dataset.open]='open';update();airDlgRefresh(true)}}
function airFix(i){const p=job.pieces[i],o=airNow.pc[i];if(!p||!o||!o.fix)return;pushUndo();const t=o.fix;
  if(t.d){if('D' in p)p.D=t.d}else{p.W=t.w;p.H=t.h}
  if(p.type==='union'){if(t.d&&!T.union.isRound(p))p.style='slip';if(t.w&&T.union.isRound(p))p.style='tdc'}
  renderEditor();update();say(`Changed to ${shapeTxt(t)}. If the pieces around it now differ, the app offers the adapter.`)}

// ---------- print sheet ----------
const endName=p=>{const d=T[p.type];return d.ends?ENDS[d.ends].find(e=>e[0]===p.ends)?.[1]:''};
const splitName=p=>{const d=T[p.type];return d.split?d.split.find(s=>s[0]===p.split)?.[1]:''};
function memberRows(g,qty){
  const m={};g.members.filter(x=>x.cut!=='plate').forEach(x=>{const k=x.s+'|'+x.name+'|'+fr(x.len)+'|'+x.cut;(m[k]=m[k]||{s:x.s,name:x.name,len:x.len,cut:x.cut,n:0}).n++});
  return Object.values(m).map(r=>Object.assign(r,{n:r.n*qty}));
}
function pieceRows(p){
  const {q}=readPiece(p),d=T[p.type],r=[...d.dims(q),['Qty',String(p.qty)]];
  if(!d.frame)r.push(['Gauge',pGauge(p)+(p.gauge||job.gauge!=='auto'?'':' (standard)')]);
  if(endName(p))r.push(['Ends',endName(p)]);if(splitName(p))r.push(['Made in',splitName(p)]);
  if(d.turn)r.push(['Turns',TURNS.find(t=>t[0]===p.turn)[1]]);
  {const I=insOf(p);if(I){const g=T[p.type].geom(q),sh=g&&g.ports&&g.ports.out&&g.ports.out.shape;r.push(['Insulation',I.n+(I.t&&sh?`. Clear inside ${(c=>c.d?fr(c.d)+' rd':fr(c.w)+' × '+fr(c.h))(clearS(sh,p))}`:'')])}}
  (q.taps||[]).forEach((t,i)=>r.push([`Tap ${i+1}`,`${t.shape==='round'||isPipe(p.type)?fr(t.d)+' round'+(t.ang&&t.ang<90?` at ${Math.round(t.ang)}°`:''):fr(t.w)+' × '+fr(t.h)+' rect'} on ${FACES_R.find(f=>f[0]===t.face)[1].toLowerCase()}, center ${fr(t.at)} from inlet${t.off?`, ${fr(t.off)} off center`:''}, ${fr(t.col)} collar${t.thru?', cut through both walls':''}`]));
  if(p.note)r.push(['Notes',p.note]);return r;
}
// airflow for the print, the email and the text copy
const airHead=(A,R)=>{const RT=airRate(A,R&&R.st&&R.st.tel);return `${Math.round(A.cfm)} CFM ${A.kind}${A.tons?` (${A.tons} ton)`:''}`+(A.unit?` · ${A.unit}`:'')+(A.esp!=null?` · ${A.esp} in. w.c. unit static`:'')+` · ${SYS_N[A.sys]} · design friction ${RT.r.toFixed(3)} in. per 100 ft${RT.from==='unit'?` (Manual D: (${A.esp} − ${A.loss}) × 100 ÷ ${Math.round(RT.tel)} ft TEL${RT.auto?', measured from the model':''})`:''}`+(A.ca?' · California Title 24: ducts sealed and tested to 5% leakage or less (150.0(m)11)':'')};
function airRows(R){return Object.entries(R.pc).map(([i,o])=>({i:+i,name:job.pieces[i].label||T[job.pieces[i].type].name,size:shapeTxt(o.s),cfm:Math.round(o.cfm),v:Math.round(o.v),f:o.f.toFixed(2),loss:(o.loss||0).toFixed(3),chk:AIR_CHK[o.lvl],lvl:o.lvl,why:o.why,fix:o.fix})).sort((a,b)=>({bad:0,warn:1,ok:2,none:3})[a.lvl]-({bad:0,warn:1,ok:2,none:3})[b.lvl]||a.i-b.i)}
function airHtml(R,cell){if(!R.on)return '';const A=job.air,rows=airRows(R),c=cell?` style="${cell}"`:'';
  return `<table class="stack airtbl"${cell?' style="border-collapse:collapse;font-size:13px"':''}><thead><tr><th${c}>Piece</th><th${c}>Size</th><th${c}>CFM</th><th${c}>Speed (FPM)</th><th${c}>Friction (in./100 ft)</th><th${c}>Loss (in. w.c.)</th><th${c}>Check</th></tr></thead><tbody>`+
    rows.map(r=>`<tr><td${c}><b>${r.i+1}</b> ${esc(r.name)}</td><td${c}>${esc(r.size)}</td><td${c}>${r.cfm}</td><td${c}>${r.v}</td><td${c}>${r.f}</td><td${c}>${r.loss}</td><td${c}><b>${esc(r.chk)}</b>${r.why&&r.lvl!=='ok'?`<br><small>${esc(r.why)}${r.fix?` Suggest ${esc(shapeTxt(r.fix))}.`:''}</small>`:''}</td></tr>`).join('')+`</tbody></table>`+
    (R.st?`<p><b>Static:</b> ${esc(airStaticLine(R))}</p>`:'')+`<p><b>Outlets:</b> ${R.terms.map(t=>`${esc(t.label)} (${esc(shapeTxt(t.s))}) ${Math.round(t.cfm)} CFM${t.ov!=null?' set':''}`).join('; ')||'none open'}.${R.caps.length?` Closed: ${R.caps.map(t=>esc(t.label)).join('; ')}.`:''}</p>`+
    R.msgs.map(m=>`<p class="warn"${cell?' style="color:#b3261e"':''}>${esc(m)}</p>`).join('')}
function airText(R){if(!R.on)return '';return `\n\nAIRFLOW: ${airHead(job.air,R)}\n`+airRows(R).map(r=>`  ${r.i+1}. ${r.name} ${r.size}: ${r.cfm} CFM, ${r.v} FPM, ${r.f} in./100 ft, loss ${r.loss}, ${r.chk}${r.lvl!=='ok'&&r.why?' - '+r.why+(r.fix?' Suggest '+shapeTxt(r.fix)+'.':''):''}`).join('\n')+
  (R.st?'\n  Static: '+airStaticLine(R):'')+'\n  Outlets: '+(R.terms.map(t=>`${t.label} ${Math.round(t.cfm)} CFM`).join('; ')||'none open')+R.msgs.map(m=>'\n  '+m).join('')}
function jobRows(){return [['Job',job.name||'–'],['Customer',job.cust||'–'],['Site',job.site||'–'],['Tech',[job.tech,job.phone].filter(Boolean).join(' · ')||'–'],['Status',STATUS_N[job.status||'new']],['Needed by',job.need||'–'],['Pieces',`${job.pieces.length} line${job.pieces.length===1?'':'s'}, ${job.pieces.reduce((s,p)=>s+p.qty,0)} total`]].concat(airOn()?[['Airflow',`${Math.round(job.air.cfm)} CFM ${job.air.kind}, ${job.air.sys==='res'?'residential':'commercial'}`]]:[]).concat(jobPhotos().length?[['Site photos',`${jobPhotos().length} attached`]]:[])}
let imgs=[],runImg=null;
const hasRun=()=>job.pieces.filter(p=>RUN_TYPES.includes(p.type)).length>1;
function renderPrint(){
  {const run=hasRun(),sh=snapshots(job.pieces.map(p=>[p,900,620]).concat(run?[['run',1100,620]]:[]));imgs=sh.slice(0,job.pieces.length);runImg=run?sh[job.pieces.length]:null}
  const lay=runLayout(),AR=airCalc();
  $('sheetOut').innerHTML=`<div class="sheetHead"><img src="${$('logoSrc').src}" alt="TDS Fabrication"><div><b>Quote request</b><div style="font-size:13px;opacity:.85">${esc(new Date().toLocaleDateString())}</div></div></div>`+
    `<div class="jobinfo">${jobRows().map(([a,b])=>`<div>${a}<b>${esc(b)}</b></div>`).join('')}</div>`+
    (job.notes?`<p><b>Job notes:</b> ${esc(job.notes)}</p>`:'')+
    (jobPhotos().length?`<div class="pcard"><h3>Site photos</h3><div class="phprint">${jobPhotos().map((x,i)=>`<figure><img src="${PH[x.id]}" alt="Site photo ${i+1}"><figcaption>${i+1}. ${esc(x.cap||'Site photo')}</figcaption></figure>`).join('')}</div></div>`:'')+
    (runImg?`<div class="pcard"><h3>Duct run, assembled</h3><div style="padding:12px"><img src="${runImg}" alt="The duct pieces joined in order">${lay.msgs.map(x=>`<p class="warn">${esc(x.t||x)}</p>`).join('')}<p class="hint">Pieces join in list order. Numbers match the pieces below.${AR.on?' Colors show the airflow check: green OK, amber check, red too fast.':''}</p></div></div>`:'')+
    (AR.on?`<div class="pcard"><h3>Airflow</h3><div style="padding:12px"><p><b>Unit:</b> ${esc(airHead(job.air,AR))}</p>${airHtml(AR)}</div></div>`:'')+
    job.pieces.map((p,i)=>{const {q,bad}=readPiece(p),g=bad.length?null:T[p.type].geom(q),w=bad.length?['Some sizes are missing.']:g.warn;
      const mr=g&&g.members.length?memberRows(g,p.qty):[];const pic=!bad.length&&p.type==='plate'?sheetSvg(q):imgs[i]?`<img src="${imgs[i]}" alt="3D view of ${esc(pName(p,i))}">`:'<div></div>';
      return `<div class="pcard"><h3>${esc(pName(p,i))}<span class="badge">×${p.qty}</span></h3><div class="pc">${pic}<div><table>${pieceRows(p).map(([a,b])=>`<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>${w.map(x=>`<p class="warn">${esc(x)}</p>`).join('')}</div></div>`+
        (mr.length?`<div style="padding:0 12px 12px"><table class="stack"><thead><tr><th>Member</th><th>Stock</th><th>Cut length</th><th>Ends</th><th>Qty</th></tr></thead><tbody>${mr.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(STOCK[r.s].n)}</td><td>${fr(r.len)}</td><td>${esc(r.cut)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table></div>`:'')+`</div>`}).join('')+
    `<p class="hint">Sizes in inches, outside of duct. ${esc(STD_NOTE)} ${COPY}</p>`;
}
function jobText(){
  return `QUOTE REQUEST - ${job.name||'untitled job'}\n`+jobRows().map(([a,b])=>`${a}: ${b}`).join('\n')+(job.notes?`\nNotes: ${job.notes}`:'')+'\n\n'+
    job.pieces.map((p,i)=>{const {q,bad}=readPiece(p),g=bad.length?null:T[p.type].geom(q);
      return `${i+1}. ${pName(p,i)} (${T[p.type].name})\n`+pieceRows(p).map(([a,b])=>`   ${a}: ${b}`).join('\n')+
        (g&&g.members.length?'\n   Cut list:\n'+memberRows(g,p.qty).map(r=>`     ${r.n} x ${STOCK[r.s].n} @ ${fr(r.len)} (${r.name}, ${r.cut})`).join('\n'):'')}).join('\n\n')+airText(airCalc())+'\n\nSizes in inches.';
}
const OWNER='TDS Fabrication LLC', COPY='© 2026 TDS Fabrication LLC. All rights reserved.';
const jobFile=()=>JSON.stringify({tdsFieldPrep:1,owner:OWNER,copyright:COPY,saved:new Date().toISOString(),job:Object.assign({},job,{sel:0,photos:(job.photos||[]).map(x=>Object.assign({},x,PH[x.id]?{jpg:PH[x.id]}:{}))})},null,1);
const fileBase=()=>(job.name||'field-prep-job').replace(/[^A-Za-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,40)||'job';

// ---------- saving files ----------
let dlApi=null;
async function saveFile(name,txt,type){
  try{if(!dlApi&&window.claude)dlApi=await claude.use('downloads');
    if(dlApi){await dlApi.save({filename:name,data:new Blob([txt],{type})});return 'Saved '+name}
    if(!window.claude){const u=URL.createObjectURL(new Blob([txt],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);return 'Saved '+name}
  }catch(e){}
  try{await navigator.clipboard.writeText(txt);return `Saving isn't available here, so ${name} was copied as text.`}catch(e){return 'Could not save or copy the file on this device.'}
}

// ---------- email ----------
let mcp=null;
async function sendMail(e){
  e.preventDefault();const to=$('mailTo').value.trim(),msg=$('mailMsg');
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){msg.textContent='Type a full email address.';return}
  store.mailTo=to;save();$('mailBtn').disabled=true;msg.textContent='Sending…';
  try{
    if(!navigator.onLine)throw {code:'offline'};
    if(!mcp&&window.claude)mcp=await claude.use('mcp');
    if(!mcp)throw {code:window.claude?'none':'standalone'};
    if(!imgs.length)renderPrint();
    const cell='border:1px solid #ccc;padding:6px;vertical-align:top;text-align:left';
    const html=`<div style="font-family:Arial,sans-serif;color:#111"><div style="background:#000;color:#fff;padding:12px 16px;border-bottom:4px solid #ff6b1a"><b style="font-size:20px">TDS Fabrication · Quote request</b></div>
<h2 style="margin:16px 0 6px">${esc(job.name||'Untitled job')}</h2><p>${jobRows().map(([a,b])=>`${a}: <b>${esc(b)}</b>`).join('<br>')}</p>${job.notes?`<p><b>Job notes:</b> ${esc(job.notes)}</p>`:''}
${jobPhotos().length?`<h3>Site photos</h3>${jobPhotos().map((x,i)=>`<p><img src="cid:ph${i}" alt="Site photo ${i+1}" width="480"><br>${i+1}. ${esc(x.cap||'Site photo')}</p>`).join('')}`:''}
${runImg?'<h3>Duct run, assembled</h3><p><img src="cid:attrun" alt="Duct run" width="600"></p>':''}
${airOn()?`<h3 style="margin:18px 0 6px;border-left:6px solid #22c55e;padding-left:8px">Airflow</h3><p><b>Unit:</b> ${esc(airHead(job.air,airCalc()))}</p>${airHtml(airCalc(),cell)}`:''}
${job.pieces.map((p,i)=>`<h3 style="margin:18px 0 6px;border-left:6px solid #ff6b1a;padding-left:8px">${esc(pName(p,i))} &times;${p.qty}</h3>${imgs[i]?`<p><img src="cid:att${i}" alt="3D view" width="480"></p>`:''}<table style="border-collapse:collapse;font-size:13px">${pieceRows(p).map(([a,b])=>`<tr><td style="${cell};background:#f1f2f3"><b>${esc(a)}</b></td><td style="${cell}">${esc(b)}</td></tr>`).join('')}</table>`).join('')}
<p>The job file is attached. Open it in Field Prep Shop to make the cut files.</p><p style="color:#666;font-size:12px">Sizes in inches. ${COPY}</p></div>`;
    const att=[];
    if(runImg)att.push({content:runImg.split(',')[1],filename:'duct-run.png',mimeType:'image/png',inline:true,contentId:'attrun'});
    imgs.forEach((u,i)=>{if(u)att.push({content:u.split(',')[1],filename:`piece-${i+1}.png`,mimeType:'image/png',inline:true,contentId:`att${i}`})});
    jobPhotos().forEach((x,i)=>att.push({content:PH[x.id].split(',')[1],filename:`site-photo-${i+1}.jpg`,mimeType:'image/jpeg',inline:true,contentId:`ph${i}`}));
    att.push({content:btoa(unescape(encodeURIComponent(jobFile()))),filename:fileBase()+'.json',mimeType:'application/json'});
    await mcp.callTool('Gmail','send_message',{to:[to],subject:`Quote request: ${job.name||'field job'}${job.tech?' ('+job.tech+')':''}`,htmlBody:html,body:jobText(),attachments:att});
    msg.textContent=`Sent to ${to} from your Gmail.`;bumpStatus('sent');
  }catch(err){
    const c=err&&err.code;
    if(c==='standalone'){location.href=`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent('Quote request: '+(job.name||'field job'))}&body=${encodeURIComponent(jobText()+'\n\n(Job file attached.)')}`;
      msg.textContent='Opened your mail app with the print as text. Tap Save job file and attach it, or use Share.';}
    else{msg.textContent=c==='offline'?'No signal right now. The print was copied; send it when you are back online.':c==='none'||c==='server_not_connected'?'Email needs Gmail connected to your Claude account (Settings, then Connectors). The print was copied instead.':'The email did not send'+(err&&err.message?': '+err.message:'.')+' The print was copied instead.';
      try{await navigator.clipboard.writeText(jobText())}catch(_){}}
  }finally{$('mailBtn').disabled=false}
}
async function share(){
  if(!imgs.length)renderPrint();
  const files=[new File([jobFile()],fileBase()+'.json',{type:'application/json'})];
  for(const [u,nm] of [[runImg,'duct-run.png'],...imgs.map((u,i)=>[u,`piece-${i+1}.png`]),...jobPhotos().map((x,i)=>[PH[x.id],`site-photo-${i+1}.jpg`])]){if(!u)continue;const b=await (await fetch(u)).blob();files.push(new File([b],nm,{type:'image/png'}))}
  const data={title:'Quote request: '+(job.name||'field job'),text:jobText(),files};
  try{if(navigator.canShare&&navigator.canShare(data)){await navigator.share(data);return}
    if(navigator.share){await navigator.share({title:data.title,text:data.text});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(jobText());$('mailMsg').textContent='Sharing is not available here, so the print was copied. Use Save job file for the job.'}catch(e){$('mailMsg').textContent='Sharing is not available here. Use Print or Save job file.'}
}

// ---------- open / save jobs ----------
const JOBF=[['jName','name'],['jCust','cust'],['jSite','site'],['jTech','tech'],['jPhone','phone'],['jNeed','need'],['jNotes','notes']];
function loadJob(j){job=j;store.job=job;save();forceFit=true;fillJob();renderEditor();update();stripUI()}
function stripUI(){const ex=!!job.example;$('jobStrip').classList.toggle('ex',ex);$('jsKeep').hidden=!ex;$('jNew').hidden=ex;$('jSave').hidden=ex;
  $('jsLbl').textContent=ex?'Example job (look only, not saved)':'Your job';
  $('jsName').textContent=ex?(job.name||'').replace(/^Example:\s*/,''):(job.name||'Untitled job');
  $('jsClose').textContent=ex?'✕ Close example':'✕ Close job';statusUI()}
const blankJob=j=>!j.name&&!j.cust&&!j.site&&!j.notes&&j.pieces.length<2;
function storeJob(){const i=store.jobs.findIndex(e=>e.job.id===job.id),e={saved:Date.now(),job:JSON.parse(JSON.stringify(job))};if(i>=0)store.jobs[i]=e;else store.jobs.unshift(e);save()}
function closeJob(){pushUndo();closePop();
  if(job.example){let back=null;try{if(store.prevJob){back=cleanJob(store.prevJob);back.id=store.prevJob.id||back.id}}catch(e){}
    delete store.prevJob;loadJob(back||newJob());say(back&&!blankJob(back)?'Closed the example. You are back on your job.':'Closed the example. Started a new job.');return}
  const kept=!blankJob(job);if(kept)storeJob();loadJob(newJob());say(kept?'Job saved to Open job and closed. Started a new job.':'Started a new job.')}
function fillJob(){renderPhotos();statusUI();for(const [id,k] of JOBF)$(id).value=job[k]||'';$('jGauge').innerHTML=opts([['auto','Standard by size'],...GAUGES.map(g=>[g,g])],job.gauge)}
// example jobs (built in the app, see How to); loaded from Open job > Examples
const EXAMPLES={"warehouse":{"id":"r5tk4tq","name":"Example: Harbor distribution warehouse, RTU-1","cust":"Example: Harbor Logistics","site":"Warehouse 3, Dock Rd (example)","tech":"Example tech","phone":"","gauge":"auto","need":"","notes":"EXAMPLE JOB. 20 ton rooftop unit (not drawn). Supply drops through the roof into a 48 × 30 TDC main on trapeze hangers, stepping down to 40 × 24 and 30 × 20 S and drive, with a 90 and an end cap. Twelve round branches (18, 16 and 14 in) run 8 ft out and drop to open ends over the racking. Return: 48 × 30 main with three 24 × 24 grille openings and a 2 in filter rack, up to the unit.","pieces":[{"id":"ebp855q","type":"rect","label":"Supply drop from RTU-1","qty":1,"gauge":"","note":"","W":48,"H":30,"L":36,"ends":"tdc","split":2,"taps":[],"at":{"x":0,"y":0,"z":84,"r":0,"top":0,"d":[0,0,-1],"u":[1,0,0]}},{"id":"quwn1ga","type":"elbow","label":"Supply elbow","qty":1,"gauge":"","note":"","W":30,"H":48,"A":90,"R":null,"ends":"tdc","turn":"90"},{"id":"zqhf5fn","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":48,"H":30,"L":60,"ends":"tdc","split":2,"taps":[{"face":"left","shape":"round","d":18,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":18,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"o9gegw7","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":48,"H":30,"L":60,"ends":"tdc","split":2,"taps":[{"face":"left","shape":"round","d":18,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":18,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"4kbvnhg","type":"trans","label":"Main reducer","qty":1,"gauge":"","note":"","W1":48,"H1":30,"W2":40,"H2":24,"flat":"top","L":null,"oy":0,"oz":0,"ends":"tdc","split":4,"taps":[]},{"id":"4p2ozb5","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":40,"H":24,"L":60,"ends":"tdc","split":2,"taps":[{"face":"left","shape":"round","d":16,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":16,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"9ijasov","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":40,"H":24,"L":60,"ends":"tdc","split":2,"taps":[{"face":"left","shape":"round","d":16,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":16,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"essfpfa","type":"trans","label":"Main reducer","qty":1,"gauge":"","note":"","W1":40,"H1":24,"W2":30,"H2":20,"flat":"top","L":null,"oy":0,"oz":0,"ends":"sd","split":4,"taps":[]},{"id":"ovlqwta","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":30,"H":20,"L":60,"ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":14,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":14,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"u9gcuyb","type":"elbow","label":"Main elbow","qty":1,"gauge":"","note":"","W":30,"H":20,"A":90,"R":null,"ends":"sd","turn":"0"},{"id":"b8nnqju","type":"rect","label":"Supply main","qty":1,"gauge":"","note":"","W":30,"H":20,"L":72,"ends":"sd","split":2,"taps":[{"face":"right","shape":"round","d":14,"w":10,"h":6,"at":24,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":14,"w":10,"h":6,"at":56,"off":0,"col":2,"thru":0}]},{"id":"lrfwvfj","type":"cap","label":"Main end cap","qty":1,"gauge":"","note":"","shape":"rect","style":"tdc","W":30,"H":20,"D":8},{"id":"9sjm6pg","type":"pipe","label":"Zone 1 branch","qty":1,"gauge":"","note":"","D":18,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":75,"y":-25.999999999999993,"z":3.000000000000005,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"zqhf5fn","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"s4etgth","type":"pipe","label":"Zone 1 branch","qty":1,"gauge":"","note":"","D":18,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"riqnmu7","type":"relbow","label":"Zone 1 elbow down","qty":1,"gauge":"","note":"","D":18,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"2aim3fx","type":"pipe","label":"Zone 1 drop","qty":1,"gauge":"","note":"","D":18,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"05gi5zk","type":"pipe","label":"Zone 2 branch","qty":1,"gauge":"","note":"","D":18,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":75,"y":26.000000000000007,"z":3.0000000000000058,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"zqhf5fn","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"kx33lws","type":"pipe","label":"Zone 2 branch","qty":1,"gauge":"","note":"","D":18,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"iid8qzv","type":"relbow","label":"Zone 2 elbow down","qty":1,"gauge":"","note":"","D":18,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"wp59zcm","type":"pipe","label":"Zone 2 drop","qty":1,"gauge":"","note":"","D":18,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"w4v59qu","type":"pipe","label":"Zone 3 branch","qty":1,"gauge":"","note":"","D":18,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":135,"y":-25.99999999999999,"z":3.0000000000000013,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"o9gegw7","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"bnstoty","type":"pipe","label":"Zone 3 branch","qty":1,"gauge":"","note":"","D":18,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"6backd9","type":"relbow","label":"Zone 3 elbow down","qty":1,"gauge":"","note":"","D":18,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"0ppajgw","type":"pipe","label":"Zone 3 drop","qty":1,"gauge":"","note":"","D":18,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"7k433bv","type":"pipe","label":"Zone 4 branch","qty":1,"gauge":"","note":"","D":18,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":135,"y":26.00000000000001,"z":3.000000000000002,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"o9gegw7","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"urg5x95","type":"pipe","label":"Zone 4 branch","qty":1,"gauge":"","note":"","D":18,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"ua4zqav","type":"relbow","label":"Zone 4 elbow down","qty":1,"gauge":"","note":"","D":18,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"6rkc3vw","type":"pipe","label":"Zone 4 drop","qty":1,"gauge":"","note":"","D":18,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"mnbctdi","type":"pipe","label":"Zone 5 branch","qty":1,"gauge":"","note":"","D":16,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":206,"y":-21.999999999999986,"z":-3.28719902463764e-15,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"4p2ozb5","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"scz3bwa","type":"pipe","label":"Zone 5 branch","qty":1,"gauge":"","note":"","D":16,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"dekmm6r","type":"relbow","label":"Zone 5 elbow down","qty":1,"gauge":"","note":"","D":16,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"w2z4ji2","type":"pipe","label":"Zone 5 drop","qty":1,"gauge":"","note":"","D":16,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"50u2sa4","type":"pipe","label":"Zone 6 branch","qty":1,"gauge":"","note":"","D":16,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":206,"y":22.000000000000014,"z":-2.163098212204669e-15,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"4p2ozb5","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"nmjiegq","type":"pipe","label":"Zone 6 branch","qty":1,"gauge":"","note":"","D":16,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"r0tkgy8","type":"relbow","label":"Zone 6 elbow down","qty":1,"gauge":"","note":"","D":16,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"w1mhs7k","type":"pipe","label":"Zone 6 drop","qty":1,"gauge":"","note":"","D":16,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"i7re23v","type":"pipe","label":"Zone 7 branch","qty":1,"gauge":"","note":"","D":16,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":266,"y":-21.999999999999982,"z":-6.961139422079699e-15,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"9ijasov","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"4oxjoge","type":"pipe","label":"Zone 7 branch","qty":1,"gauge":"","note":"","D":16,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"bgsw163","type":"relbow","label":"Zone 7 elbow down","qty":1,"gauge":"","note":"","D":16,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"ybwchcc","type":"pipe","label":"Zone 7 drop","qty":1,"gauge":"","note":"","D":16,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"ubfl761","type":"pipe","label":"Zone 8 branch","qty":1,"gauge":"","note":"","D":16,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":266,"y":22.000000000000018,"z":-5.837038609646728e-15,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"9ijasov","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"uopb8vd","type":"pipe","label":"Zone 8 branch","qty":1,"gauge":"","note":"","D":16,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"e6z48t4","type":"relbow","label":"Zone 8 elbow down","qty":1,"gauge":"","note":"","D":16,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"wouthpo","type":"pipe","label":"Zone 8 drop","qty":1,"gauge":"","note":"","D":16,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"ypbuny1","type":"pipe","label":"Zone 9 branch","qty":1,"gauge":"","note":"","D":14,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":335,"y":-16.99999999999998,"z":-2.0000000000000107,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"ovlqwta","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"sivem4c","type":"pipe","label":"Zone 9 branch","qty":1,"gauge":"","note":"","D":14,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"80s13ss","type":"relbow","label":"Zone 9 elbow down","qty":1,"gauge":"","note":"","D":14,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"u7ql3pt","type":"pipe","label":"Zone 9 drop","qty":1,"gauge":"","note":"","D":14,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"lqkub10","type":"pipe","label":"Zone 10 branch","qty":1,"gauge":"","note":"","D":14,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":335,"y":17.00000000000002,"z":-2.0000000000000107,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"ovlqwta","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"e0pinri","type":"pipe","label":"Zone 10 branch","qty":1,"gauge":"","note":"","D":14,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"ufc1zdd","type":"relbow","label":"Zone 10 elbow down","qty":1,"gauge":"","note":"","D":14,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"9qbh5c3","type":"pipe","label":"Zone 10 drop","qty":1,"gauge":"","note":"","D":14,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"x7wqm9s","type":"pipe","label":"Zone 11 branch","qty":1,"gauge":"","note":"","D":14,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":427,"y":-68.99999999999997,"z":-2.0000000000000164,"r":0,"top":0,"d":[1,0,0],"u":[0,-1,0],"mate":{"h":"b8nnqju","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"cxldqj0","type":"pipe","label":"Zone 11 branch","qty":1,"gauge":"","note":"","D":14,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"2ejkd9c","type":"relbow","label":"Zone 11 elbow down","qty":1,"gauge":"","note":"","D":14,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"qz5pfnk","type":"pipe","label":"Zone 11 drop","qty":1,"gauge":"","note":"","D":14,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"uywb7oc","type":"pipe","label":"Zone 12 branch","qty":1,"gauge":"","note":"","D":14,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":427,"y":-100.99999999999999,"z":-2.0000000000000164,"r":0,"top":0,"d":[1,0,0],"u":[0,-1,0],"mate":{"h":"b8nnqju","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"2fv45xa","type":"pipe","label":"Zone 12 branch","qty":1,"gauge":"","note":"","D":14,"L":36,"ends":"crimp","split":1,"taps":[]},{"id":"dzn3a14","type":"relbow","label":"Zone 12 elbow down","qty":1,"gauge":"","note":"","D":14,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"wuy2sam","type":"pipe","label":"Zone 12 drop","qty":1,"gauge":"","note":"","D":14,"L":24,"ends":"crimp","split":1,"taps":[]},{"id":"m7nmt8r","type":"rect","label":"Return main (open end)","qty":1,"gauge":"","note":"","W":48,"H":30,"L":60,"ends":"tdc","split":2,"taps":[{"face":"bottom","shape":"rect","d":6,"w":24,"h":24,"at":30,"off":0,"col":1,"thru":0}],"at":{"x":240,"y":230,"z":3,"r":0,"top":0,"d":[-1,0,0],"u":[0,0,1]}},{"id":"zx3hlur","type":"rect","label":"Return main","qty":1,"gauge":"","note":"","W":48,"H":30,"L":60,"ends":"tdc","split":2,"taps":[{"face":"bottom","shape":"rect","d":6,"w":24,"h":24,"at":30,"off":0,"col":1,"thru":0}]},{"id":"q5x5zqv","type":"rect","label":"Return main","qty":1,"gauge":"","note":"","W":48,"H":30,"L":60,"ends":"tdc","split":2,"taps":[{"face":"bottom","shape":"rect","d":6,"w":24,"h":24,"at":30,"off":0,"col":1,"thru":0}]},{"id":"z53e6ti","type":"frack","label":"Return filter rack","qty":1,"gauge":"","note":"","W":48,"H":30,"F":"2","side":"top","L":null,"ends":"tdc","split":2},{"id":"f2nl89y","type":"rect","label":"Return main","qty":1,"gauge":"","note":"","W":48,"H":30,"L":48,"ends":"tdc","split":2,"taps":[]},{"id":"rxzgug5","type":"elbow","label":"Return elbow up","qty":1,"gauge":"","note":"","W":30,"H":48,"A":90,"R":null,"ends":"tdc","turn":"90"},{"id":"ay1s7fm","type":"rect","label":"Return riser to RTU-1","qty":1,"gauge":"","note":"","W":48,"H":30,"L":36,"ends":"tdc","split":2,"taps":[]},{"id":"4g1wzx0","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":55,"y":0,"z":-12,"r":0,"top":0}},{"id":"xdptatv","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":115,"y":0,"z":-12,"r":0,"top":0}},{"id":"iqqzm54","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":40,"H":24,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":186,"y":0,"z":-12,"r":0,"top":0}},{"id":"1z0ts8j","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":40,"H":24,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":246,"y":0,"z":-12,"r":0,"top":0}},{"id":"z5kgsnu","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":30,"H":20,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":315,"y":0,"z":-12,"r":0,"top":0}},{"id":"a8ttpdr","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":30,"H":20,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":410,"y":-55,"z":-12,"r":-90,"top":0}},{"id":"h7oyjd7","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":228,"y":230,"z":-12,"r":180,"top":0}},{"id":"bye0pnu","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":168,"y":230,"z":-12,"r":180,"top":0}},{"id":"f646vdr","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":108,"y":230,"z":-12,"r":180,"top":0}},{"id":"357b357","type":"hanger","label":"Trapeze hanger","qty":1,"gauge":"","note":"","style":"trap","W":48,"H":30,"drop":30,"bar":"strut","rod":"","run":0,"at":{"x":40,"y":230,"z":-12,"r":180,"top":0}},{"id":"nl9ki3o","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":18,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":75,"y":-56,"z":-6,"r":-90,"top":0}},{"id":"m49t3o0","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":18,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":75,"y":56,"z":-6,"r":90,"top":0}},{"id":"fklziih","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":18,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":135,"y":-56,"z":-6,"r":-90,"top":0}},{"id":"3c6j6o4","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":18,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":135,"y":56,"z":-6,"r":90,"top":0}},{"id":"wal1yf0","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":16,"H":16,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":206,"y":-52,"z":-8,"r":-90,"top":0}},{"id":"v85sz59","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":16,"H":16,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":206,"y":52,"z":-8,"r":90,"top":0}},{"id":"ub1gb59","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":16,"H":16,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":266,"y":-52,"z":-8,"r":-90,"top":0}},{"id":"8x0ihv0","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":16,"H":16,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":266,"y":52,"z":-8,"r":90,"top":0}},{"id":"vq28xrb","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":14,"H":14,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":335,"y":-47,"z":-9,"r":-90,"top":0}},{"id":"tbx7adt","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":14,"H":14,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":335,"y":47,"z":-9,"r":90,"top":0}},{"id":"ntdfxnl","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":14,"H":14,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":457,"y":-69,"z":-9,"r":0,"top":0}},{"id":"6qmmaey","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":14,"H":14,"drop":24,"bar":"strut","rod":"","run":0,"at":{"x":457,"y":-101,"z":-9,"r":0,"top":0}}],"sel":0,"air":{"cfm":8000,"tons":"20","unit":"RTU-1, 20 ton (example)","esp":1,"sys":"com","kind":"supply","src":"ebp855q","fr":0.08,"ends":{}},"status":"new"},"attic":{"id":"359rxta","name":"Example: Oak Ridge attic, horizontal furnace","cust":"Example homeowner","site":"27 Oak Ridge Ct (example)","tech":"Example tech","phone":"","gauge":"auto","need":"","notes":"EXAMPLE JOB. Horizontal gas furnace (not drawn) on a platform in the attic. Supply plenum on the outlet with eight round takeoffs, R-8 wrapped pipe out to ceiling boots, strapped from the rafters. Filter rack on the furnace inlet, square to round, down to a 24 × 24 ceiling return box.","pieces":[{"id":"am5zt1h","type":"stand","label":"Furnace platform (furnace not shown)","qty":1,"gauge":"","note":"","W":34,"D":24,"H":6,"stock":"ang15","brace":"none","feet":"none","at":{"x":-17,"y":0,"z":0,"r":0,"top":0}},{"id":"pbbqefb","type":"plenum","label":"Supply plenum","qty":1,"gauge":"","note":"","kind":"supply","W":20,"H":20,"L":30,"top":"closed","ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":8,"w":10,"h":6,"at":6,"off":0,"col":2,"thru":0},{"face":"left","shape":"round","d":8,"w":10,"h":6,"at":15,"off":0,"col":2,"thru":0},{"face":"left","shape":"round","d":7,"w":10,"h":6,"at":24,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":8,"w":10,"h":6,"at":6,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":8,"w":10,"h":6,"at":15,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":7,"w":10,"h":6,"at":24,"off":0,"col":2,"thru":0},{"face":"bottom","shape":"round","d":7,"w":10,"h":6,"at":8,"off":0,"col":2,"thru":0},{"face":"bottom","shape":"round","d":7,"w":10,"h":6,"at":20,"off":0,"col":2,"thru":0}],"ins":"wrap8","at":{"x":0,"y":0,"z":16,"r":0,"top":0,"d":[1,0,0],"u":[0,0,1]}},{"id":"fcfqa5j","type":"pipe","label":"Bed 1 run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":6.000000000000001,"y":12,"z":16,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"6tgn2kh","type":"pipe","label":"Bed 1 run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"xa8eggx","type":"relbow","label":"Bed 1 elbow down","qty":1,"gauge":"","note":"","D":8,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180","ins":"wrap8"},{"id":"epntz4k","type":"pipe","label":"Bed 1 drop","qty":1,"gauge":"","note":"","D":8,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"5lca3g4","type":"boot","label":"Bed 1 ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":14,"H":6,"D":8,"Dp":null,"ends":"crimp"},{"id":"1g7vvl9","type":"pipe","label":"Bed 2 run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":14.999999999999998,"y":12,"z":16,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"zyg6idf","type":"pipe","label":"Bed 2 run","qty":1,"gauge":"","note":"","D":8,"L":12,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"6z8g2oo","type":"relbow","label":"Bed 2 elbow down","qty":1,"gauge":"","note":"","D":8,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180","ins":"wrap8"},{"id":"6q7gf3g","type":"pipe","label":"Bed 2 drop","qty":1,"gauge":"","note":"","D":8,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"6k2cxa4","type":"boot","label":"Bed 2 ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":14,"H":6,"D":8,"Dp":null,"ends":"crimp"},{"id":"uqaihko","type":"pipe","label":"Bath run","qty":1,"gauge":"","note":"","D":7,"L":48,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":24,"y":12,"z":16,"r":90,"top":0,"d":[0,1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":2,"oe":"in","spin":0}}},{"id":"48ccwih","type":"relbow","label":"Bath elbow down","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180","ins":"wrap8"},{"id":"9ok597i","type":"pipe","label":"Bath drop","qty":1,"gauge":"","note":"","D":7,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"zrr43x0","type":"boot","label":"Bath ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"xzfffeq","type":"pipe","label":"Living run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":6.000000000000001,"y":-12,"z":16,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":3,"oe":"in","spin":0}}},{"id":"9bblauy","type":"pipe","label":"Living run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"rv0q3pn","type":"pipe","label":"Living run","qty":1,"gauge":"","note":"","D":8,"L":12,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"6ip6zro","type":"relbow","label":"Living elbow down","qty":1,"gauge":"","note":"","D":8,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0","ins":"wrap8"},{"id":"81b9yws","type":"pipe","label":"Living drop","qty":1,"gauge":"","note":"","D":8,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"vylxq1u","type":"boot","label":"Living ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":14,"H":6,"D":8,"Dp":null,"ends":"crimp"},{"id":"0rw5lot","type":"pipe","label":"Kitchen run","qty":1,"gauge":"","note":"","D":8,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":14.999999999999998,"y":-12,"z":16,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":4,"oe":"in","spin":0}}},{"id":"uzytfdi","type":"pipe","label":"Kitchen run","qty":1,"gauge":"","note":"","D":8,"L":24,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"m5k0v9y","type":"relbow","label":"Kitchen elbow down","qty":1,"gauge":"","note":"","D":8,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0","ins":"wrap8"},{"id":"t2assxq","type":"pipe","label":"Kitchen drop","qty":1,"gauge":"","note":"","D":8,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"9xpj62h","type":"boot","label":"Kitchen ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":14,"H":6,"D":8,"Dp":null,"ends":"crimp"},{"id":"h00lnoh","type":"pipe","label":"Laundry run","qty":1,"gauge":"","note":"","D":7,"L":60,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":24,"y":-12,"z":16,"r":-90,"top":0,"d":[0,-1,0],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":5,"oe":"in","spin":0}}},{"id":"w51x6rs","type":"relbow","label":"Laundry elbow down","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0","ins":"wrap8"},{"id":"pdxm8sx","type":"pipe","label":"Laundry drop","qty":1,"gauge":"","note":"","D":7,"L":6,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"9r6w24b","type":"boot","label":"Laundry ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"f9b9yyh","type":"pipe","label":"Hall drop","qty":1,"gauge":"","note":"","D":7,"L":14,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":8,"y":-6.938893903907228e-17,"z":4,"r":0,"top":0,"d":[0,0,-1],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":6,"oe":"in","spin":0}}},{"id":"prjkvhv","type":"boot","label":"Hall ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"5vrllnc","type":"pipe","label":"Entry drop","qty":1,"gauge":"","note":"","D":7,"L":14,"ends":"crimp","split":1,"taps":[],"ins":"wrap8","at":{"x":20.000000000000004,"y":-6.938893903907228e-17,"z":4,"r":0,"top":0,"d":[0,0,-1],"u":[1,0,0],"mate":{"h":"pbbqefb","he":"tap","ti":7,"oe":"in","spin":0}}},{"id":"qr65bho","type":"boot","label":"Entry ceiling boot","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"6op94x3","type":"frack","label":"Filter rack at furnace inlet","qty":1,"gauge":"","note":"","W":20,"H":20,"F":"1","side":"top","L":null,"ends":"sd","split":2,"at":{"x":-38,"y":0,"z":16,"r":0,"top":0,"d":[-1,0,0],"u":[0,0,1]}},{"id":"j31hsj0","type":"offset","label":"Return offset down","qty":1,"gauge":"","note":"","W":20,"H":20,"dir":"down","F":12,"L":null,"ends":"sd","split":4,"taps":[]},{"id":"spukchw","type":"s2r","label":"Return square to round","qty":1,"gauge":"","note":"","W":20,"H":20,"D":16,"L":null,"oy":0,"oz":0,"ends":"sd","split":2},{"id":"e8uh4pe","type":"pipe","label":"Return pipe to box","qty":1,"gauge":"","note":"","D":16,"L":30,"ends":"crimp","split":1,"taps":[],"ins":"wrap8"},{"id":"s1n9nfg","type":"rabox","label":"Ceiling return box","qty":1,"gauge":"","note":"","W":24,"H":24,"L":20,"ends":"sd","split":2,"taps":[{"face":"top","shape":"round","d":16,"w":10,"h":6,"at":10,"off":0,"col":2,"thru":0}],"at":{"x":-117,"y":-5.620504062164855e-16,"z":-6.0000000000000036,"r":0,"top":0,"d":[0,0,1],"u":[1,0,0]}},{"id":"jsoswbt","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":6,"y":42,"z":12,"r":90,"top":0}},{"id":"oeh4hef","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":6,"y":102,"z":12,"r":90,"top":0}},{"id":"sqikra6","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":15,"y":42,"z":12,"r":90,"top":0}},{"id":"1hwvui9","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":7,"H":7,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":24,"y":36,"z":12.5,"r":90,"top":0}},{"id":"3vu7mh2","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":6,"y":-42,"z":12,"r":-90,"top":0}},{"id":"bydmu24","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":6,"y":-102,"z":12,"r":-90,"top":0}},{"id":"2p3lrnh","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":8,"H":8,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":15,"y":-42,"z":12,"r":-90,"top":0}},{"id":"6mc35xy","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":7,"H":7,"drop":10,"bar":"strut","rod":"","run":0,"at":{"x":24,"y":-42,"z":12.5,"r":-90,"top":0}}],"sel":0,"air":{"cfm":1200,"tons":"3","unit":"Horizontal gas furnace, 3 ton (example)","esp":0.5,"sys":"res","kind":"supply","src":"pbbqefb","fr":0.08,"ends":{}},"status":"new"},"basement":{"id":"03hoyug","name":"Example: Maple St basement, gas furnace","cust":"Example homeowner","site":"812 Maple St (example)","tech":"Example tech","phone":"","gauge":"auto","need":"","notes":"EXAMPLE JOB. Upflow gas furnace (not drawn) on a filter base. Supply plenum on top with a 22 × 10 trunk along the joists, stepping down to 18 × 10, end capped. Seven 7 in runs to floor boots. Return comes in the side of the filter base from a 22 × 10 return trunk with two return grilles.","pieces":[{"id":"h7dq313","type":"fbase","label":"Filter base under furnace","qty":1,"gauge":"","note":"","W":24.5,"H":28,"L":14,"F":"1","side":"right","ends":"sd","split":2,"taps":[{"face":"left","shape":"rect","d":6,"w":10,"h":22,"at":7,"off":0,"col":2,"thru":0}],"at":{"x":0,"y":0,"z":0,"r":0,"top":0,"d":[0,0,1],"u":[-1,0,0]}},{"id":"tek48hr","type":"plenum","label":"Supply plenum","qty":1,"gauge":"","note":"","kind":"supply","W":24,"H":20,"L":30,"top":"closed","ends":"sd","split":2,"taps":[{"face":"top","shape":"rect","d":6,"w":10,"h":22,"at":22,"off":0,"col":1,"thru":0}],"at":{"x":0,"y":0,"z":54,"r":0,"top":0,"d":[0,0,1],"u":[-1,0,0]}},{"id":"n7kn17l","type":"rect","label":"Supply trunk","qty":1,"gauge":"","note":"","W":22,"H":10,"L":60,"ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":7,"w":10,"h":6,"at":14,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":7,"w":10,"h":6,"at":44,"off":0,"col":2,"thru":0}],"at":{"x":-11,"y":0,"z":76,"r":180,"top":0,"d":[-1,0,0],"u":[0,0,1],"mate":{"h":"tek48hr","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"i2ykapw","type":"rect","label":"Supply trunk","qty":1,"gauge":"","note":"","W":22,"H":10,"L":60,"ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":7,"w":10,"h":6,"at":20,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":7,"w":10,"h":6,"at":50,"off":0,"col":2,"thru":0}]},{"id":"l72yeu1","type":"trans","label":"Trunk reducer","qty":1,"gauge":"","note":"","W1":22,"H1":10,"W2":18,"H2":10,"flat":"top","L":null,"oy":0,"oz":0,"ends":"sd","split":4,"taps":[]},{"id":"7zy0lyq","type":"rect","label":"Supply trunk","qty":1,"gauge":"","note":"","W":18,"H":10,"L":60,"ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":7,"w":10,"h":6,"at":16,"off":0,"col":2,"thru":0},{"face":"right","shape":"round","d":7,"w":10,"h":6,"at":44,"off":0,"col":2,"thru":0}]},{"id":"lkwsn5y","type":"rect","label":"Trunk end","qty":1,"gauge":"","note":"","W":18,"H":10,"L":48,"ends":"sd","split":2,"taps":[{"face":"left","shape":"round","d":7,"w":10,"h":6,"at":30,"off":0,"col":2,"thru":0}]},{"id":"xmfctk4","type":"cap","label":"End cap","qty":1,"gauge":"","note":"","shape":"rect","style":"pan","W":18,"H":10,"D":8},{"id":"tm03jr5","type":"pipe","label":"Run 1 to room","qty":1,"gauge":"","note":"","D":7,"L":72,"ends":"crimp","split":1,"taps":[],"at":{"x":-25,"y":-13,"z":76,"r":-90,"top":0,"d":[0,-1,0],"u":[-1,0,0],"mate":{"h":"n7kn17l","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"1s5igls","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"n2xmycc","type":"boot","label":"Floor boot 1","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"17jldwk","type":"pipe","label":"Run 2 to room","qty":1,"gauge":"","note":"","D":7,"L":60,"ends":"crimp","split":1,"taps":[],"at":{"x":-55.00000000000001,"y":13,"z":76,"r":90,"top":0,"d":[0,1,0],"u":[-1,0,0],"mate":{"h":"n7kn17l","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"mnzu508","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"wx3hcux","type":"boot","label":"Floor boot 2","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"5pekizg","type":"pipe","label":"Run 3 to room","qty":1,"gauge":"","note":"","D":7,"L":84,"ends":"crimp","split":1,"taps":[],"at":{"x":-91,"y":-13,"z":76,"r":-90,"top":0,"d":[0,-1,0],"u":[-1,0,0],"mate":{"h":"i2ykapw","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"xb4kdin","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"hiexz7m","type":"boot","label":"Floor boot 3","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"my7w215","type":"pipe","label":"Run 4 to room","qty":1,"gauge":"","note":"","D":7,"L":48,"ends":"crimp","split":1,"taps":[],"at":{"x":-121,"y":13,"z":76,"r":90,"top":0,"d":[0,1,0],"u":[-1,0,0],"mate":{"h":"i2ykapw","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"fx14lbz","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"28jyo8s","type":"boot","label":"Floor boot 4","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"himxutz","type":"pipe","label":"Run 5 to room","qty":1,"gauge":"","note":"","D":7,"L":66,"ends":"crimp","split":1,"taps":[],"at":{"x":-153,"y":-11,"z":76,"r":-90,"top":0,"d":[0,-1,0],"u":[-1,0,0],"mate":{"h":"7zy0lyq","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"sum6ygv","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"htwomo1","type":"boot","label":"Floor boot 5","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"s49hoh2","type":"pipe","label":"Run 6 to room","qty":1,"gauge":"","note":"","D":7,"L":54,"ends":"crimp","split":1,"taps":[],"at":{"x":-181,"y":11,"z":76,"r":90,"top":0,"d":[0,1,0],"u":[-1,0,0],"mate":{"h":"7zy0lyq","he":"tap","ti":1,"oe":"in","spin":0}}},{"id":"xapzzud","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"180"},{"id":"0h56j9s","type":"boot","label":"Floor boot 6","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"5c9ceav","type":"pipe","label":"Run 7 to room","qty":1,"gauge":"","note":"","D":7,"L":78,"ends":"crimp","split":1,"taps":[],"at":{"x":-227,"y":-11,"z":76,"r":-90,"top":0,"d":[0,-1,0],"u":[-1,0,0],"mate":{"h":"lkwsn5y","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"i9omawm","type":"relbow","label":"Elbow up","qty":1,"gauge":"","note":"","D":7,"A":90,"Rc":null,"n":null,"ends":"crimp","turn":"0"},{"id":"hx3cjtg","type":"boot","label":"Floor boot 7","qty":1,"gauge":"","note":"","style":"straight","W":12,"H":4,"D":7,"Dp":null,"ends":"crimp"},{"id":"6kq3cze","type":"rect","label":"Return stub","qty":1,"gauge":"","note":"","W":22,"H":10,"L":10,"ends":"sd","split":2,"taps":[],"at":{"x":0,"y":14.25,"z":-7,"r":90,"top":0,"d":[0,1,0],"u":[0,0,1],"mate":{"h":"h7dq313","he":"tap","ti":0,"oe":"in","spin":0}}},{"id":"tg299r1","type":"elbow","label":"Return elbow up","qty":1,"gauge":"","note":"","W":10,"H":22,"A":90,"R":null,"ends":"sd","turn":"90"},{"id":"kzp92dk","type":"rect","label":"Return riser","qty":1,"gauge":"","note":"","W":22,"H":10,"L":48,"ends":"sd","split":2,"taps":[]},{"id":"058pk2e","type":"elbow","label":"Return elbow","qty":1,"gauge":"","note":"","W":10,"H":22,"A":90,"R":null,"ends":"sd","turn":"90"},{"id":"99d85il","type":"rect","label":"Return trunk","qty":1,"gauge":"","note":"","W":22,"H":10,"L":60,"ends":"sd","split":2,"taps":[{"face":"bottom","shape":"rect","d":6,"w":12,"h":14,"at":30,"off":0,"col":1,"thru":0}]},{"id":"sk02z4n","type":"rect","label":"Return trunk","qty":1,"gauge":"","note":"","W":22,"H":10,"L":60,"ends":"sd","split":2,"taps":[{"face":"bottom","shape":"rect","d":6,"w":12,"h":14,"at":36,"off":0,"col":1,"thru":0}]},{"id":"t33me4o","type":"cap","label":"Return end cap","qty":1,"gauge":"","note":"","shape":"rect","style":"pan","W":22,"H":10,"D":8},{"id":"1j4dsbk","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":22,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":-19,"y":0,"z":71,"r":180,"top":0}},{"id":"omgfwk7","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":22,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":-79,"y":0,"z":71,"r":180,"top":0}},{"id":"xtl39c0","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":-145,"y":0,"z":71,"r":180,"top":0}},{"id":"jpc2fn2","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":18,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":-237,"y":0,"z":71,"r":180,"top":0}},{"id":"8peo3c3","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":22,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":0,"y":62.25,"z":66,"r":90,"top":0}},{"id":"kni8vmn","type":"hanger","label":"Strap hanger","qty":1,"gauge":"","note":"","style":"strap","W":22,"H":10,"drop":6,"bar":"strut","rod":"","run":0,"at":{"x":0,"y":122.25,"z":66,"r":90,"top":0}}],"sel":0,"air":{"cfm":1000,"tons":"2.5","unit":"Gas furnace, 2.5 ton (example)","esp":0.5,"sys":"res","kind":"supply","src":"tek48hr","fr":0.08,"ends":{}},"status":"new"}};
function openExample(k){const x=EXAMPLES[k];if(!x)return;try{const j=cleanJob(JSON.parse(JSON.stringify(x)));j.id=uid();j.example=k;if(!job.example)store.prevJob=JSON.parse(JSON.stringify(job));pushUndo();closePop();loadJob(j);$('jobsDlg').close();showAll=true;store.view='run';$('allBtn').setAttribute('aria-pressed',true);forceFit=true;update();say(`Opened the ${k} example. Look it over, then tap Close example (top) to go back to your job.`)}catch(e){say('Could not open that example.')}}
let jobsF='all';
function jobsList(){
  $('jobsF').querySelectorAll('[data-jf]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.jf===jobsF));
  const keep=(j)=>jobsF==='all'||(jobsF==='done'?j.status==='done':j.status!=='done');
  const rows=store.jobs.map((j,i)=>[j,i]).filter(([j])=>keep(j.job));
  $('jobsList').innerHTML=rows.length?rows.map(([j,i])=>`<li class="jrow"><button data-open="${i}"><span>${esc(j.job.name||'untitled')}</span><small>${stBadge(j.job.status,j.job.statusT)} ${esc(new Date(j.saved).toLocaleDateString())} · ${j.job.pieces.length} pcs${(j.job.photos||[]).length?` · ${j.job.photos.length} 📷`:''}</small></button><select data-jst="${i}" aria-label="Status of ${esc(j.job.name||'job')}">${opts(STATUS,j.job.status||'new')}</select><button data-del="${i}" aria-label="Delete ${esc(j.job.name||'job')}" style="width:auto">✕</button></li>`).join(''):`<li class="hint">${store.jobs.length?'No jobs with that status.':'No saved jobs yet.'}</li>`;
}
async function readFileInput(el,cb){const f=el.files[0];if(!f)return;try{cb(cleanJob(JSON.parse(await f.text())))}catch(e){cb(null)}el.value=''}

//#SHOP
// ---------- 3D model export (SHOP only): the whole assembly as an STL, inches, Z up ----------
function stl(){if(!three)return '';const was=showAll;showAll=true;build();three.scene.updateMatrixWorld(true);
  const L=['solid TDS_Field_Prep'],v=new THREE.Vector3(),P=[0,0,0].map(()=>new THREE.Vector3());let n=0;
  three.group.traverse(o=>{const u=o.userData||{};if(!o.isMesh||u.dot||u.ghost||u.hole||u.pi==null)return;const g=o.geometry,pos=g.attributes.position;if(!pos)return;
    const idx=g.index,cnt=idx?idx.count:pos.count;
    for(let i=0;i+2<cnt;i+=3){for(let k=0;k<3;k++){P[k].fromBufferAttribute(pos,idx?idx.getX(i+k):i+k).applyMatrix4(o.matrixWorld)}
      const a=P.map(toModel),e1=vsub(a[1],a[0]),e2=vsub(a[2],a[0]),nn=vcross(e1,e2),l=Math.hypot(...nn);if(l<1e-12)continue;const f=x=>x.toFixed(4);
      L.push(` facet normal ${nn.map(x=>f(x/l)).join(' ')}`,'  outer loop',...a.map(p=>`   vertex ${p.map(f).join(' ')}`),'  endloop',' endfacet');n++}});
  L.push('endsolid TDS_Field_Prep');showAll=was;build();return n?`${L.join('\n')}\n`:''}

// ---------- flat patterns (SHOP only) ----------
// industry-standard defaults: Pittsburgh pocket = 2 x lock + 3/16 for a 5/16 lock (24 ga and lighter), flange just under the lock width
const PROF_D={pocket:0.8125,flange:0.25,gore:0.375,sd:0.5,tdc:1.375,crimp:0,bd:0.0625,scrap:15,labor:25,steel:1.25,
  hr:85,mCut:3,mBend:0.5,mRoll:3,mAsm:5,mFit:15,mMem:4,markup:25,tax:0,sW:48,sH:60,gap:0.25};
const PLAIN_K=['sW','sH','scrap','labor','steel','hr','mCut','mBend','mRoll','mAsm','mFit','mMem','markup','tax'];
const RATE_D={'26 ga galv':1.6,'24 ga galv':1.9,'22 ga galv':2.3,'20 ga galv':2.7,'18 ga galv':3.4,'16 ga galv':4.2,'Aluminum .040':3.5,'Aluminum .063':5.2,'Stainless 22 ga':7.5,'Other (see notes)':2};
// price book: buy-out items and insulation, typical supply-house prices (set your own in Shop settings)
const BOOK_D=[['flex6','Flex duct 6 in R-8, 25 ft box','box',55],['flex8','Flex duct 8 in R-8, 25 ft box','box',70],['flex10','Flex duct 10 in R-8, 25 ft box','box',90],
  ['reg','Floor or ceiling register 4 × 10 / 4 × 12','each',8],['grille','Return grille 20 × 25','each',25],['diff','Ceiling diffuser 24 × 24','each',45],['filter','Filter 20 × 25 × 1','each',6],
  ['strap','Hanger strap, 100 ft roll','roll',25],['rod','3/8 threaded rod, 10 ft','each',9],['tape','Foil tape, roll','roll',12],['mastic','Duct mastic, gallon','gal',20],['screws','#8 zip screws, box of 500','box',25],
  ['wrap6','Duct wrap R-6 (1 1/2 in)','sq ft',0.75],['wrap8','Duct wrap R-8 (2 in)','sq ft',1],['liner05','Duct liner 1/2 in','sq ft',1],['liner1','Duct liner 1 in','sq ft',1.4]].map(([k,n,u,c])=>({k,n,u,c}));
let prof=Object.assign({},PROF_D,store.prof||{});if(store.prof&&store.prof.pocket===1)prof.pocket=PROF_D.pocket; // old placeholder
prof.rate=Object.assign({},RATE_D,(store.prof||{}).rate||{});
prof.book=BOOK_D.map(d=>Object.assign({},d,(((store.prof||{}).book||[]).find(b=>b.k===d.k))||{})).concat(((store.prof||{}).book||[]).filter(b=>b&&b.k&&!BOOK_D.some(d=>d.k===b.k)));
const bookGet=k=>prof.book.find(b=>b.k===k);
// plasma settings per gauge (TDS table: OpenBuilds GRBL, torch height probe, 1.1 mm kerf). F mm/min, P pierce delay s, ph/ch mm.
// Only 16 ga F2000 is confirmed on Mike's table (his Fusion posts); thinner gauges are starting points until he test cuts.
const PL_D={'26 ga galv':{F:2500,P:0.8,ok:0},'24 ga galv':{F:2500,P:0.8,ok:0},'22 ga galv':{F:2400,P:1,ok:0},'20 ga galv':{F:2200,P:1.2,ok:0},'18 ga galv':{F:2100,P:1.5,ok:0},'16 ga galv':{F:2000,P:1.8,ok:1},
  'Aluminum .040':{F:2400,P:1,ok:0},'Aluminum .063':{F:2000,P:1.8,ok:0},'Stainless 22 ga':{F:2000,P:1.2,ok:0},'Other (see notes)':{F:2000,P:1.8,ok:0}};
// plate stock settings from the tds-plasma-gcode tool's table (not confirmed on the table)
const PL_PLATE=g=>/1\/4/.test(g)?{F:900,P:2,ph:3.8,ch:1.5,ok:0}:/3\/16/.test(g)?{F:1300,P:1.8,ph:3.5,ch:1.5,ok:0}:/1\/8/.test(g)?{F:1600,P:1.8,ph:3,ch:1.2,ok:0}:{F:2000,P:1.8,ok:0};
prof.pl={};for(const g of GAUGES)prof.pl[g]=Object.assign({},PL_D[g],((store.prof||{}).pl||{})[g]||{});
function plGet(g){if(!prof.pl[g])prof.pl[g]=Object.assign(PL_PLATE(g),((store.prof||{}).pl||{})[g]||{});return prof.pl[g]}
function unfold(b,t){
  // lay a ruled strip flat, triangle by triangle, keeping every 3D edge length
  const n=b.length,B=[[0,0]],Tt=[[0,dist(b[0],t[0])]];
  const place=(P,Q,dP,dQ)=>{const dx=Q[0]-P[0],dy=Q[1]-P[1],d=Math.hypot(dx,dy)||1e-9,a=(dP*dP-dQ*dQ+d*d)/(2*d),h=Math.sqrt(Math.max(0,dP*dP-a*a));
    const mx=P[0]+a*dx/d,my=P[1]+a*dy/d;return [mx+h*dy/d,my-h*dx/d]}; // right of P->Q
  for(let i=0;i<n-1;i++){
    const tn=dist(t[i],t[i+1])<1e-7?Tt[i]:place(B[i],Tt[i],dist(b[i],t[i+1]),dist(t[i],t[i+1]));Tt.push(tn);
    const bn=dist(b[i],b[i+1])<1e-7?B[i]:place(B[i],tn,dist(b[i],b[i+1]),dist(t[i+1],b[i+1]));B.push(bn)}
  return {B,T:Tt};
}
const allow=(role,p)=>role==='end'?({sd:prof.sd,tdc:prof.tdc,crimp:prof.crimp}[p.ends]||0):role?prof[role]||0:0;
function offsetSide(pts,d){
  if(d<=0||pts.length<2)return pts.map(q=>q.slice());
  return pts.map((q,i)=>{const a=pts[Math.max(0,i-1)],c=pts[Math.min(pts.length-1,i+1)];let dx=c[0]-a[0],dy=c[1]-a[1];const L=Math.hypot(dx,dy)||1;
    let nx=dy/L,ny=-dx/L;
    if(i>0&&i<pts.length-1){const e1=[q[0]-a[0],q[1]-a[1]],l1=Math.hypot(...e1)||1,n1=[e1[1]/l1,-e1[0]/l1];const k=Math.max(0.5,nx*n1[0]+ny*n1[1]);nx/=k;ny/=k}
    return [q[0]+nx*d,q[1]+ny*d]});
}
function stripFlat(b,t,al,p,creases,soft,roll){
  const {B,T:Tt}=unfold(b,t),n=B.length;
  const sides=[[B,al.b],[[B[n-1],Tt[n-1]],al.s1],[Tt.slice().reverse(),al.t],[[Tt[0],B[0]],al.s0]];
  const out=[];
  sides.forEach(([pts0,role])=>{const pts=pts0.filter((q,i)=>!i||Math.hypot(q[0]-pts0[i-1][0],q[1]-pts0[i-1][1])>1e-6);const d=allow(role,p);const o=offsetSide(pts,d);
    if(d>0){out.push(pts[0]);out.push(...o);out.push(pts[pts.length-1])}else out.push(...pts)});
  const poly=out.filter((q,i)=>{const r=out[(i+1)%out.length];return Math.hypot(q[0]-r[0],q[1]-r[1])>1e-6});
  const bends=[];if(creases)for(let i=1;i<n-1;i++)if(creases.has(i))bends.push([B[i],Tt[i]]);
  const along=(P,i)=>{let s=0;for(let k=1;k<=i;k++)s+=Math.hypot(P[k][0]-P[k-1][0],P[k][1]-P[k-1][1]);return s};
  const btxt=[];if(creases&&!soft)for(let i=1;i<n-1;i++)if(creases.has(i)){const x=along(B,i),y=along(Tt,i);btxt.push(Math.abs(x-y)<1/64?fr(x):`${fr(x)} / ${fr(y)}`)}
  return {B,T:Tt,polys:[poly],circles:[],bends,btxt:soft?'Brake lightly along the fan lines (BEND layer)':btxt.length?'90° at '+btxt.join(', ')+' from the seam edge'+(btxt.some(s=>s.includes('/'))?' (bottom / top)':''):roll?'Roll to shape':'Flat, no bends'};
}
function normFlat(f){
  let mx=1e9,my=1e9,Mx=-1e9,My=-1e9;const all=[...f.polys[0],...f.circles.flatMap(([x,y,r])=>[[x-r,y-r],[x+r,y+r]])];
  all.forEach(([x,y])=>{mx=Math.min(mx,x);my=Math.min(my,y);Mx=Math.max(Mx,x);My=Math.max(My,y)});
  const sh=([x,y])=>[x-mx,y-my];
  f.polys=f.polys.map(pl=>pl.map(sh));f.circles=f.circles.map(([x,y,r])=>[x-mx,y-my,r]);f.bends=f.bends.map(s=>s.map(sh));f.w=Mx-mx;f.h=My-my;
  let a=0;const pl=f.polys[0];for(let i=0;i<pl.length;i++){const q=pl[i],r=pl[(i+1)%pl.length];a+=q[0]*r[1]-r[0]*q[1]}
  f.area=Math.abs(a)/2;return f;
}
// map a 3D point on face j of a strip to its flat position (exact for flat faces)
function faceMap(b,t,B,T2,j,P){
  const e1=vsub(b[j+1],b[j]),e2=vsub(t[j],b[j]),r=vsub(P,b[j]);
  const a11=vdot(e1,e1),a12=vdot(e1,e2),a22=vdot(e2,e2),r1=vdot(r,e1),r2=vdot(r,e2),det=a11*a22-a12*a12||1e-9;
  const al=(r1*a22-r2*a12)/det,be=(r2*a11-r1*a12)/det;
  return [B[j][0]+al*(B[j+1][0]-B[j][0])+be*(T2[j][0]-B[j][0]),B[j][1]+al*(B[j+1][1]-B[j][1])+be*(T2[j][1]-B[j][1])];
}
function pieceFlats(p,pi){
  const {q,bad}=readPiece(p);if(bad.length)return {flats:[],members:[],warn:[`${pName(p,pi)}: fix its sizes first.`]};
  const out=[],warn=[],name=pName(p,pi);
  const push=(f,part,qty=1)=>{f=normFlat(f);f.part=part;f.piece=name;f.pi=pi;f.gauge=f.gauge||pGauge(p);f.qty=p.qty*qty;
    const sig=[f.w,f.h,f.area,f.polys.length,f.circles.length].map(v=>(+v).toFixed(3)).join('|');const same=out.find(o=>o.sig===sig&&o.part===part);
    if(same){same.qty+=f.qty;return}f.sig=sig;out.push(f)};
  if(p.type==='custom'){
    const legs=q.legs,L=q.L,ys=[];let y=0;
    legs.forEach(([l,a],i)=>{y+=l;if(i<legs.length-1){y-=prof.bd*Math.abs(a)/90;ys.push([y,a])}});
    push({polys:[[[0,0],[L,0],[L,Math.max(0.01,y)],[0,Math.max(0.01,y)]]],circles:[],bends:ys.map(([yy])=>[[0,yy],[L,yy]]),btxt:ys.length?ys.map(([yy,a],i)=>`${i+1}: ${fr(yy)} at ${fr(Math.abs(a))}° ${a<0?'down':'up'}`).join(', ')+' from the first edge':'No bends'},'bent part');
    return {flats:out,members:[],warn};
  }
  const g=T[p.type].geom(q);
  for(const pl of g.plates)push({polys:[pl.outline,...pl.holes],circles:pl.circles.slice(),bends:[],btxt:pl.btxt||'No bends'},pl.name||(p.type==='plate'?'sheet':'plate'),pl.qty||1);
  for(const fp of g.flatPlates||[])push({polys:[fp.outline,...(fp.holes||[])],circles:fp.circles.slice(),bends:(fp.bends||[]).map(b=>b.map(v=>v.slice())),btxt:fp.btxt||'No bends',gauge:fp.gauge},fp.name,fp.qty);
  const placed=new Set();
  g.parts.forEach(s=>{if(s.noFlat||s.ghost)return;
    if(!s.closed){push(stripFlat(s.b,s.t,s.allow,p,s.creases,s.soft,s.roll),s.name);return}
    const n=s.b.length,se=s.seams.slice().sort((a,c)=>a-c);
    se.forEach((st,k)=>{const en=se.length===1?st+n:(se[(k+1)%se.length]+(k===se.length-1?n:0));
      const idx=[];for(let i=st;i<=en;i++)idx.push(i%n);
      const cr=new Set();idx.forEach((ix,j)=>{if(j>0&&j<idx.length-1&&s.creases&&s.creases.has(ix))cr.add(j)});
      const label=s.name==='tap collar'?`tap ${s.tap+1} collar`:se.length===1?(s.name==='duct'||s.name==='pipe'?'wrap':s.name):`${s.name} ${se.length===2?'half':'side'}`;
      const sb=idx.map(i=>s.b[i]),stt=idx.map(i=>s.t[i]);
      const f=stripFlat(sb,stt,{b:s.allow.b,t:s.allow.t,s0:'pocket',s1:'flange'},p,cr,s.soft,s.roll);
      // cut the taps into the duct wall
      if(s.name!=='tap collar')g.holes.forEach((h,hi)=>{
        if(h.round){const pts=[];let ok=true;
          for(const [c,ax] of h.idx){const j=((c-st)%n+n)%n;if(j>idx.length-1){ok=false;break}const i0=Math.min(idx.length-2,Math.floor(j)),fj=j-i0;
            pts.push([f.B[i0][0]+fj*(f.B[i0+1][0]-f.B[i0][0]),ax])}
          if(ok){f.polys.push(pts);placed.add(hi)}}
        else{const j=idx.findIndex((ix,jj)=>jj<idx.length-1&&ix===h.face&&idx[jj+1]===(h.face+1)%n);
          if(j>=0){f.polys.push(h.pts.map(P=>faceMap(sb,stt,f.B,f.T,j,P)));placed.add(hi)}}});
      push(f,label)})});
  g.holes.forEach((h,hi)=>{if(!placed.has(hi))warn.push(`${name}: tap ${h.ti+1} crosses a seam, so it is not in the flat pattern. Move it or cut it by hand.`)});
  return {flats:out,members:g.members.length?memberRows(g,p.qty).map(r=>Object.assign(r,{piece:name,pi})):[],warn};
}
function dxf(f,withBends){
  const n=v=>(Math.round(v*1e5)/1e5).toString();
  const L=['999','(c) 2026 TDS Fabrication LLC. All rights reserved. TDS Field Prep cut file.','0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','9','$INSUNITS','70','1','9','$MEASUREMENT','70','0','0','ENDSEC',
    '0','SECTION','2','TABLES','0','TABLE','2','LAYER','70','2','0','LAYER','2','CUT','70','0','62','1','6','CONTINUOUS','0','LAYER','2','BEND','70','0','62','5','6','CONTINUOUS','0','ENDTAB','0','ENDSEC',
    '0','SECTION','2','ENTITIES'];
  for(const poly of f.polys)for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-6)continue;
    L.push('0','LINE','8','CUT','10',n(a[0]),'20',n(a[1]),'30','0','11',n(b[0]),'21',n(b[1]),'31','0')}
  for(const [x,y,r] of f.circles)L.push('0','CIRCLE','8','CUT','10',n(x),'20',n(y),'30','0','40',n(r));
  if(withBends)for(const [a,b] of f.bends)L.push('0','LINE','8','BEND','10',n(a[0]),'20',n(a[1]),'30','0','11',n(b[0]),'21',n(b[1]),'31','0');
  L.push('0','ENDSEC','0','EOF');return L.join('\r\n')+'\r\n';
}
let flatsNow=[],nestNow=[];
// nesting: pack every flat part of the same gauge onto sheets (shelf packing by bounding box, turned 90° when it fits better)
function nestFlats(){const SW=prof.sW,SH=prof.sH,g=prof.gap,by={},skip=[];
  flatsNow.forEach((f,fi)=>{for(let k=0;k<Math.min(f.qty,200);k++){(by[f.gauge]=by[f.gauge]||[]).push({fi,w:f.w,h:f.h})}});
  const sheets=[];
  Object.entries(by).forEach(([gauge,items])=>{
    items.forEach(it=>{const fitN=it.w<=SW&&it.h<=SH,fitR=it.h<=SW&&it.w<=SH;if(!fitN&&!fitR){it.skip=1;skip.push(flatsNow[it.fi]);return}
      it.rot=fitR&&(!fitN||it.h>it.w);if(it.rot)[it.w,it.h]=[it.h,it.w]});
    const list=items.filter(i=>!i.skip).sort((a,b)=>b.h-a.h||b.w-a.w);let cur=null;
    const newSheet=()=>{cur={gauge,parts:[],shelves:[]};sheets.push(cur)};
    list.forEach(it=>{let placed=false;
      for(const sh of sheets.filter(x=>x.gauge===gauge)){for(const r of sh.shelves){if(it.h<=r.h+1e-6&&r.x+it.w<=SW+1e-6){sh.parts.push({it,x:r.x,y:r.y});r.x+=it.w+g;placed=true;break}}
        if(placed)break;const top=sh.shelves.reduce((m,r)=>Math.max(m,r.y+r.h+g),0);if(top+it.h<=SH+1e-6){sh.shelves.push({y:top,h:it.h,x:it.w+g});sh.parts.push({it,x:0,y:top});placed=true;break}}
      if(!placed){newSheet();cur.shelves.push({y:0,h:it.h,x:it.w+g});cur.parts.push({it,x:0,y:0})}})});
  sheets.forEach(sh=>{const used=sh.parts.reduce((s,p)=>s+(flatsNow[p.it.fi].area||p.it.w*p.it.h),0);sh.use=used/(SW*SH)});
  return {sheets,skip:[...new Set(skip)]}}
function sheetFlat(sh){const f={polys:[],circles:[],bends:[],w:prof.sW,h:prof.sH};
  sh.parts.forEach(({it,x,y})=>{const src=flatsNow[it.fi],T2=it.rot?([a,b])=>[x+src.h-b,y+a]:([a,b])=>[x+a,y+b];
    src.polys.forEach(pl=>f.polys.push(pl.map(T2)));src.circles.forEach(([a,b,r])=>{const q=T2([a,b]);f.circles.push([q[0],q[1],r])});src.bends.forEach(s=>f.bends.push(s.map(T2)))});return f}
function sheetSvgN(sh){const f=sheetFlat(sh),W=prof.sW,H=prof.sH,Y=y=>(H-y).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${W+2} ${H+2}" class="fsm"><rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#9ca3af" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    +`<path fill-rule="evenodd" d="${f.polys.map(p=>'M'+p.map(q=>q[0].toFixed(2)+' '+Y(q[1])).join('L')+'Z').join('')}" fill="#e8edf0" stroke="#b91c1c" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    +f.circles.map(([x,y,r])=>`<circle cx="${x.toFixed(2)}" cy="${Y(y)}" r="${r.toFixed(2)}" fill="#fff" stroke="#b91c1c" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('')+'</svg>'}
// ---------- plasma G-code (same format as Mike's tds-plasma-gcode tool / Fusion OpenBuilds GRBL post) ----------
const KERF=1.1,PL_PH=2.5,PL_CH=1.2,PL_LEAD=4,PL_MARGIN=1;
const pArea=p=>{let a=0;for(let i=0;i<p.length-1;i++)a+=p[i][0]*p[i+1][1]-p[i+1][0]*p[i][1];return a/2};
const pIn=([x,y],p)=>{let c=false;for(let i=0;i<p.length-1;i++){const [x1,y1]=p[i],[x2,y2]=p[i+1];if((y1>y)!==(y2>y)&&x<(x2-x1)*(y-y1)/(y2-y1)+x1)c=!c}return c};
function pOffset(poly,d){const pts=poly.slice(0,-1),n=pts.length,out=[];
  for(let i=0;i<n;i++){const a=pts[(i-1+n)%n],b=pts[i],c=pts[(i+1)%n];
    let t1=[b[0]-a[0],b[1]-a[1]],l1=Math.hypot(...t1),t2=[c[0]-b[0],c[1]-b[1]],l2=Math.hypot(...t2);if(l1<1e-9||l2<1e-9)continue;t1=[t1[0]/l1,t1[1]/l1];t2=[t2[0]/l2,t2[1]/l2];
    const n1=[t1[1],-t1[0]],n2=[t2[1],-t2[0]];let bx=n1[0]+n2[0],by=n1[1]+n2[1];const bl=Math.hypot(bx,by);
    if(bl<1e-9){out.push([b[0]+n1[0]*d,b[1]+n1[1]*d]);continue}bx/=bl;by/=bl;const m=d/Math.max(bx*n1[0]+by*n1[1],1e-9);
    if(Math.abs(m)>3*Math.abs(d)){out.push([b[0]+n1[0]*d,b[1]+n1[1]*d],[b[0]+n2[0]*d,b[1]+n2[1]*d])}else out.push([b[0]+bx*m,b[1]+by*m])}
  if(out.length<3)return null;out.push(out[0]);const a0=pArea(poly),a1=pArea(out);if(a1<=0||(d<0&&a1>a0)||(d>0&&a1<a0))return null;return out}
function gcodeSheet(sh,i){const f=sheetFlat(sh),S=25.4,M=plGet(sh.gauge),PH_=M.ph||PL_PH,CH_=M.ch||PL_CH,warn=[];
  // closed loops in mm, CCW, first point repeated
  let loops=f.polys.map(p=>{const q=p.map(([x,y])=>[x*S,y*S]);const d=q.filter((v,k)=>!k||Math.hypot(v[0]-q[k-1][0],v[1]-q[k-1][1])>1e-6);if(Math.hypot(d[0][0]-d[d.length-1][0],d[0][1]-d[d.length-1][1])<1e-6)d.pop();d.push(d[0]);return d});
  f.circles.forEach(([x,y,r])=>{const R=r*S,n=Math.min(360,Math.max(16,Math.ceil(Math.PI/Math.acos(Math.max(-1,1-0.02/R))))),c=[];for(let k=0;k<n;k++){const a=2*Math.PI*k/n;c.push([x*S+R*Math.cos(a),y*S+R*Math.sin(a)])}c.push(c[0]);loops.push(c)});
  loops=loops.filter(l=>l.length>3&&Math.abs(pArea(l))>0.01).map(l=>pArea(l)>0?l:l.slice().reverse());
  const depth=loops.map((l,k)=>loops.filter((m,j)=>j!==k&&Math.abs(pArea(m))>Math.abs(pArea(l))&&pIn(l[0],m)).length);
  const C=[];let small=0,tooSmall=0;
  loops.forEach((l,k)=>{const hole=depth[k]%2===1;let o=pOffset(l,hole?-KERF/2:KERF/2);if(!o){tooSmall++;return}if(hole)o=o.slice().reverse();C.push({p:o,hole,src:l})});
  const outers=C.filter(c=>!c.hole);
  C.forEach(c=>{if(c.hole){const own=outers.filter(o=>Math.abs(pArea(o.src))>Math.abs(pArea(c.src))&&pIn(c.src[0],o.src));c.own=own.length?own.reduce((a,b)=>Math.abs(pArea(a.src))<Math.abs(pArea(b.src))?a:b):null}});
  C.forEach(c=>{const p=c.p,n=p.length-1;let k=0,best=-1;for(let j=0;j<n;j++){const L=Math.hypot(p[j+1][0]-p[j][0],p[j+1][1]-p[j][1]);if(L>best){best=L;k=j}}
    const s0=p[k],e0=p[k+1],m=[(s0[0]+e0[0])/2,(s0[1]+e0[1])/2],tl=Math.hypot(e0[0]-s0[0],e0[1]-s0[1]),t=[(e0[0]-s0[0])/tl,(e0[1]-s0[1])/tl],nr=[t[1],-t[0]];let L=PL_LEAD,pc;
    if(c.hole){const cx=p.slice(0,-1).reduce((a,q)=>a+q[0],0)/n,cy=p.slice(0,-1).reduce((a,q)=>a+q[1],0)/n,req=Math.sqrt(Math.abs(pArea(p))/Math.PI);L=Math.min(PL_LEAD*0.75,req*0.6);pc=[m[0]+nr[0]*L,m[1]+nr[1]*L];
      if(!pIn(pc,p)||req<4)pc=pIn([cx,cy],p)?[cx,cy]:pc;if(req<2.5)small++}else pc=[m[0]+nr[0]*L,m[1]+nr[1]*L];
    c.start=m;c.pierce=pc;c.seq=p.slice(k+1,-1).concat(p.slice(0,k+1),[m]);c.over=[m[0]+t[0],m[1]+t[1]]});
  if(tooSmall)warn.push(`${tooSmall} hole${tooSmall>1?'s':''} too small for the kerf, left out. Drill ${tooSmall>1?'them':'it'}.`);
  if(small)warn.push(`${small} hole${small>1?'s':''} about 1/4 in or smaller. Plasma may not cut ${small>1?'these':'this'} clean; think about drilling.`);
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),order=[];let pos=[0,0];const pend=outers.slice();
  while(pend.length){let o=pend.reduce((a,b)=>dist(pos,a.pierce)<=dist(pos,b.pierce)?a:b);pend.splice(pend.indexOf(o),1);const hs=C.filter(c=>c.hole&&c.own===o);
    while(hs.length){const h=hs.reduce((a,b)=>dist(pos,a.pierce)<=dist(pos,b.pierce)?a:b);hs.splice(hs.indexOf(h),1);order.push(h);pos=h.start}order.push(o);pos=o.start}
  const ord=C.filter(c=>c.hole&&!c.own).concat(order);if(!ord.length)return null;
  const ax=ord.flatMap(c=>c.p.map(q=>q[0]).concat(c.pierce[0])),ay=ord.flatMap(c=>c.p.map(q=>q[1]).concat(c.pierce[1]));
  const ox=PL_MARGIN-Math.min(...ax),oy=PL_MARGIN-Math.min(...ay),W=Math.max(...ax)-Math.min(...ax)+PL_MARGIN,H=Math.max(...ay)-Math.min(...ay)+PL_MARGIN;
  if(W>60*S||H>60*S)warn.push(`Layout is ${fr(W/S)} × ${fr(H/S)} in, bigger than the 60 × 60 table.`);
  const fm=v=>Math.abs(v)<5e-4?'0':v.toFixed(3).replace(/\.?0+$/,'').replace(/^-0$/,'0'),shf=q=>[q[0]+ox,q[1]+oy],F=Math.round(M.F),nm=sheetName(sh,i).replace(/\.dxf$/,'');
  const nH=ord.filter(c=>c.hole).length,nP=ord.length-nH;
  const hdr=['(Made by TDS Field Prep Shop - Fusion OpenBuilds GRBL post format)','(© 2026 TDS Fabrication LLC. All rights reserved.)','(OpenBuilds CNC : GRBL/BlackBox)','(Units = mm)','(Laser UsePierce = true)','',
    `(Program Name : ${nm.replace(/[()]/g,'')})`,`(Stock : XxYxZ : ${W.toFixed(0)}x${H.toFixed(0)} mm = ${(W/S).toFixed(2)} x ${(H/S).toFixed(2)} in)`,`(Material : ${sh.gauge})`,
    `(Contours : ${nP} parts, ${nH} holes - holes cut first)`,`(  Tool 1: Plasma Cutter, kerf ${KERF} mm - kerf comp applied in the path)`,'','G90 G94 G17','G21','',
    `(plasma pierce height ${PH_})`,'(plasma topHeight 0)',`(plasma cutHeight ${CH_})`,`(plasma pierceTime ${M.P})`];
  if(!M.ok)hdr.push(`(feed ${F} mm/min is a STARTING POINT - not confirmed on this table)`);
  hdr.push('','G54','(Plasma cutting with GRBL.)','(Using torch height probe and pierce delay.)','G53 G0 Z-10');
  const body=[];let cut=0;
  ord.forEach((c,k)=>{const pz=shf(c.pierce);
    if(!k)body.push(`G0 X${fm(pz[0])} Y${fm(pz[1])} F2000`,`G0 X${fm(pz[0])} Y${fm(pz[1])} Z15`);else body.push(`G0 X${fm(pz[0])} Y${fm(pz[1])}`);
    body.push(`G0 Z${fm(PH_)}`,'','G38.2 Z-15 F100','G10 L20 P0 Z-5',`G0 X${fm(pz[0])} Y${fm(pz[1])} Z${fm(PH_)}  ; force position after probe and move to pierceheight`,!k?'M3 S1000':'M3',`G4 P${M.P}`,`G1 Z${fm(CH_)} F${F}`);
    let last=c.pierce;const go=q=>{cut+=dist(last,q);last=q;const r=shf(q);return `X${fm(r[0])} Y${fm(r[1])}`};
    body.push('G1 '+go(c.start));c.seq.forEach(q=>body.push(go(q)));body.push(go(c.over));body.push('M5',k<ord.length-1?'G0 Z5':'G0 Z15')});
  const txt=hdr.concat(body,['','M5','G53 G0 Z-10','G0 X0 Y0','M30']).join('\n')+'\n';
  return {txt,name:nm+'.gcode',parts:nP,holes:nH,pierces:ord.length,cutIn:cut/S,min:cut/F+ord.length*(M.P+3)/60,F,ok:!!M.ok,warn,W:W/S,H:H/S,ord,ox,oy}}
// toolpath preview: cut paths red, rapids dashed grey, pierce dots
function gcodeSvg(G){const S=25.4,W=G.W,H=G.H,Y=y=>(H-y).toFixed(2),pt=q=>[(q[0]+G.ox)/S,(q[1]+G.oy)/S];let rap='',cut='',dots='',pos=[0,0];
  G.ord.forEach(c=>{const pz=pt(c.pierce);rap+=`M${pos[0].toFixed(2)} ${Y(pos[1])}L${pz[0].toFixed(2)} ${Y(pz[1])}`;cut+='M'+[c.pierce,c.start,...c.seq,c.over].map(q=>{const r=pt(q);return r[0].toFixed(2)+' '+Y(r[1])}).join('L');dots+=`<circle cx="${pz[0].toFixed(2)}" cy="${Y(pz[1])}" r="${(Math.max(W,H)/150).toFixed(2)}" fill="#16a34a"/>`;pos=pt(c.over)});
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${(W+2).toFixed(2)} ${(H+2).toFixed(2)}" class="fbig"><rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="#fff" stroke="#9ca3af" vector-effect="non-scaling-stroke"/><path d="${rap}" fill="none" stroke="#9ca3af" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><path d="${cut}" fill="none" stroke="#b91c1c" stroke-width="1.3" vector-effect="non-scaling-stroke"/>${dots}</svg>`}
const sheetName=(sh,i)=>`${fileBase()}_sheet${i+1}_${sh.gauge.replace(/[^A-Za-z0-9]+/g,'-')}.dxf`;
let gcNow=null;
function openGc(i){const sh=nestNow[i],G=gcNow=gcodeSheet(sh,i);if(!G)return;
  $('gcT').textContent=`Sheet ${i+1} · ${sh.gauge} · plasma code`;$('gcBox').innerHTML=gcodeSvg(G);
  $('gcInfo').innerHTML=`<b>${fr(G.W)} × ${fr(G.H)} in</b> · ${G.parts} parts, ${G.holes} holes, ${G.pierces} pierces · ${Math.round(G.cutIn)} in of cut, about ${Math.ceil(G.min)} min at F${G.F} mm/min`+(G.ok?' (feed set by you)':' <span class="a-warn">(feed is a starting point, not tested on your table)</span>')+
    G.warn.map(w=>`<br><span class="a-warn">${esc(w)}</span>`).join('')+'<br>Holes cut before their part. Kerf 1.1 mm is built into the path. Set zero about 1/4 in inside the sheet corner, and dry run first in OpenBuilds CONTROL.';
  $('gcMsg').textContent='';$('gcDlg').showModal()}
function plRows(){const used=[...new Set(nestNow.map(s=>s.gauge))];$('plBox').innerHTML=used.length?'<div class="row">'+used.map(g=>`<div><label>${esc(g)}: feed mm/min</label><input data-pg="${esc(g)}" data-pk="F" inputmode="decimal" value="${plGet(g).F}"></div><div><label>pierce delay, sec</label><input data-pg="${esc(g)}" data-pk="P" inputmode="decimal" value="${plGet(g).P}"></div>`).join('')+'</div>':''}
function renderNest(){const N=nestFlats();nestNow=N.sheets;if($('fabBox'))fabUI();
  $('nestBox').innerHTML=N.sheets.map((sh,i)=>`<div class="fcard"><div class="fprev">${sheetSvgN(sh)}</div><div class="fmeta"><b>Sheet ${i+1} · ${esc(sh.gauge)}</b><small>${sh.parts.length} parts · ${Math.round(sh.use*100)}% used · ${fr(prof.sW)} × ${fr(prof.sH)}</small>
    <span class="fbtns"><button class="pri" data-gc="${i}">Plasma code</button><button data-sheet="${i}">DXF</button></span></div></div>`).join('')||'<p class="hint">No sheet metal parts to nest.</p>';
  $('nestWarn').innerHTML=N.skip.length?`<p class="warn">Too big for a ${fr(prof.sW)} × ${fr(prof.sH)} sheet, cut on their own: ${N.skip.map(f=>esc(`P${f.pi+1} ${f.part}`)).join(', ')}</p>`:'';
  $('nestSum').textContent=N.sheets.length?`${N.sheets.length} sheet${N.sheets.length>1?'s':''}, ${Math.round(N.sheets.reduce((s,x)=>s+x.use,0)/N.sheets.length*100)}% used on average.`:'';if(!$('plBox').contains(document.activeElement))plRows()}
// flat pattern drawing: cut lines solid, bend lines dashed blue, holes; big view adds overall dimensions
function flatSvg(f,big){const P=f.polys.flat().concat(f.circles.flatMap(([x,y,r])=>[[x-r,y-r],[x+r,y+r]]));if(!P.length)return '';
  let x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[0])),y0=Math.min(...P.map(p=>p[1])),y1=Math.max(...P.map(p=>p[1]));
  const W=x1-x0||1,H=y1-y0||1,m=big?Math.max(W,H)*0.12+2:Math.max(W,H)*0.04,X=x=>(x-x0).toFixed(3),Y=y=>(y1-y).toFixed(3),ts=Math.max(W,H)*(big?0.035:0);
  let o=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(-m).toFixed(2)} ${(-m).toFixed(2)} ${(W+2*m).toFixed(2)} ${(H+2*m).toFixed(2)}" class="${big?'fbig':'fsm'}">`;
  o+=`<path fill-rule="evenodd" d="${f.polys.map(p=>'M'+p.map(q=>X(q[0])+' '+Y(q[1])).join('L')+'Z').join('')}" fill="#e8edf0" stroke="#b91c1c" stroke-width="${big?1.6:1.2}" vector-effect="non-scaling-stroke"/>`;
  o+=f.circles.map(([x,y,r])=>`<circle cx="${X(x)}" cy="${Y(y)}" r="${r.toFixed(3)}" fill="#fff" stroke="#b91c1c" stroke-width="${big?1.6:1.2}" vector-effect="non-scaling-stroke"/>`).join('');
  o+=f.bends.map(([a,b])=>`<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="#2563eb" stroke-width="${big?1.4:1}" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`).join('');
  if(big){const d=m*0.45,st='stroke="#111" stroke-width="1" vector-effect="non-scaling-stroke"',tx=`font-size="${ts.toFixed(2)}" font-family="Barlow,sans-serif" font-weight="700" fill="#111" text-anchor="middle"`;
    o+=`<line x1="0" y1="${(H+d).toFixed(2)}" x2="${W.toFixed(2)}" y2="${(H+d).toFixed(2)}" ${st}/><line x1="0" y1="${H.toFixed(2)}" x2="0" y2="${(H+d*1.4).toFixed(2)}" ${st}/><line x1="${W.toFixed(2)}" y1="${H.toFixed(2)}" x2="${W.toFixed(2)}" y2="${(H+d*1.4).toFixed(2)}" ${st}/>`;
    o+=`<text x="${(W/2).toFixed(2)}" y="${(H+d+ts*1.2).toFixed(2)}" ${tx}>${fr(W)}</text>`;
    o+=`<line x1="${(-d).toFixed(2)}" y1="0" x2="${(-d).toFixed(2)}" y2="${H.toFixed(2)}" ${st}/><line x1="0" y1="0" x2="${(-d*1.4).toFixed(2)}" y2="0" ${st}/><line x1="0" y1="${H.toFixed(2)}" x2="${(-d*1.4).toFixed(2)}" y2="${H.toFixed(2)}" ${st}/>`;
    o+=`<text x="${(-d-ts*0.5).toFixed(2)}" y="${(H/2).toFixed(2)}" ${tx} transform="rotate(-90 ${(-d-ts*0.5).toFixed(2)} ${(H/2).toFixed(2)})">${fr(H)}</text>`}
  return o+'</svg>'}
function viewFlat(i){const f=flatsNow[i];if(!f)return;$('flatT').textContent=`P${f.pi+1} ${f.part} ×${f.qty}`;
  $('flatInfo').textContent=`${f.piece} · ${f.gauge} · flat ${fr(f.w)} × ${fr(f.h)} in`+(f.btxt?` · ${f.btxt}`:'')+(f.circles.length?` · ${f.circles.length} hole${f.circles.length>1?'s':''}`:'');
  $('flatBox').innerHTML=flatSvg(f,true);$('flatDlg').dataset.i=i;$('flatPrev').disabled=i<=0;$('flatNext').disabled=i>=flatsNow.length-1;if(!$('flatDlg').open)$('flatDlg').showModal()}
const flatName=f=>{const same=flatsNow.filter(o=>o.pi===f.pi&&o.part===f.part),k=same.length>1?String.fromCharCode(65+same.indexOf(f)):'';return `${fileBase()}_P${f.pi+1}_${f.part.replace(/[^A-Za-z0-9]+/g,'-')}${k}_x${f.qty}.dxf`};
function renderCut(){
  const all=job.pieces.map((p,i)=>pieceFlats(p,i));flatsNow=all.flatMap(a=>a.flats);const mem=memNow=all.flatMap(a=>a.members),warn=all.flatMap(a=>a.warn);
  const sheets=flatsNow.reduce((s,f)=>s+f.qty,0);
  $('cutSum').innerHTML=[['Job',job.name||'untitled'],['Tech',job.tech||'–'],['Pieces',job.pieces.reduce((s,p)=>s+p.qty,0)],['Flat parts to cut',sheets],['Stock cuts',mem.reduce((s,m)=>s+m.n,0)]].map(([a,b])=>`<div>${a}<b>${esc(b)}</b></div>`).join('');
  $('cutWarn').innerHTML=warn.map(x=>`<p class="warn">${esc(x)}</p>`).join('');
  $('dxfBtns').innerHTML=flatsNow.map((f,i)=>`<div class="fcard"><button class="fprev" data-fview="${i}" aria-label="View flat pattern P${f.pi+1} ${esc(f.part)} large">${flatSvg(f,false)}</button>
    <div class="fmeta"><b>P${f.pi+1} ${esc(f.part)} ×${f.qty}</b><small>${esc(f.piece)} · ${esc(f.gauge)}</small><small>Flat ${fr(f.w)} × ${fr(f.h)}${f.btxt?' · '+esc(f.btxt):''}${Math.max(f.w,f.h)>60?' · over 60, nest at 45°':''}</small>
    <span class="fbtns"><button data-fview="${i}">View large</button><button class="pri" data-dxf="${i}">Save DXF</button></span></div></div>`).join('')||'<p class="hint">No sheet metal parts in this job.</p>';
  $('cut').tBodies[0].innerHTML=flatsNow.map(f=>`<tr><td><b>P${f.pi+1}</b> ${esc(f.piece)}<small>${esc(f.part)}</small></td><td>${f.qty}</td><td>${esc(f.gauge)}</td><td>${fr(f.w)} × ${fr(f.h)}</td><td>${esc(f.btxt)}</td></tr>`).join('');
  $('memBox').hidden=!mem.length;
  $('mem').tBodies[0].innerHTML=mem.map(m=>`<tr><td><b>P${m.pi+1}</b> ${esc(m.piece)}<small>${esc(m.name)}</small></td><td>${esc(STOCK[m.s].n)}</td><td>${fr(m.len)}</td><td>${esc(m.cut)}</td><td>${m.n}</td></tr>`).join('');
  renderNest();
  // quote helper: material from flat sizes and stock, labor by operation, markup and tax
  const Q=quoteCalc();quoteNow=Q;
  $('quote').tBodies[0].innerHTML=Q.gauges.map(r=>`<tr><td>${esc(r.g)}</td><td>${r.sq.toFixed(1)} sq ft</td><td>${r.lb.toFixed(0)} lb</td><td>${money(r.c)}</td></tr>`).join('')
    +(Q.steelLb>0?`<tr><td>Structural stock</td><td>${Q.steelFt.toFixed(1)} ft</td><td>${Q.steelLb.toFixed(0)} lb</td><td>${money(Q.steel)}</td></tr>`:'')+Q.ins.rows.map(r=>`<tr><td>${esc(r.n)}</td><td>${r.sq.toFixed(1)} sq ft</td><td></td><td>${money(r.c)}</td></tr>`).join('')+(Q.buy?`<tr><td>Buy-out items</td><td>${(job.buy||[]).length} line${(job.buy||[]).length===1?'':'s'}</td><td></td><td>${money(Q.buy)}</td></tr>`:'');buyUI();
  $('quote').tFoot.innerHTML=`<tr><td colspan="3">Material</td><td>${money(Q.mat)}</td></tr>
    <tr><td colspan="3">Labor, ${Q.hrs.toFixed(1)} hr at ${money(prof.hr)}/hr <small style="display:block;font-weight:400">${esc(Q.labTxt)}</small></td><td>${money(Q.lab)}</td></tr>
    <tr><td colspan="3">Markup ${prof.markup}%</td><td>${money(Q.mk)}</td></tr>${prof.tax?`<tr><td colspan="3">Sales tax ${prof.tax}% on material</td><td>${money(Q.tx)}</td></tr>`:''}
    <tr><th colspan="3">Quote total</th><th>${money(Q.total)}</th></tr>`;
}
const money=v=>'$'+(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
let quoteNow=null,memNow=[];
// insulation cost; filled in by the insulation feature (wrap outside, liner inside)
function insCalc(){const by={};job.pieces.forEach((p,i)=>{const I=insOf(p);if(!I)return;const it=bookGet(I.k);if(!it)return;const sq=insArea(p,i)*Math.max(1,p.qty)*(1+prof.scrap/100);(by[I.k]=by[I.k]||{n:it.n,sq:0,c:0});by[I.k].sq+=sq;by[I.k].c+=sq*it.c});
  const rows=Object.values(by);return {rows,c:rows.reduce((s,r)=>s+r.c,0)}}
function buyUI(){const B=job.buy||[];
  $('buyBox').innerHTML=B.length?`<table class="stack buyt"><thead><tr><th>Item</th><th>Qty</th><th>Each</th><th>Total</th><th></th></tr></thead><tbody>${B.map((b,i)=>`<tr><td><input data-bi="${i}" data-bf="n" value="${esc(b.n)}" aria-label="Item"></td><td><input data-bi="${i}" data-bf="q" inputmode="decimal" value="${b.q}" aria-label="Qty"></td><td><input data-bi="${i}" data-bf="c" inputmode="decimal" value="${b.c}" aria-label="Each"></td><td>${money(b.q*b.c)}</td><td><button data-bdel="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</tbody></table>`:'<p class="hint">No buy-out items yet.</p>';
  $('buyPick').innerHTML='<option value="">+ Add from price book…</option>'+prof.book.map(b=>`<option value="${esc(b.k)}">${esc(b.n)} (${money(b.c)}/${esc(b.u)})</option>`).join('')+'<option value="_">Something else (type it in)</option>'}
function buyAdd(k,q=1){job.buy=job.buy||[];const it=bookGet(k);if(it){const ex=job.buy.find(b=>b.k===k);if(ex)ex.q=+ex.q+q;else job.buy.push({k,n:it.n,q,c:it.c})}else job.buy.push({k:'',n:'',q,c:0});save()}
function buySuggest(){const P=job.pieces,cnt=t=>P.filter(p=>p.type===t).reduce((s,p)=>s+p.qty,0);let n=0;const add=(k,q)=>{if(q>0){buyAdd(k,q);n++}};
  add('reg',cnt('boot'));
  const flex={};P.filter(p=>p.type==='union'&&/flex/.test(p.style||'')).forEach(p=>{const d=p.D||6,k=d<=6?'flex6':d<=8?'flex8':'flex10';flex[k]=(flex[k]||0)+p.qty*Math.max(5,(p.L||60)/12)});
  for(const [k,ft] of Object.entries(flex))add(k,Math.ceil(ft/25));
  add('strap',P.some(p=>p.type==='hanger'&&p.style==='strap')?1:0);
  const trap=P.filter(p=>p.type==='hanger'&&p.style==='trap').reduce((s,p)=>s+p.qty,0);add('rod',Math.ceil(trap*2*((P.find(p=>p.style==='trap')||{}).drop||30)/120));
  const runs=P.filter(p=>RUN_TYPES.includes(p.type)).length;add('tape',Math.ceil(runs/10));add('mastic',Math.ceil(runs/15));add('screws',runs?1:0);
  if(!n)say('Nothing to suggest for this job.');else say(`Added ${n} suggested line${n>1?'s':''}. Check the counts.`);renderCut()}
function bookUI(){$('bookBox').innerHTML=prof.book.map((b,i)=>`<div class="row3"><div><label>Item</label><input data-pbi="${i}" data-pbf="n" value="${esc(b.n)}"></div><div><label>Unit</label><input data-pbi="${i}" data-pbf="u" value="${esc(b.u)}"></div><div><label>$ each</label><input data-pbi="${i}" data-pbf="c" inputmode="decimal" value="${b.c}"></div></div>`).join('')}
const ASM_STRAIGHT=['rect','pipe','union','cap','damper'],ASM_NONE=['plate','custom','door'];
// minutes for one piece: cut each flat part, bend, roll, then assemble (or cut and weld stock)
function pieceMinutes(p,pi){const fl=flatsNow.filter(f=>f.pi===pi),ms=memNow.filter(m=>m.pi===pi),n=Math.max(1,p.qty);let m=0;
  fl.forEach(f=>{const k=f.qty/n;m+=k*(prof.mCut+(f.bends||[]).length*prof.mBend+(/roll/i.test(f.btxt||'')?prof.mRoll:0))});
  ms.forEach(x=>{m+=x.n/n*prof.mMem});
  if(!ASM_NONE.includes(p.type)&&!T[p.type].frame)m+=ASM_STRAIGHT.includes(p.type)?prof.mAsm:prof.mFit;return m}
function quoteCalc(){const sc=1+prof.scrap/100,by={},per=job.pieces.map(()=>({mat:0,min:0}));
  flatsNow.forEach(f=>{const a=f.w*f.h*f.qty/144*sc,c=a*(prof.rate[f.gauge]||0);if(LBS[f.gauge]){const g=by[f.gauge]||(by[f.gauge]={sq:0,lb:0,c:0});g.sq+=a;g.lb+=a*(LBS[f.gauge]||1);g.c+=c}if(per[f.pi])per[f.pi].mat+=c});
  let steelLb=0,steelFt=0;memNow.forEach(m=>{const lb=m.n*m.len/12*STOCK[m.s].lb*sc;steelLb+=lb;steelFt+=m.n*m.len/12;if(per[m.pi])per[m.pi].mat+=lb*prof.steel});
  const steel=steelLb*prof.steel,gauges=Object.entries(by).map(([g,v])=>Object.assign({g},v));
  job.pieces.forEach((p,i)=>{per[i].min=pieceMinutes(p,i)*Math.max(1,p.qty)});
  const buy=(job.buy||[]).reduce((s,b)=>s+(+b.q||0)*(+b.c||0),0),ins=insCalc(),mat=gauges.reduce((s,g)=>s+g.c,0)+steel+buy+ins.c,min=per.reduce((s,x)=>s+x.min,0),hrs=min/60,lab=hrs*prof.hr,mk=(mat+lab)*prof.markup/100,tx=mat*(1+prof.markup/100)*prof.tax/100;
  const nf=flatsNow.reduce((s,f)=>s+f.qty,0),nb=flatsNow.reduce((s,f)=>s+f.qty*(f.bends||[]).length,0);
  return {gauges,steel,steelLb,steelFt,buy,ins,mat,hrs,lab,mk,tx,total:mat+lab+mk+tx,per,labTxt:`${nf} flat parts cut, ${nb} bends, ${job.pieces.reduce((s,p)=>s+p.qty,0)} pieces assembled`}}
// customer quote: one priced line per piece, ready to print or save as PDF
function custQuote(){const Q=quoteNow||quoteCalc(),k=1+prof.markup/100,d=new Date();bumpStatus('quoted');
  const rows=job.pieces.map((p,i)=>{const line=(Q.per[i].mat+Q.per[i].min/60*prof.hr)*k,n=Math.max(1,p.qty),dm=T[p.type].dims(readPiece(p).q).slice(0,3).map(r=>r[0]+' '+r[1]).join(' · ');
    return `<tr><td>${i+1}</td><td><b>${esc(pName(p,i))}</b><small>${esc(dm)}</small></td><td>${n}</td><td>${money(line/n)}</td><td>${money(line)}</td></tr>`}).join('')
    +Q.ins.rows.map(r=>`<tr><td></td><td><b>${esc(r.n)}</b><small>${r.sq.toFixed(0)} sq ft</small></td><td>1</td><td>${money(r.c*k)}</td><td>${money(r.c*k)}</td></tr>`).join('')
    +(job.buy||[]).filter(b=>b.q>0).map(b=>`<tr><td></td><td><b>${esc(b.n)}</b></td><td>${b.q}</td><td>${money(b.c*k)}</td><td>${money(b.q*b.c*k)}</td></tr>`).join('');
  const sub=(Q.mat+Q.lab)*k;
  $('custQ').innerHTML=`<div class="cqhead"><img src="${document.querySelector('header img').src}" alt="TDS Fabrication"><div><h2>Quote</h2><p>No. ${esc(job.id.toUpperCase())} · ${d.toLocaleDateString()}</p></div></div>
    <table class="cqinfo"><tr><td>Customer</td><td>${esc(job.cust||'')}</td><td>Job</td><td>${esc(job.name||'')}</td></tr><tr><td>Site</td><td>${esc(job.site||'')}</td><td>Needed by</td><td>${esc(job.need||'')}</td></tr></table>
    <table class="cqt"><thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Each</th><th>Total</th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td colspan="4">Subtotal</td><td>${money(sub)}</td></tr>${prof.tax?`<tr><td colspan="4">Sales tax ${prof.tax}%</td><td>${money(Q.tx)}</td></tr>`:''}<tr><th colspan="4">Total</th><th>${money(sub+Q.tx)}</th></tr></tfoot></table>
    <p class="hint">Galvanized sheet metal fabricated to the sizes shown. Prices good for 30 days. Delivery and installation not included unless listed.</p>
    <p class="hint">${esc(COPY)}</p>`;
  printOnly()}
// prints only #custQ (customer quote, labels, work order)
function printOnly(cls=''){document.body.classList.add('cq');if(cls)document.body.classList.add(cls);const done=()=>{document.body.classList.remove('cq');if(cls)document.body.classList.remove(cls);removeEventListener('afterprint',done)};addEventListener('afterprint',done);window.print();setTimeout(done,60000)}
// ---------- part labels and shop work order ----------
function qrSvg(txt){try{const q=qrcode(0,'M');q.addData(unescape(encodeURIComponent(txt)));q.make();const n=q.getModuleCount();let d='';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))d+=`M${c} ${r}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n+4} ${n+4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n+4}" height="${n+4}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}catch(e){return ''}}
function labelList(){const L=[];flatsNow.forEach(f=>{const n=Math.min(f.qty,200);for(let k=1;k<=n;k++)L.push({f,k,n})});return L}
function printLabels(){const L=labelList(),jn=job.name||'Untitled job',no=job.id.toUpperCase();
  $('custQ').innerHTML=`<div class="lbls">`+L.map(({f,k,n})=>{const p=job.pieces[f.pi],sz=T[p.type].dims(readPiece(p).q).slice(0,2).map(r=>r[1]).join(' · ');
    const txt=`TDS Fabrication\nJob ${no}: ${jn}\nPiece ${f.pi+1} of ${job.pieces.length}: ${f.piece}\nPart: ${f.part} (${k} of ${n})\n${f.gauge} · ${fr(f.w)} x ${fr(f.h)} flat`;
    return `<div class="lbl"><div class="lq">${qrSvg(txt)}</div><div class="lt"><b class="lp">P${f.pi+1}</b><b>${esc(f.piece)}</b><span>${esc(f.part)} · ${k} of ${n}</span><span>${esc(sz)}</span><span>${esc(f.gauge)}</span><small>${esc(jn)} · ${esc(no)}</small></div></div>`}).join('')+`</div>`;
  printOnly('lblp')}
const FAB_ST=['Cut','Formed','Assembled','Checked'];
function fabUI(){const F=job.fab||{};
  $('fabBox').innerHTML=job.pieces.map((p,i)=>{const v=F[p.id]||0;return `<div class="fabrow"><span><b>${i+1}</b> ${esc(pName(p,i))}${p.qty>1?` ×${p.qty}`:''}</span><span class="fabst">${FAB_ST.map((s,k)=>`<button data-fab="${i}" data-st="${k+1}" aria-pressed="${v>k}">${v>k?'✓ ':''}${s}</button>`).join('')}</span></div>`}).join('');
  const n=job.pieces.length,done=job.pieces.filter(p=>(F[p.id]||0)>=3).length;$('fabSum').textContent=`${done} of ${n} pieces assembled.`}
function setFab(i,st){if(job.example){say('Examples are look only. Tap Keep as my job first.');return}const p=job.pieces[i];job.fab=job.fab||{};job.fab[p.id]=(job.fab[p.id]||0)===st?st-1:st;save();
  if(Object.values(job.fab).some(v=>v>0))bumpStatus('fab');if(job.pieces.every(q=>(job.fab[q.id]||0)>=3))bumpStatus('done');fabUI()}
function printWO(){const F=job.fab||{},d=new Date(),box='<span class="wob"></span>';
  $('custQ').innerHTML=`<div class="cqhead"><img src="${document.querySelector('header img').src}" alt="TDS Fabrication"><div><h2>Shop work order</h2><p>No. ${esc(job.id.toUpperCase())} · printed ${d.toLocaleDateString()}</p></div></div>
  <table class="cqinfo"><tr><td>Job</td><td>${esc(job.name||'')}</td><td>Customer</td><td>${esc(job.cust||'')}</td></tr><tr><td>Site</td><td>${esc(job.site||'')}</td><td>Needed by</td><td>${esc(job.need||'')}</td></tr><tr><td>Tech</td><td>${esc([job.tech,job.phone].filter(Boolean).join(' · '))}</td><td>Status</td><td>${esc(STATUS_N[job.status||'new'])}</td></tr></table>
  ${job.notes?`<p><b>Notes:</b> ${esc(job.notes)}</p>`:''}
  <table class="cqt wot"><thead><tr><th>#</th><th>Piece</th><th>Qty</th><th>Gauge</th><th>Flat parts</th>${FAB_ST.map(s=>`<th>${s}</th>`).join('')}</tr></thead><tbody>${job.pieces.map((p,i)=>{const fl=flatsNow.filter(f=>f.pi===i),v=F[p.id]||0,dm=T[p.type].dims(readPiece(p).q).slice(0,3).map(r=>r[0]+' '+r[1]).join(' · ');
    return `<tr><td>${i+1}</td><td><b>${esc(pName(p,i))}</b><small>${esc(dm)}</small></td><td>${p.qty}</td><td>${esc(fl[0]?fl[0].gauge:pGauge(p))}</td><td>${fl.reduce((s,f)=>s+f.qty,0)||'–'}</td>${FAB_ST.map((s,k)=>`<td>${v>k?'✓':box}</td>`).join('')}</tr>`}).join('')}</tbody></table>
  ${nestNow.length?`<h3>Sheets to cut</h3><table class="cqt wot"><thead><tr><th>Sheet</th><th>Gauge</th><th>Parts</th><th>Cut</th></tr></thead><tbody>${nestNow.map((s,i)=>`<tr><td>${i+1}</td><td>${esc(s.gauge)}</td><td>${s.parts.length}</td><td>${box}</td></tr>`).join('')}</tbody></table>`:''}
  <p style="margin-top:18px">Checked by ____________________ &nbsp; Date __________</p><p class="hint">${esc(COPY)}</p>`;
  printOnly()}
function fillProf(){bookUI();
  for(const k of Object.keys(PROF_D)){const el=$('s_'+k);if(el)el.value=PLAIN_K.includes(k)?prof[k]:fr(prof[k])}
  $('rateBox').innerHTML='<div class="row">'+GAUGES.map((g,i)=>`<div><label for="r_${i}">${esc(g)} $/sq ft</label><input id="r_${i}" data-g="${esc(g)}" inputmode="decimal" value="${prof.rate[g]}"></div>`).join('')+'</div>';
}
function initShop(){
  fillProf();
  $('pCut').addEventListener('input',e=>{const t=e.target;
    if(t.id&&t.id.startsWith('s_')){const v=parse(t.value);if(isFinite(v)&&v>=0)prof[t.id.slice(2)]=v}
    else if(t.dataset.g){const v=parse(t.value);if(isFinite(v)&&v>=0)prof.rate[t.dataset.g]=v}else return;
    store.prof=prof;save();renderCut()});
  $('sReset').addEventListener('click',()=>{prof=Object.assign({},PROF_D,{rate:Object.assign({},RATE_D),pl:JSON.parse(JSON.stringify(PL_D)),book:JSON.parse(JSON.stringify(BOOK_D))});store.prof=prof;save();fillProf();renderCut()});
  $('cqBtn').addEventListener('click',custQuote);
  $('lblBtn').addEventListener('click',printLabels);
  // test cuts: measured vs intended, then correct the allowance (whole numbers to the nearest 1/32)
  const r32=v=>Math.round(v*32)/32,useP=(k,v,msg,el)=>{const old=prof[k];prof[k]=Math.max(0,r32(v));store.prof=prof;save();fillProf();renderCut();$(el).textContent=`${msg}: ${fr(old)} → ${fr(prof[k])} in. Saved.`};
  $('tcDxf').addEventListener('click',async()=>{const tp=Object.assign(newPiece('rect'),{W:12,H:8,L:12,split:2,ends:'sd',label:'Test piece',qty:1,taps:[]}),fl=pieceFlats(tp,0).flats;let x=0;const f={polys:[],circles:[],bends:[]};
    fl.forEach(a=>{for(let k=0;k<a.qty;k++){a.polys.forEach(p=>f.polys.push(p.map(([u,v])=>[u+x,v])));a.bends.forEach(b=>f.bends.push(b.map(([u,v])=>[u+x,v])));x+=a.w+1}});
    $('tcSeamMsg').textContent=await saveFile('TDS_test_piece_12x8x12.dxf',dxf(f,$('bendLayer').checked),'application/dxf')});
  $('tcSeam').addEventListener('click',()=>{const W=parse($('tcW').value),H=parse($('tcH').value),L=parse($('tcL').value),m=[];
    if(isFinite(W)&&isFinite(H)&&W>6&&H>4){const e=2*(W-12)+2*(H-8);const old=prof.pocket;prof.pocket=Math.max(0.25,r32(prof.pocket-e/2));m.push(`Pittsburgh pocket ${fr(old)} → ${fr(prof.pocket)}`)}
    if(isFinite(L)&&L>6){const old=prof.sd;prof.sd=Math.max(0,r32(prof.sd-(L-12)/2));m.push(`S and drive ${fr(old)} → ${fr(prof.sd)}`)}
    if(!m.length){$('tcSeamMsg').textContent='Type the measured width and height, and the length if you have it.';return}
    store.prof=prof;save();fillProf();renderCut();$('tcSeamMsg').textContent=m.join(' · ')+' in. Saved. Cut another test piece to check.'});
  $('tcTdc').addEventListener('click',()=>{const L=parse($('tcTL').value),M=parse($('tcTM').value);if(!(L>0&&M>0)){$('tcTdcMsg').textContent='Type both lengths.';return}useP('tdc',prof.tdc-(M-L)/2,'TDC flange allowance','tcTdcMsg')});
  $('tcBd').addEventListener('click',()=>{const A=parse($('tcA').value),B=parse($('tcB').value);if(!(A>0&&B>0)){$('tcBdMsg').textContent='Type both legs.';return}const d=A+B-6;if(d<0||d>0.5){$('tcBdMsg').textContent=`That works out to ${fr(d)} in, which looks off. Check the strip is 6 in wide and measure outside to outside.`;return}useP('bd',d,'Bend deduction per 90°','tcBdMsg')});
  $('buyPick').addEventListener('change',()=>{const k=$('buyPick').value;if(!k)return;if(job.example){say('Examples are look only. Tap Keep as my job first.');buyUI();return}buyAdd(k==='_'?'':k);renderCut();if(k==='_'){const el=document.querySelector(`[data-bi="${job.buy.length-1}"][data-bf="n"]`);if(el)el.focus()}});
  $('buySug').addEventListener('click',()=>{if(job.example){say('Examples are look only. Tap Keep as my job first.');return}buySuggest()});
  $('buyBox').addEventListener('change',e=>{const t=e.target.closest('[data-bi]');if(!t)return;const b=job.buy[+t.dataset.bi],f=t.dataset.bf;if(f==='n')b.n=t.value.slice(0,120);else{const v=parse(t.value);if(isFinite(v)&&v>=0)b[f]=v}save();renderCut()});
  $('buyBox').addEventListener('click',e=>{const d=e.target.closest('[data-bdel]');if(d){job.buy.splice(+d.dataset.bdel,1);save();renderCut()}});
  $('bookBox').addEventListener('change',e=>{const t=e.target.closest('[data-pbi]');if(!t)return;const b=prof.book[+t.dataset.pbi],f=t.dataset.pbf;if(f==='c'){const v=parse(t.value);if(isFinite(v)&&v>=0)b.c=v}else b[f]=t.value.slice(0,120);store.prof=prof;save();renderCut()});
  $('bookAdd').addEventListener('click',()=>{prof.book.push({k:'u'+uid(),n:'New item',u:'each',c:0});store.prof=prof;save();bookUI()});$('woBtn').addEventListener('click',printWO);
  $('fabBox').addEventListener('click',e=>{const b=e.target.closest('[data-fab]');if(b)setFab(+b.dataset.fab,+b.dataset.st)});
  $('nestBox').addEventListener('click',async e=>{const b=e.target.closest('[data-sheet]');if(!b)return;const i=+b.dataset.sheet,sh=nestNow[i];$('nestMsg').textContent=await saveFile(sheetName(sh,i),dxf(sheetFlat(sh),$('bendLayer').checked),'application/dxf')});
  $('nestBox').addEventListener('click',e=>{const b=e.target.closest('[data-gc]');if(b)openGc(+b.dataset.gc)});
  $('gcSave').addEventListener('click',async()=>{if(gcNow)$('gcMsg').textContent=await saveFile(gcNow.name,gcNow.txt,'text/plain')});
  $('gcClose').addEventListener('click',()=>$('gcDlg').close());
  $('gcAll').addEventListener('click',async()=>{let n=0;for(let i=0;i<nestNow.length;i++){const G=gcodeSheet(nestNow[i],i);if(!G)continue;await saveFile(G.name,G.txt,'text/plain');n++;await new Promise(r=>setTimeout(r,250))}$('nestMsg').textContent=`Saved plasma code for ${n} sheet${n===1?'':'s'}. Dry run the first one in OpenBuilds CONTROL.`});
  $('plBox').addEventListener('input',e=>{const t=e.target,g=t.dataset.pg,k=t.dataset.pk;if(!g)return;const v=parse(t.value);if(isFinite(v)&&v>0){plGet(g)[k]=v;plGet(g).ok=1;store.prof=prof;save()}});
  $('nestAll').addEventListener('click',async()=>{let m='';for(let i=0;i<nestNow.length;i++){m=await saveFile(sheetName(nestNow[i],i),dxf(sheetFlat(nestNow[i]),$('bendLayer').checked),'application/dxf');await new Promise(r=>setTimeout(r,250))}$('nestMsg').textContent=nestNow.length?`Saved ${nestNow.length} sheet DXFs.`:m});
  $('flatClose').addEventListener('click',()=>$('flatDlg').close());
  $('flatPrev').addEventListener('click',()=>viewFlat(+$('flatDlg').dataset.i-1));$('flatNext').addEventListener('click',()=>viewFlat(+$('flatDlg').dataset.i+1));
  $('flatSave').addEventListener('click',async()=>{const f=flatsNow[+$('flatDlg').dataset.i];if(f)$('flatMsg').textContent=await saveFile(flatName(f),dxf(f,$('bendLayer').checked),'application/dxf')});
  $('dxfBtns').addEventListener('click',async e=>{const v=e.target.closest('[data-fview]');if(v){$('flatMsg').textContent='';viewFlat(+v.dataset.fview);return}const b=e.target.closest('[data-dxf]');if(!b)return;const f=flatsNow[+b.dataset.dxf];$('dxfMsg').textContent=await saveFile(flatName(f),dxf(f,$('bendLayer').checked),'application/dxf')});
  $('stlBtn').addEventListener('click',async()=>{const t=stl();$('stlMsg').textContent=t?await saveFile(fileBase()+'_3D_model.stl',t,'model/stl'):'Open the Build tab once so the 3D view loads, then try again.'});
  $('dxfAll').addEventListener('click',async()=>{let m='';for(const f of flatsNow){m=await saveFile(flatName(f),dxf(f,$('bendLayer').checked),'application/dxf');await new Promise(r=>setTimeout(r,250))}$('dxfMsg').textContent=flatsNow.length?`Saved ${flatsNow.length} DXF files.`:m});
  $('impFile').addEventListener('click',()=>$('impInput').click());
  $('impInput').addEventListener('change',()=>readFileInput($('impInput'),j=>{if(!j){$('impMsg').textContent='That is not a Field Prep job file.';return}loadJob(j);renderCut();$('impMsg').textContent=`Opened ${j.name||'job'} from ${j.tech||'a tech'}, ${j.pieces.length} pieces.`}));
  $('impPaste').addEventListener('click',()=>{$('pasteTxt').value='';$('pasteDlg').showModal()});
}
//#END

// ---------- wiring ----------
function init(){
  fillJob();renderEditor();phLoadAll().then(()=>{if(job.photos&&job.photos.length)renderPhotos();phGc()});
  if(!job.name&&job.pieces.length===1)$('jobDet').open=true;
  phTab('parts');
  JOBF.forEach(([id,k])=>$(id).addEventListener('input',()=>{job[k]=$(id).value;save();renderList()}));
  $('jGauge').addEventListener('change',()=>{job.gauge=$('jGauge').value;save();refreshAuto()});
  $('plist').addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)select(+b.dataset.i)});
  $('addBtn').addEventListener('click',openAdd);$('addBtn2').addEventListener('click',openAdd);
  $('addTabs').addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(b){addG=+b.dataset.g;openAdd()}});
  document.querySelector('.ptabs').addEventListener('click',e=>{const b=e.target.closest('[data-pt]');if(b)phTab(b.dataset.pt)});
  $('addGrid').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(b){addPart(b.dataset.add);return}
    const f=e.target.closest('[data-fav]'),d=e.target.closest('[data-favdel]'),sv=e.target.closest('[data-favsave]');
    if(f)addFav(+f.dataset.fav);if(d&&confirm(`Delete the favorite "${store.favs[+d.dataset.favdel].name}"?`)){store.favs.splice(+d.dataset.favdel,1);save();openAdd()}if(sv)saveFav(sv.dataset.favsave)});
  $('addClose').addEventListener('click',()=>$('addDlg').close());
  $('rmBtn').addEventListener('click',removePart);$('undoBtn').addEventListener('click',undo);
  $('holeBtn').addEventListener('click',()=>{if(moveMode)setMoveMode(false);setHoleMode(!holeMode)});
  $('moveBtn').addEventListener('click',()=>setMoveMode(!moveMode));
  $('placeKeep').addEventListener('click',()=>setMoveMode(false));
  $('fixBar').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.fix!=null){fixAt=0;applyFix(+b.dataset.fix)}else if(b.dataset.fnext!=null){fixAt++;fixBarUI()}
    else if(b.dataset.fshow!=null)select(+b.dataset.fshow);else if(b.dataset.fhide!=null){fixHide=$('fixBar').dataset.key;$('fixBar').hidden=true}});
  $('airBar').addEventListener('click',e=>{const b=e.target.closest('[data-air]');if(!b)return;if(b.dataset.air==='open')openAir();else airNext()});
  $('airForm').addEventListener('input',airInput);
  $('airForm').addEventListener('focusin',()=>pushUndo(),{once:false});
  $('airTerms').addEventListener('input',e=>{if(e.target.dataset.end)airInput(e)});
  $('airTerms').addEventListener('click',e=>{const b=e.target.closest('[data-addcap]');if(!b)return;const [id,k]=b.dataset.addcap.split(':'),i=job.pieces.findIndex(p=>p.id===id);if(i>=0){capEnd(i,k);airDlgRefresh(true)}});$('airTerms').addEventListener('change',e=>{if(e.target.type==='checkbox')airInput(e)});
  $('airDone').addEventListener('click',()=>$('airDlg').close());
  $('airOff').addEventListener('click',()=>{pushUndo();job.air.cfm=null;job.air.tons='';$('airDlg').close();update();say('Airflow is off. Your outlet settings are kept if you turn it back on.')});
  $('pAir').addEventListener('click',e=>{const b=e.target.closest('[data-airfix]');if(b)airFix(+b.dataset.airfix)});
  $('pwarn').addEventListener('click',e=>{const b=e.target.closest('[data-fix]');if(b)applyFix(+b.dataset.fix);if(e.target.dataset.ends){pushUndo();cur().ends='tdc';renderEditor();update()}});
  document.querySelector('.steps').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b)step(b.dataset.step)});
  $('capBtn').addEventListener('click',()=>{if(moveMode)setMoveMode(false);if(holeMode)setHoleMode(false);const k=$('capBtn').dataset.end;if(k)capEnd(job.sel,k)});
  $('rotBtn').addEventListener('click',()=>{if(moveMode)setMoveMode(false);if(holeMode)setHoleMode(false);if(pop&&pop.kind==='rot')closePop();else openRot()});
  $('placeBox').addEventListener('click',e=>{if(e.target.id==='atMove')setMoveMode(true);if(e.target.id==='atRot')openRot();if(e.target.id==='atClear'){pushUndo();delete cur().at;renderEditor();update()}const cb=e.target.closest('[data-capend]');if(cb)capEnd(job.sel,cb.dataset.capend)});
  $('placeBox').addEventListener('focusin',e=>{if(e.target.dataset.at)pushUndo()});
  $('placeBox').addEventListener('input',e=>{const k=e.target.dataset.at,a=cur().at;if(!k||!a)return;const v=k==='r'?+e.target.value:parse(e.target.value);if(isFinite(v)){a[k]=v;delete a.mate;if(k==='r'){delete a.d;delete a.u}update()}});
  $('pop').addEventListener('input',popInput);
  $('pop').addEventListener('click',e=>{if(e.target.id==='popX')closePop();const rb=e.target.closest('[data-rot]');if(rb)rotatePart(rb.dataset.rot);if(e.target.id==='popDel'&&pop){pushUndo();const p=job.pieces[pop.pi];(pop.kind==='tap'?p.taps:p.cuts).splice(pop.i,1);closePop();renderEditor();update()}});
  $('dupBtn').addEventListener('click',()=>{pushUndo();const c=JSON.parse(JSON.stringify(cur()));c.id=uid();c.label=c.label?c.label+' (copy)':'';if(c.at){delete c.at.mate;const d=frameOfAt(c.at).d,st=c.type==='hanger'?96:24;c.at.x=s16(c.at.x+st*d[0]);c.at.y=s16(c.at.y+st*d[1]);c.at.z=s16(c.at.z+st*d[2])}job.pieces.splice(job.sel+1,0,c);select(job.sel+1)});
  $('delBtn').addEventListener('click',removePart);
  $('upBtn').addEventListener('click',()=>{const i=job.sel;if(i<1)return;pushUndo();[job.pieces[i-1],job.pieces[i]]=[job.pieces[i],job.pieces[i-1]];select(i-1)});
  $('dnBtn').addEventListener('click',()=>{const i=job.sel;if(i>=job.pieces.length-1)return;pushUndo();[job.pieces[i+1],job.pieces[i]]=[job.pieces[i],job.pieces[i+1]];select(i+1)});
  $('pLabel').addEventListener('input',()=>{cur().label=$('pLabel').value;save();renderList()});
  $('pNote').addEventListener('input',()=>{cur().note=$('pNote').value;save()});
  $('pQty').addEventListener('input',()=>{const v=Math.round(parse($('pQty').value));if(v>0){cur().qty=v;save();renderList()}});
  $('pGauge').addEventListener('change',()=>{cur().gauge=$('pGauge').value;save()});
  $('pEnds').addEventListener('change',()=>{cur().ends=$('pEnds').value;save()});
  $('pSplit').addEventListener('change',()=>{cur().split=+$('pSplit').value;update()});
  $('pIns').addEventListener('change',()=>{pushUndo();const v=$('pIns').value;if(v)cur().ins=v;else delete cur().ins;update()});
  $('pTurn').addEventListener('change',()=>{const p=cur(),v=$('pTurn').value,vert=t=>t==='90'||t==='270';
    // a rect elbow turning up or down puts the duct height in the turn, so swap W and H to keep the duct size
    if(p.type==='elbow'&&vert(v)!==vert(p.turn)){[p.W,p.H]=[p.H,p.W];renderEditor()}p.turn=v;update()});
  const onField=e=>{const k=e.target.dataset.k;if(!k)return;const p=cur(),o=T[p.type].fields.find(f=>f[0]===k)[3];
    if(o&&o.sel){if(k==='preset'){if(PRESETS[e.target.value]){p.legs=PRESETS[e.target.value][1].map(x=>x.slice());renderProf()}p.preset='';e.target.value='';forceFit=true}
      else{p[k]=e.target.value;if(k==='flat'&&e.target.value==='custom')$('advBox').open=true}}
    else{const v=parse(e.target.value);p[k]=e.target.value.trim()===''&&o&&o.auto?null:v;if(o&&o.int&&isFinite(p[k]))p[k]=Math.round(p[k])}
    update()};
  $('fields').addEventListener('input',onField);$('advFields').addEventListener('input',onField);
  $('fields').addEventListener('change',onField);
  $('profEd').addEventListener('input',e=>{const i=e.target.dataset.leg;if(i==null)return;cur().legs[+i][+e.target.dataset.j]=parse(e.target.value);update()});
  $('profEd').addEventListener('click',e=>{const p=cur();if(e.target.id==='legAdd'){if(p.legs.length)p.legs[p.legs.length-1][1]=p.legs[p.legs.length-1][1]||90;p.legs.push([1,0]);renderProf();update()}
    const r=e.target.closest('[data-rm]');if(r&&p.legs.length>1){p.legs.splice(+r.dataset.rm,1);p.legs[p.legs.length-1][1]=0;renderProf();update()}});
  $('tapAdd').addEventListener('click',()=>{const p=cur(),t=newTap(),{q}=readPiece(p);t.at=Math.round((q.L||24)/2);if(isPipe(p.type))t.d=Math.min(6,Math.max(3,Math.floor((q.D||8)*0.6)));p.taps.push(t);renderTaps();update()});
  $('tapList').addEventListener('input',e=>{const i=e.target.dataset.tap,k=e.target.dataset.tk;if(i==null)return;const t=cur().taps[+i];
    if(k==='face'||k==='shape'){t[k]=e.target.value;if(k==='shape')renderTaps()}else if(k==='thru')t.thru=+e.target.value;else if(k==='ang'){if(+e.target.value<90)t.ang=+e.target.value;else delete t.ang}else t[k]=parse(e.target.value);update()});
  $('tapList').addEventListener('click',e=>{const b=e.target.closest('[data-tapdel]');if(b){pushUndo();closePop();cur().taps.splice(+b.dataset.tapdel,1);renderTaps();update()}});
  $('cutAdd').addEventListener('click',()=>{const p=cur();p.cuts.push(newCut(readPiece(p).q));renderCuts();update()});
  $('cutList').addEventListener('input',e=>{const i=e.target.dataset.cut,k=e.target.dataset.ck;if(i==null)return;const c=cur().cuts[+i];
    if(k==='shape'){c.shape=e.target.value;renderCuts()}else c[k]=parse(e.target.value);update()});
  $('cutList').addEventListener('click',e=>{const p=cur(),b=e.target.closest('button');if(!b)return;
    if(b.dataset.cutdel!=null){pushUndo();closePop();p.cuts.splice(+b.dataset.cutdel,1)}
    else if(b.dataset.cutdup!=null){const c=Object.assign({},p.cuts[+b.dataset.cutdup]);c.x+=Math.max(c.d||0,c.w||0)+1;p.cuts.splice(+b.dataset.cutdup+1,0,c)}
    else if(b.dataset.cutc!=null){const c=p.cuts[+b.dataset.cutc],{q}=readPiece(p);c.x=q.W/2;c.y=q.H/2}else return;
    renderCuts();update()});
  document.querySelectorAll('[data-v]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.v)));
  $('zin').addEventListener('click',()=>zoom(0.8));$('zout').addEventListener('click',()=>zoom(1.25));
  const tagUI=()=>{$('tagBtn').setAttribute('aria-pressed',showTags);$('tagBtn').textContent=showTags?'Labels on':'Labels off'};tagUI();
  $('tagBtn').addEventListener('click',()=>{showTags=!showTags;store.tags=showTags;save();tagUI()});
  $('allBtn').setAttribute('aria-pressed',showAll);
  $('allBtn').addEventListener('click',e=>{showAll=!showAll;store.view=showAll?'run':'piece';e.currentTarget.setAttribute('aria-pressed',showAll);closePop();forceFit=true;update()});
  // jobs
  $('jNew').addEventListener('click',()=>{pushUndo();closePop();const kept=!job.example&&!blankJob(job);if(kept)storeJob();delete store.prevJob;loadJob(newJob());$('jobDet').open=true;phTab('job');say(kept?'Your last job is saved in Open job. Started a new job.':'Started a new job.')});
  $('jSave').addEventListener('click',()=>{if(job.example){$('jsKeep').click();return}const i=store.jobs.findIndex(j=>j.job.id===job.id),e={saved:Date.now(),job:JSON.parse(JSON.stringify(job))};if(i>=0)store.jobs[i]=e;else store.jobs.unshift(e);save();$('jSave').textContent='Saved';setTimeout(()=>$('jSave').textContent='Save job',1500)});
  $('jOpen').addEventListener('click',()=>{jobsList();$('jobsDlg').showModal()});
  $('jsClose').addEventListener('click',closeJob);
  $('jsKeep').addEventListener('click',()=>{delete job.example;delete store.prevJob;job.name=(job.name||'').replace(/^Example:\s*/,'')+' (copy)';store.job=job;fillJob();storeJob();renderList();say('Saved as your own job. It is in Open job now.')});
  $('jobsClose').addEventListener('click',()=>$('jobsDlg').close());
  $('jobsList').addEventListener('click',e=>{const o=e.target.closest('[data-open]'),d=e.target.closest('[data-del]');
    if(o){try{const j=cleanJob(JSON.parse(JSON.stringify(store.jobs[+o.dataset.open].job)));j.id=store.jobs[+o.dataset.open].job.id;loadJob(j)}catch(_){}$('jobsDlg').close()}
    if(d){const nm=store.jobs[+d.dataset.del].job.name||'this job';if(!confirm(`Delete ${nm}? Its photos are deleted too.`))return;store.jobs.splice(+d.dataset.del,1);save();jobsList();phGc()}});
  $('jobsList').addEventListener('change',e=>{const s=e.target.closest('[data-jst]');if(!s)return;const e2=store.jobs[+s.dataset.jst];setStatus(e2.job,s.value);if(e2.job.id===job.id&&!job.example){setStatus(job,s.value);statusUI()}save();jobsList()});
  $('jobsF').addEventListener('click',e=>{const b=e.target.closest('[data-jf]');if(b){jobsF=b.dataset.jf;jobsList()}});
  $('jStatus').addEventListener('change',()=>{setStatus(job,$('jStatus').value);save();statusUI();const i=store.jobs.findIndex(e=>e.job.id===job.id);if(i>=0){store.jobs[i].job.status=job.status;store.jobs[i].job.statusT=job.statusT;save()}});
  $('phAdd').addEventListener('click',()=>$('phInput').click());
  $('phInput').addEventListener('change',async()=>{const f=$('phInput').files;if(f&&f.length)await addPhotos(f);$('phInput').value=''});
  $('phGrid').addEventListener('input',e=>{const c=e.target.closest('[data-phc]');if(c&&job.photos[+c.dataset.phc]){job.photos[+c.dataset.phc].cap=c.value.slice(0,200);save()}});
  $('phGrid').addEventListener('click',e=>{const d=e.target.closest('[data-phd]'),v=e.target.closest('[data-phv]');
    if(d){pushUndo();job.photos.splice(+d.dataset.phd,1);save();renderPhotos();say('Photo removed. Undo brings it back.')}
    if(v){const x=job.photos[+v.dataset.phv];if(x&&PH[x.id]){$('phBig').src=PH[x.id];$('phCap').textContent=x.cap||'';$('phDlg').showModal()}}});
  $('phDlgClose').addEventListener('click',()=>$('phDlg').close());
  $('exBtns').addEventListener('click',e=>{const b=e.target.closest('[data-ex]');if(b)openExample(b.dataset.ex)});
  $('jobImp').addEventListener('click',()=>$('jobImpInput').click());
  $('jobImpInput').addEventListener('change',()=>readFileInput($('jobImpInput'),j=>{if(j){loadJob(j);$('jobsDlg').close()}else $('jobsList').insertAdjacentHTML('beforeend','<li class="warn">That is not a Field Prep job file.</li>')}));
  $('pasteClose').addEventListener('click',()=>$('pasteDlg').close());
  $('pasteOk').addEventListener('click',()=>{try{loadJob(cleanJob(JSON.parse($('pasteTxt').value)));$('pasteDlg').close();route()}catch(e){$('pasteOk').textContent='Not a job file'}});
  // print / send
  $('mailTo').value=store.mailTo||QUOTE_TO;
  $('mailF').addEventListener('submit',sendMail);
  $('printBtn').addEventListener('click',()=>print());
  $('shareBtn').addEventListener('click',share);
  $('dlJob').addEventListener('click',async()=>{$('mailMsg').textContent=await saveFile(fileBase()+'.json',jobFile(),'application/json')});
  //#SHOP
  initShop();
  //#END
  addEventListener('hashchange',route);
  initThree();update();route();
}
const PAGES={build:'Build',print:'Print',/*#SHOP*/'cut-files':'Cut',/*#END*/'how-to':'How'};
function route(){
  const v=PAGES[location.hash.slice(1)]||'Build';
  for(const k of new Set(Object.values(PAGES))){$('p'+k).hidden=k!==v;if(k===v)$('t'+k).setAttribute('aria-current','page');else $('t'+k).removeAttribute('aria-current')}
  if(v==='Print')renderPrint();
  //#SHOP
  if(v==='Cut')renderCut();
  //#END
  if(v==='Build'&&three){forceFit=true;update()}
  scrollTo(0,0);
}
init();
}
