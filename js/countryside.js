import { elOf, xyToPolar } from './core.js';
import { BUILDINGS, ITEMS, WADI, TOWNS, corridors, crossings, groundXY, mulberry32, polyDist } from './terrain.js';
import { groups, dimensions } from './tunisian-art.js';

// Parcels are shared by the terrain shader, map and planting pass.
export const parcels = [
  [1160,185,235,165,'olive'], [1410,185,210,165,'stubble'],
  [1140,-115,210,170,'grain'], [1390,-115,245,170,'plough'],
  [1200,1100,280,200,'almond'], [1490,1100,260,200,'grain'],
  [2200,880,270,230,'olive'], [2500,880,290,230,'stubble'],
  [2580,1640,270,180,'olive'], [2900,1640,340,180,'plough'],
  [2370,-820,300,220,'grain'], [2370,-1080,300,250,'olive'],
  [2810,65,350,280,'grain'], [3220,65,420,280,'stubble'],
  [4060,-1000,330,220,'almond'], [4410,-1000,340,220,'grain'],
  [4510,-250,350,225,'olive'], [4310,460,330,215,'plough'],
  [1300,-1550,240,300,'stubble'], [1550,-1550,230,300,'olive']
].map(([x,y,w,h,kind])=>({x,y,w,h,kind,left:x-w/2,right:x+w/2,top:y+h/2,bottom:y-h/2}));
const colors = {olive:[164,151,113],almond:[179,155,118],grain:[199,171,111],plough:[167,135,106],stubble:[210,181,135]};
const bins = new Map();
for (const p of parcels) for(let i=Math.floor(p.left/256);i<=Math.floor(p.right/256);i++) {
  if(!bins.has(i)) bins.set(i,[]);
  bins.get(i).push(p);
}
export function parcelAt(x,y) {
  const group = bins.get(Math.floor(x/256));
  if(group) for(const p of group) if(x>=p.left && x<=p.right && y>=p.bottom && y<=p.top) return p;
}

export function parcelColor(x,y) {
  const p=parcelAt(x,y);
  return p && colors[p.kind];
}

// Blend inward from the real parcel boundary. Retain the underlying slope shading.
export function blendParcel(x,y,blend) {
  const p=parcelAt(x,y);
  if(!p) return;
  const edge=Math.min(x-p.left,p.right-x,y-p.bottom,p.top-y);
  const t=Math.min(1,edge/45);
  blend(colors[p.kind],0.45*t*t*(3-2*t));
}

const random = mulberry32(92351);
const choose = kind => groups[kind][Math.floor(random()*groups[kind].length)];
export const villages = BUILDINGS.map(b=>{
  const fallback=choose(b.h<2.85?'ruin':b.h>=7?'tall':'house');
  return b.art?b:{...b,art:fallback};
});
export const rural = [];
function place(x,y,kind) {
  const art=choose(kind), [w,h]=dimensions[art];
  if (corridors.some(r=>polyDist(x,y,r.pts)<(r.w+w)/2+4)) return;
  if (BUILDINGS.some(b=>Math.abs(x-b.x)<(w+b.w)/2+2 && Math.abs(y-b.y)<(w+b.d)/2+2)) return;
  if (rural.some(p=>Math.abs(p.x-x)<(w+p.w)/2 && Math.abs(p.y-y)<(w+p.w)/2)) return;
  const {az,R}=xyToPolar(x,y),g=groundXY(x,y);
  rural.push({x,y,w,h,art,kind,az,R,g,el:elOf(g,R)});
}
for(const p of parcels) {
  const orchard = p.kind==='olive'||p.kind==='almond';
  if(orchard) {
    for(let x=p.left+11;x<p.right-6;x+=24) for(let y=p.bottom+12;y<p.top-6;y+=24)
      if(random()>0.09) place(x+random()*3,y+random()*3,p.kind);
    place(p.left+5,p.bottom+4,'farm');
    for(let i=0;i<3;i++) place(p.left+14+i*6,p.bottom+3,'props');
  }
  if(p.kind==='grain') for(let i=0;i<45;i++) place(p.left+random()*p.w,p.bottom+random()*p.h,'crop');
  if(orchard || p.kind==='plough') for(let i=0;i<12;i++) place(p.left+6+i*8,p.top-1,'wall');
}
for (let i=1;i<WADI.length;i++) {
  const [a,b]=WADI[i-1], [c,d]=WADI[i];
  for(let k=0;k<35;k++){
    const t=random(),side=random()<0.5?-1:1;
    for(let j=0;j<4;j++) place(a+t*(c-a)+side*(72+random()*22),b+t*(d-b)+random()*35,'bank');
  }
}
for(const town of TOWNS) for(let j=0;j<(town.ruin?4:38);j++){
  const a=random()*Math.PI*2,r=town.r*(0.6+random()*0.6);
  place(town.x+Math.cos(a)*r,town.y+Math.sin(a)*r,town.ruin?'wild':'village');
}
for(let i=0;i<185;i++){
  const x=500+random()*4450,y=random()*6600-3300;
  if(!parcelColor(x,y)) place(x,y,'wild');
}
export const sceneryItems = ITEMS.filter(p=>!parcelColor(p.x,p.y)).concat(rural);
export const spans = crossings.map(p=>{
  const {az,R}=xyToPolar(p.x,p.y);
  return {...p,az,R,g:groundXY(p.x,p.y)};
});
