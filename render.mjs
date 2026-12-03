import fs from 'node:fs';
import {measure} from './measure.mjs';
const configs={base:{}, clean:{cleanTransitions:true}, l40:{regularize:40}, l60:{regularize:60}};
const only=process.argv.slice(2);
for(const [name,opts] of Object.entries(configs)){
  if(only.length&&!only.includes(name)) continue;
  const {m,grid}=measure(opts,name);
  fs.writeFileSync(`out/grid_${name}.bin`,Buffer.from(grid.buffer));
  fs.writeFileSync(`out/pal_${name}.json`,JSON.stringify({sectionColor:m.sections.map(s=>m.palette[s.color].hex)}));
}
