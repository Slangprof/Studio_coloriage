import test from 'node:test';
import assert from 'node:assert/strict';
import {straightenChains} from '../js/straighten.js';
test('un tronçon qui ondule de 0,5 px est ramené sur sa corde, extrémités intactes',()=>{
  const pts=[];for(let y=0;y<=60;y+=3) pts.push([10+(y%6?0.5:0),y]);
  const c=[{points:pts.map(p=>p.slice())}];
  straightenChains(c,1,20);
  const q=c[0].points;
  assert.deepEqual(q[0],pts[0]);assert.deepEqual(q.at(-1),pts.at(-1));
  const dx=Math.max(...q.map(p=>Math.abs(p[0]-q[0][0]-(q.at(-1)[0]-q[0][0])*(p[1]/60))));
  assert.ok(dx<1e-9);assert.equal(q.length,pts.length);
});
test('une vraie courbe n’est pas redressée',()=>{
  const pts=[];for(let i=0;i<=40;i++) pts.push([15*Math.cos(i/10),15*Math.sin(i/10)]);
  const c=[{points:pts.map(p=>p.slice())}];straightenChains(c,1,20);
  assert.deepEqual(c[0].points[20],pts[20]);
});
