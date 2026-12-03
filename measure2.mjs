import fs from 'node:fs';
import {processImage} from './js/engine.js';
import {lab,rgb} from './js/color.js';
const W=1336,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const labs=new Float32Array(W*H*3);
for(let p=0;p<W*H;p++){const v=lab([data[p*4],data[p*4+1],data[p*4+2]]);labs.set(v,p*3);}
function run(opts,tag){
  const t=Date.now();
  const m=processImage(data,W,H,{colors:26,minArea:1,smoothing:.24,...opts});
  const g=new Int32Array(W*H);let q=0;for(let i=0;i<m.grid.length;i+=2){g.fill(m.grid[i],q,q+m.grid[i+1]);q+=m.grid[i+1];}
  const pal=m.palette.map(p=>lab(rgb(p.hex)));
  const err=new Float32Array(W*H);let sum=0;
  for(let p=0;p<W*H;p++){const c=pal[m.sections[g[p]].color];const e=Math.hypot(labs[p*3]-c[0],labs[p*3+1]-c[1],labs[p*3+2]-c[2]);err[p]=e;sum+=e;}
  const s=Float32Array.from(err).sort();
  const a=m.sections.map(x=>x.area/4); // en px² à l'échelle 668
  const n=v=>a.filter(x=>x<=v).length;
  const curves=(m.outline.match(/C/g)||[]).length;
  console.log(tag.padEnd(26),'sections',String(m.sections.length).padStart(6),'| ≤1px²',String(n(1)).padStart(5),'≤4',String(n(4)).padStart(5),'≤9',String(n(9)).padStart(5),'| ΔE moy',(sum/err.length).toFixed(2),'p99',s[Math.floor(s.length*.99)].toFixed(1),'| courbes',curves,'|',((Date.now()-t)/1000).toFixed(1)+'s');
  return {m,g};
}
const which=process.argv[2];
if(which==='all'){
  run({},'1336 sans lissage');
  for(const sg of [1.5,2,2.5,3]) run({fieldSigma:sg},'1336 champ σ='+sg);
  run({fieldSigma:2,regularize:60,thinLines:48,thinPasses:3},'σ=2 + ancien nettoyage');
}
