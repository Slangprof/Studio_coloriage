import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1500,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync('out/eiffel.rgba'));
const m=processImage(data,W,H,{colors:13,minArea:40,smoothing:.24,fieldSigma:2.5,straighten:1,regularize:0,thinLines:0});
let open=0,rings=0;
for(const s of m.sections){for(const sub of s.path.split('M').filter(Boolean)){rings++;if(!/Z\s*$/i.test(sub.trim()))open++;}}
console.log('sections',m.sections.length,'contours',rings,'non fermés',open);
const g=new Int32Array(W*H);let q=0;for(let i=0;i<m.grid.length;i+=2){g.fill(m.grid[i],q,q+m.grid[i+1]);q+=m.grid[i+1];}
fs.writeFileSync('out/e_grid.bin',Buffer.from(g.buffer));
fs.writeFileSync('out/e_areas.json',JSON.stringify(m.sections.map(s=>s.area)));
