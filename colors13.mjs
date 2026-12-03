import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1336,H=2000,mm=210.8/W;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const need=pt=>Math.ceil((0.72*pt*0.3528*0.5+0.4)/mm)+1;
for(const [colors,minArea,sg] of [[11,1,2],[13,1,2],[15,1,2],[13,4,2],[13,12,2],[13,1,2.5]]){
  const t=Date.now();
  const m=processImage(data,W,H,{colors,minArea,smoothing:.24,fieldSigma:sg});
  const d=m.sections.map(s=>s.label?.depth??0),n=m.sections.length;
  const ok=pt=>d.filter(v=>v>=need(pt)).length;
  console.log(`${colors} couleurs, fusion ${String(minArea).padStart(2)} px², lissage ${sg}`.padEnd(40),'| sections',String(n).padStart(5),'| 5 pt :',String(ok(5)).padStart(4),`(${(100*ok(5)/n).toFixed(0)} %)`,'| 2,5 pt :',String(ok(2.5)).padStart(4),`(${(100*ok(2.5)/n).toFixed(0)} %)`,'| sans place :',String(n-ok(2.5)).padStart(5),'|',((Date.now()-t)/1000).toFixed(0)+'s');
  if(colors===13&&minArea===1&&sg===2){
    fs.writeFileSync('out/c13_print.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#9a9a9a" stroke-width=".32" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
    const col=m.sections.map(s=>m.palette[s.color].hex);
    fs.writeFileSync('out/c13_color.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${m.sections.map((s,i)=>`<path fill="${col[i]}" stroke="${col[i]}" stroke-width=".4" d="${s.path}"/>`).join('')}</svg>`);
    console.log('   palette :',m.palette.map(p=>p.hex).join(' '));
  }
}
