import fs from 'node:fs';
import {processImage} from './js/engine.js';
import * as orig from './js/engine.orig.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
for(const [tag,fn,opts] of [['base',orig.processImage,{}],['l60',processImage,{regularize:60}]]){
  const t=Date.now();
  const m=fn(data,w,h,{colors:26,minArea:1,smoothing:.24,...opts});
  const curves=(m.outline.match(/C/g)||[]).length, lines=(m.outline.match(/L/g)||[]).length;
  console.log(tag,'sections',m.sections.length,'courbes C',curves,'segments L',lines,'rings',m.sections.reduce((a,s)=>a+s.rings,0),(Date.now()-t)+'ms');
  const colors=m.sections.map(s=>m.palette[s.color].hex);
  // SVG : remplissage par section (même tracé partagé) + contours
  const parts=m.sections.map((s,i)=>`<path fill="${colors[i]}" d="${s.path}"/>`).join('');
  fs.writeFileSync(`out/vec_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>${parts}<path d="${m.outline}" fill="none" stroke="#555" stroke-width=".18" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  const print=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#9a9a9a" stroke-width=".16" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  fs.writeFileSync(`out/print_${tag}.svg`,print);
}
