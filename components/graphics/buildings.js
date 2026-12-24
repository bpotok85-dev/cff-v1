import { groups } from '../../js/tunisian-art.js';
import { elOf, milToRad, radToMil } from '../../js/core.js';
import { groundXY, hazeT } from '../../js/terrain.js';
import { regionalImage, drawCutout } from './desert.js';
import { contactShadow } from './shadows.js';
import { render } from './field.js';
import { lru } from './cache.js';

const models=new Map(), pictures=lru(96);
const materials=new Map();
function material(data,doc,image,offset) {
  if(!materials.has(image.name)) materials.set(image.name,(async()=>{
    const v=doc.bufferViews[image.bufferView];
    const blob=new Blob([new Uint8Array(data,offset+(v.byteOffset||0),v.byteLength)],{type:image.mimeType});
    const bitmap=await createImageBitmap(blob);
    const cv=document.createElement('canvas');
    cv.width=cv.height=128;
    const ctx=cv.getContext('2d');
    ctx.drawImage(bitmap,0,0,128,128);
    bitmap.close();
    const pixels=ctx.getImageData(0,0,128,128).data;
    // Cache linear RGB for multiplication by the model's vertex colours.
    const rgb=new Float32Array(pixels.length);
    for(let i=0;i<pixels.length;i++) rgb[i]=(pixels[i]/255)**2;
    return rgb;
  })());
  return materials.get(image.name);
}

// The studio's light GLBs have a single mesh with separate indexed material groups.
// Combine the supplied positions, normals and baked vertex colours for the canvas rasterizer.
async function loadBuilding(id) {
  const response=await fetch(new URL('../../assets/tunisia/'+id+'.glb',import.meta.url));
  if(!response.ok) throw Error(id);
  const data=await response.arrayBuffer(), head=new DataView(data);
  const size=head.getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)));
  const parts=doc.meshes[0].primitives;
  function read(index,Type,channels) {
    const a=doc.accessors[index], v=doc.bufferViews[a.bufferView];
    return new Type(data,28+size+(v.byteOffset||0)+(a.byteOffset||0),a.count*channels);
  }
  const count=parts.reduce((n,q)=>n+doc.accessors[q.attributes.POSITION].count,0);
  const p=new Float32Array(count*3), n=new Float32Array(count*3), colors=new Uint8Array(count*4);
  const indices=new Uint32Array(parts.reduce((n,q)=>n+doc.accessors[q.indices].count,0));
  const uv=new Float32Array(count*2), materialIds=new Uint16Array(count);
  const maps=await Promise.all(doc.images.map(img=>material(data,doc,img,28+size)));
  let vertex=0, at=0;
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for(const part of parts) {
    const a=part.attributes, pos=doc.accessors[a.POSITION];
    for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],pos.min[k]);
      hi[k]=Math.max(hi[k],pos.max[k]);
    }
    p.set(read(a.POSITION,Float32Array,3),vertex*3);
    uv.set(read(a.TEXCOORD_0,Float32Array,2),vertex*2);
    const index=doc.materials[part.material].pbrMetallicRoughness.baseColorTexture.index;
    materialIds.fill(doc.textures[index].source,vertex,vertex+pos.count);
    n.set(read(a.NORMAL,Float32Array,3),vertex*3);
    colors.set(read(a.COLOR_0,Uint8Array,4),vertex*4);
    for(const index of read(part.indices,Uint16Array,1)) indices[at++]=vertex+index;
    vertex+=pos.count;
  }
  for(let i=0;i<p.length;i+=3) {
    p[i]-=(lo[0]+hi[0])/2;
    p[i+2]-=(lo[2]+hi[2])/2;
  }
  models.set(id,{p,n,colors,indices,uv,materialIds,maps,w:hi[0]-lo[0],d:hi[2]-lo[2]});
}

export const buildingsReady=Promise.all([...groups.house,...groups.tall,...groups.ruin,...groups.farm,'civic-cafe','civic-market','civic-garage','home-walled']
  .map(id=>loadBuilding(id).catch(()=>console.warn('Using cutout for '+id)))).then(()=>models.size);

function buildPicture(b,model) {
  const rot=(b.rot||0)+Math.PI, cr=Math.cos(rot), sr=Math.sin(rot);
  const x=b.worldX??b.x, y=b.worldY??b.y, center=groundXY(x,y);
  const fit=Math.min(b.w/model.w,(b.d||b.w)/model.d,1.25);
  const halfX=model.w*fit/2, halfZ=model.d*fit/2;
  const rise=(u,v)=>groundXY(x+u*cr-v*sr,y+u*sr+v*cr)-center;
  // Keep floors level at the highest footing. Only the buried foundation vertices
  // follow the slope, leaving doors, courtyards and roof geometry undistorted.
  let lift=0;
  for(const u of [-halfX,0,halfX]) for(const v of [-halfZ,0,halfZ]) lift=Math.max(lift,rise(u,v));
  const p=model.p.slice();
  for(let i=0;i<p.length;i+=3) {
    const u=p[i]*=fit, v=p[i+2]*=fit;
    p[i+1]=p[i+1]<-0.01 ? rise(u,v)-0.025 : lift+Math.max(0,p[i+1])*fit;
  }
  const psi=milToRad(b.az)+rot, del=-milToRad(elOf(b.g,b.R));
  const scale=16;
  return {...render({...model,p},psi,del,hazeT(b.R),scale),scale};
}

export function drawBuilding(c,b,X,Y,s) {
  const model=models.get(b.art), pm=s*radToMil(1/b.R);
  const x=X(b.az), y=Y(elOf(b.g,b.R)), ht=hazeT(b.R);
  if(!model) {
    const image=regionalImage(b.art);
    if(image) drawCutout(c,image,x,y,b.w*pm,b.h*pm,ht);
    return;
  }
  const pic=pictures.get(b)||pictures.set(b,buildPicture(b,model));
  const ratio=pm/pic.scale, width=pic.cv.width*ratio;
  contactShadow(c,x+width*0.06,y,width*0.55,pm*0.35,ht,0.65);
  c.drawImage(pic.cv,x+pic.left*ratio,y+pic.top*ratio,width,pic.cv.height*ratio);
}
