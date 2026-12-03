import fs from 'node:fs';
import {processImage} from './js/engine.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const configs={l60t48:{regularize:60,thinLines:48,thinPasses:3},l60tinf:{regularize:60,thinLines:1e9,thinPasses:3}};
for(const [tag,opts] of Object.entries(configs)){
  const m=processImage(data,w,h,{colors:26,minArea:1,smoothing:.24,...opts});
  console.log(tag,'sections',m.sections.length,'<=4',m.sections.filter(s=>s.area<=4).length,'courbes',(m.outline.match(/C/g)||[]).length);
  fs.writeFileSync(`out/print_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#9a9a9a" stroke-width=".16" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  const colors=m.sections.map(s=>m.palette[s.color].hex);
  fs.writeFileSync(`out/vec_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${m.sections.map((s,i)=>`<path fill="${colors[i]}" d="${s.path}"/>`).join('')}<path d="${m.outline}" fill="none" stroke="#555" stroke-width=".16" stroke-linejoin="round"/></svg>`);
  fs.writeFileSync(`out/model_${tag}.json`,JSON.stringify({w,h,count:m.sections.length}));
}
