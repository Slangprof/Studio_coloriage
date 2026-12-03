import fs from 'node:fs';
import {processImage,mergeSections} from './js/engine.js';
import {assignPalette,check} from './js/document.js';
const W=1500,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync('out/eiffel.rgba'));
const s={codes:'',codeMode:'letters',pageWidth:9,pageHeight:12,margin:.35,columns:9,swatchWidth:20,swatchHeight:7,gap:2,font:5,fontMin:2.5,lineWidth:.09,lineColor:'#bcbcbc',lineOpacity:1,textColor:'#aaaaaa',textOpacity:1,radius:1,swatchFont:7,swatchStroke:.2,colorOutline:true};
const measure=(code,size)=>({width:size*.6*code.length+size*.15,height:size*1.15});
let m=processImage(data,W,H,{colors:13,minArea:40,smoothing:.24,fieldSigma:2.5,straighten:1,regularize:0,thinLines:0});
for(let round=0;round<4;round++){
  assignPalette(m,null);const r=check(m,s,measure);
  const bad=m.sections.filter(x=>!r.labels.has(x.id)).map(x=>x.id);
  console.log('tour',round,'| sections',m.sections.length,'| avec lettre',r.labels.size,'| sans lettre',bad.length);
  if(!bad.length) break;
  m=mergeSections(m,bad);
}
assignPalette(m,null);const r=check(m,s,measure);
console.log(r.errors.filter(e=>!e.message.startsWith('Caractère')).map(e=>e.message));console.log('final | sections',m.sections.length,'| sans lettre',m.sections.filter(x=>!r.labels.has(x.id)).length,'| autres erreurs',r.errors.filter(e=>!e.message.startsWith('Caractère')).length);
const col=m.sections.map(x=>m.palette[x.color].hex);
fs.writeFileSync('out/l_print.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${m.outline}" fill="none" stroke="#222" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
fs.writeFileSync('out/l_color.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${m.sections.map((x,i)=>`<path fill="${col[i]}" stroke="${col[i]}" stroke-width=".4" d="${x.path}"/>`).join('')}</svg>`);
