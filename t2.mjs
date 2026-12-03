import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1336,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const m=processImage(data,W,H,{colors:26,minArea:1,smoothing:.24,fieldSigma:2.0});
const a=m.sections.map(s=>s.area/4);
const b=[1,4,9,25,100];let prev=0;const out={};
for(const t of b){out['≤'+t+' px² (échelle 668)']=a.filter(v=>v<=t).length;}
console.log('sections',m.sections.length,out);
fs.writeFileSync('out/t2_print.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#9a9a9a" stroke-width=".32" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
const col=m.sections.map(s=>m.palette[s.color].hex);
fs.writeFileSync('out/t2_color.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${m.sections.map((s,i)=>`<path fill="${col[i]}" stroke="${col[i]}" stroke-width=".4" d="${s.path}"/>`).join('')}</svg>`);
