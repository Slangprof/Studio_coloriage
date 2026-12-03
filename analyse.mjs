import fs from 'node:fs';
import {processImage,prepare} from './js/engine.js';
import {lab,rgb,distance} from './js/color.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const model=processImage(data,w,h,{colors:26,minArea:1,smoothing:0});
// unpack grid
const grid=new Int32Array(w*h);let pos=0;
for(let i=0;i<model.grid.length;i+=2){grid.fill(model.grid[i],pos,pos+model.grid[i+1]);pos+=model.grid[i+1];}
const S=model.sections, col=S.map(s=>lab(rgb(s.original)));
// contacts (4-neighbour) for each section
const contact=S.map(()=>new Map());
for(let p=0;p<grid.length;p++){
  for(const q of [p%w<w-1?p+1:-1,p+w]){ if(q<0||q>=grid.length||grid[p]===grid[q]) continue;
    const a=grid[p],b=grid[q];
    contact[a].set(b,(contact[a].get(b)||0)+1); contact[b].set(a,(contact[b].get(a)||0)+1);}
}
const cat={blend:0,darker:0,lighter:0,other:0,isolated:0};const catPx={blend:0,darker:0,lighter:0,other:0,isolated:0};
let tinyN=0,tinyPx=0;const dL=[];
// size histogram
const hist={};
for(const s of S){const k=s.area<=1?'1':s.area<=2?'2':s.area<=4?'3-4':s.area<=8?'5-8':s.area<=30?'9-30':s.area<=200?'31-200':'>200';hist[k]=(hist[k]||0)+1;}
console.log('histogramme des tailles',hist);
for(const s of S){
  if(s.area>4) continue; tinyN++; tinyPx+=s.area;
  const nb=[...contact[s.id]].filter(([id])=>S[id].area>8).sort((a,b)=>b[1]-a[1]);
  if(nb.length<2){cat.isolated++;catPx.isolated+=s.area;continue;}
  const A=col[nb[0][0]],B=col[nb[1][0]],C=col[s.id];
  const L=C[0],La=A[0],Lb=B[0];
  const between=B.map((v,i)=>v-A[i]);const con=distance(A,B);
  let t=con>1?between.reduce((d,v,i)=>d+v*(C[i]-A[i]),0)/con:0.5;
  const mix=A.map((v,i)=>v+t*between[i]);
  const off=Math.sqrt(distance(mix,C));
  let k;
  if(t>.1&&t<.9&&off<6) k='blend';
  else if(L<Math.min(La,Lb)-2) k='darker';
  else if(L>Math.max(La,Lb)+2) k='lighter';
  else k='other';
  cat[k]++;catPx[k]+=s.area;
}
console.log('petites sections (<=4 px²):',tinyN,'pixels:',tinyPx);
console.log('par type (nombre):',cat);console.log('par type (pixels):',catPx);
// how many of the 26 palette classes are tiny-heavy: class of tiny sections vs palette color
const byClass={};for(const s of S){ if(s.area<=4){byClass[s.color]=(byClass[s.color]||0)+1;}}
const pal=model.palette.map((p,i)=>({i,hex:p.hex,tiny:byClass[i]||0,total:S.filter(s=>s.color===i).length}));
console.log(pal.sort((a,b)=>b.tiny-a.tiny).slice(0,12).map(p=>`${p.i}:${p.hex} petites=${p.tiny}/${p.total}`).join('\n'));
// spatial: share of tiny sections whose pixels are within a 1-px neighbourhood of another tiny
fs.writeFileSync('out/grid.bin',Buffer.from(new Int32Array(grid).buffer));
