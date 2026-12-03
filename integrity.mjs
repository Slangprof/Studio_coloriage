import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1336,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const tag=process.argv[2],opts=JSON.parse(process.argv[3]);
const o={colors:26,minArea:1,smoothing:.24,...opts};
const m=processImage(data,W,H,o),m2=processImage(data,W,H,o);
const g=new Int32Array(W*H);let q=0;for(let i=0;i<m.grid.length;i+=2){g.fill(m.grid[i],q,q+m.grid[i+1]);q+=m.grid[i+1];}
fs.writeFileSync(`out/int_${tag}.grid`,Buffer.from(g.buffer));
const area=m.sections.reduce((n,s)=>n+s.area,0);
let sym=true;for(const s of m.sections) for(const n of s.adjacent) if(!m.sections[n].adjacent.includes(s.id)) sym=false;
console.log(tag,'| sections',m.sections.length,'| aire',area===W*H?'complète':'ERREUR '+area,'| déterministe',m.outline===m2.outline&&JSON.stringify(m.grid)===JSON.stringify(m2.grid),'| adjacences symétriques',sym,'| sans tracé',m.sections.filter(s=>!s.path).length);
const id=i=>`rgb(${i>>16&255},${i>>8&255},${i&255})`;
fs.writeFileSync(`out/int_${tag}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" shape-rendering="crispEdges"><rect width="${W}" height="${H}" fill="rgb(255,255,255)"/>${m.sections.map(s=>`<path fill="${id(s.id)}" fill-rule="evenodd" d="${s.path}"/>`).join('')}</svg>`);
