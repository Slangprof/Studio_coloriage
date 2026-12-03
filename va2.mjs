

import fs from 'node:fs';
import {processImage} from './js/engine.js';
import {rings} from './js/document.js';
const W=1500,H=2000;const data=new Uint8ClampedArray(fs.readFileSync('out/eiffel.rgba'));
const m=processImage(data,W,H,{colors:13,minArea:40,smoothing:+process.argv[2],fieldSigma:2.5,straighten:1,regularize:0,thinLines:0});
let tot=0;const per=[];
for(const s of m.sections){let a=0;for(const ring of rings(s.path)) for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [x,y]=ring[i],[ax,ay]=ring[j];a+=(ax*y-x*ay)/2;}
 tot+=a;per.push([Math.abs(Math.abs(a)-s.area),s.id,s.area,a]);}
console.log('total',tot,'attendu',W*H,'écart',tot-W*H);
per.sort((a,b)=>b[0]-a[0]);console.log(per.slice(0,5));
console.log(m.sections[per[0][1]].path.slice(0,200));
