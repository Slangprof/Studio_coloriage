import fs from 'node:fs';
import {processImage} from './js/engine.js';
import {lab,rgb,distance} from './js/color.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const model=processImage(data,w,h,{colors:26,minArea:1,smoothing:0});
const grid=new Int32Array(fs.readFileSync('out/grid.bin').buffer.slice(0));
const S=model.sections,col=S.map(s=>lab(rgb(s.original)));
const contact=S.map(()=>new Map());
for(let p=0;p<grid.length;p++){for(const q of [p%w<w-1?p+1:-1,p+w]){if(q<0||q>=grid.length||grid[p]===grid[q])continue;const a=grid[p],b=grid[q];contact[a].set(b,(contact[a].get(b)||0)+1);contact[b].set(a,(contact[b].get(a)||0)+1);}}
const de=[],deBig=[];
for(const s of S){ if(s.area>4)continue;
  const nb=[...contact[s.id]]; if(!nb.length)continue;
  // plus proche en couleur parmi les voisins
  let best=Infinity;for(const [id] of nb){best=Math.min(best,Math.sqrt(distance(col[s.id],col[id])));}
  de.push(best);
}
de.sort((a,b)=>a-b);
const pct=p=>de[Math.floor(p*(de.length-1))].toFixed(1);
console.log('ΔE76 au voisin le plus proche en couleur, petites sections (n=%d)',de.length);
console.log(['10%','25%','50%','75%','90%','95%','99%'].map((l,i)=>l+':'+pct([.1,.25,.5,.75,.9,.95,.99][i])).join('  '));
for(const T of [4,6,8,10,12,15,20,30]) console.log('ΔE<='+T, de.filter(v=>v<=T).length, (100*de.filter(v=>v<=T).length/de.length).toFixed(1)+'%');
// qu'est-ce qui est à fort contraste ? (>=20) : où ?
const hi=[];for(const s of S){if(s.area>4)continue;let best=Infinity;for(const [id] of contact[s.id])best=Math.min(best,Math.sqrt(distance(col[s.id],col[id])));if(best>=20&&contact[s.id].size)hi.push(s);}
console.log('petites sections à fort contraste (>=20):',hi.length);
// grille de densité 10x10 de ces sections
const gx=Array.from({length:10},()=>Array(10).fill(0));
for(const s of hi){const p=grid.indexOf(s.id);const x=p%w,y=Math.floor(p/w);gx[Math.min(9,Math.floor(y/100))][Math.min(9,Math.floor(x/66.8))]++;}
console.log(gx.map(r=>r.map(v=>String(v).padStart(4)).join('')).join('\n'));
