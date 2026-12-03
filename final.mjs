import fs from 'node:fs';
import {processImage} from './js/engine.js';
import * as orig from './js/engine.orig.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const unpack=m=>{const g=new Int32Array(w*h);let p=0;for(let i=0;i<m.grid.length;i+=2){g.fill(m.grid[i],p,p+m.grid[i+1]);p+=m.grid[i+1];}return g;};
for(const [tag,fn,opts] of [['avant',orig.processImage,{}],['apres',processImage,{regularize:60,thinLines:48,thinPasses:3}]]){
  const m=fn(data,w,h,{colors:26,minArea:1,smoothing:.24,...opts});
  fs.writeFileSync(`out/fgrid_${tag}.bin`,Buffer.from(unpack(m).buffer));
  fs.writeFileSync(`out/fpal_${tag}.json`,JSON.stringify(m.sections.map(s=>m.palette[s.color].hex)));
  const stroke='#9a9a9a';
  fs.writeFileSync(`out/fprint_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="${stroke}" stroke-width=".16" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  const colors=m.sections.map(s=>m.palette[s.color].hex);
  fs.writeFileSync(`out/fcolor_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${m.sections.map((s,i)=>`<path fill="${colors[i]}" stroke="${colors[i]}" stroke-width=".3" d="${s.path}"/>`).join('')}</svg>`);
  console.log(tag,m.sections.length,m.sections.filter(s=>s.area<=4).length);
}
