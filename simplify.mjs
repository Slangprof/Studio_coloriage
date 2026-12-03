import fs from 'node:fs';
import {processImage} from './js/engine.js';
const {w:W,h:H}=JSON.parse(fs.readFileSync('out/crop_size.json'));
const data=new Uint8ClampedArray(fs.readFileSync(`out/crop_${W}x${H}.rgba`));
const mm=287/H, need=pt=>Math.ceil((0.72*pt*0.3528*0.5+0.4)/mm)+1;
const out=[];
for(const [sg,min] of [[2,1],[2.5,12],[2.5,40],[3,40],[3,100]]){
  const m=processImage(data,W,H,{colors:13,minArea:min,smoothing:.24,fieldSigma:sg});
  const d=m.sections.map(s=>s.label?.depth??0),n=m.sections.length,ok=pt=>d.filter(v=>v>=need(pt)).length;
  console.log(`lissage ${sg}, fusion ${String(min).padStart(3)} px²`.padEnd(34),'| sections',String(n).padStart(5),'| lettre 5 pt :',String(ok(5)).padStart(4),`(${(100*ok(5)/n).toFixed(0)} %)`,'| 2,5 pt :',String(ok(2.5)).padStart(4),`(${(100*ok(2.5)/n).toFixed(0)} %)`,'| sans place :',n-ok(2.5));
  const tag=`s${sg}_m${min}`;
  fs.writeFileSync(`out/simp_${tag}_print.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#8a8a8a" stroke-width=".55" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  const col=m.sections.map(s=>m.palette[s.color].hex);
  fs.writeFileSync(`out/simp_${tag}_color.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${m.sections.map((s,i)=>`<path fill="${col[i]}" stroke="${col[i]}" stroke-width=".4" d="${s.path}"/>`).join('')}</svg>`);
}
