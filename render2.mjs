import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1336,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const cfg={s15:{fieldSigma:1.5},s2:{fieldSigma:2},s2old:{fieldSigma:2,regularize:60,thinLines:48,thinPasses:3}};
for(const [tag,o] of Object.entries(cfg)){
  const m=processImage(data,W,H,{colors:26,minArea:1,smoothing:.24,...o});
  fs.writeFileSync(`out/r2_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#9a9a9a" stroke-width=".32" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  const col=m.sections.map(s=>m.palette[s.color].hex);
  fs.writeFileSync(`out/r2c_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${m.sections.map((s,i)=>`<path fill="${col[i]}" stroke="${col[i]}" stroke-width=".4" d="${s.path}"/>`).join('')}</svg>`);
  console.log(tag,m.sections.length);
}
