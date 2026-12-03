import fs from 'node:fs';
import {processImage} from './js/engine.js';
import {lab,rgb} from './js/color.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const labs=new Float32Array(w*h*3);
for(let p=0;p<w*h;p++){const v=lab([data[p*4],data[p*4+1],data[p*4+2]]);labs.set(v,p*3);}
export function measure(opts,tag){
  const t=Date.now();
  const m=processImage(data,w,h,{colors:26,minArea:1,smoothing:0,...opts});
  const grid=new Int32Array(w*h);let pos=0;
  for(let i=0;i<m.grid.length;i+=2){grid.fill(m.grid[i],pos,pos+m.grid[i+1]);pos+=m.grid[i+1];}
  const S=m.sections,pal=m.palette.map(p=>lab(rgb(p.hex)));
  const err=[];let sum=0;
  for(let p=0;p<w*h;p++){const c=pal[S[grid[p]].color];const e=Math.sqrt((labs[p*3]-c[0])**2+(labs[p*3+1]-c[1])**2+(labs[p*3+2]-c[2])**2);err.push(e);sum+=e;}
  err.sort((a,b)=>a-b);
  const tiny=S.filter(s=>s.area<=4).length,one=S.filter(s=>s.area===1).length;
  console.log(tag.padEnd(34),'sections',String(S.length).padStart(6),'<=4px²',String(tiny).padStart(6),'1px',String(one).padStart(6),'| écart moyen',(sum/err.length).toFixed(2),'p99',err[Math.floor(err.length*.99)].toFixed(1),'| px lissés',m.regularizedPixels??'-','fins',m.thinPixels??'-','gardés',m.thinKept??'-', (Date.now()-t)+'ms');
  return {m,grid};
}
if(process.argv[1].endsWith('measure.mjs')){
  measure({regularize:60},'λ=60');
  for(const k of [24,32,48]) for(const ps of [2,4]) measure({regularize:60,thinLines:k,thinPasses:ps},'λ=60 + fins N4 garde>'+k+' passes '+ps);
}
