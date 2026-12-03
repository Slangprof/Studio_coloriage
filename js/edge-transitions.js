// Reassign mixed pixels only where two different surfaces are supported on
// opposite sides. Isolated accents in an otherwise uniform area stay intact.
export function reassignEdgeTransitions(data,classes,width,height){
  const edits=new Int32Array(classes.length).fill(-1);
  const directions=[[1,0],[0,1],[1,1],[-1,1]];
  for(let y=2;y<height-2;y++) for(let x=2;x<width-2;x++){
    const p=y*width+x,c=classes[p],offset=p*4;
    if(classes[p-1]===c&&classes[p+1]===c&&classes[p-width]===c&&classes[p+width]===c) continue;
    let best=Infinity;
    for(const [dx,dy] of directions){
      const d=dy*width+dx;
      const a=p-d,b=p+d,ca=classes[a],cb=classes[b];
      if(ca===cb||ca===c||cb===c||classes[a-d]!==ca||classes[b+d]!==cb) continue;
      if(dx&&dy&&![p-1,p+1,p-width,p+width].some(q=>classes[q]===ca||classes[q]===cb)) continue;
      const ai=(a-d)*4,bi=(b+d)*4;
      const dr=data[bi]-data[ai],dg=data[bi+1]-data[ai+1],db=data[bi+2]-data[ai+2];
      const r=data[offset]-data[ai],g=data[offset+1]-data[ai+1],bl=data[offset+2]-data[ai+2];
      const contrast=dr*dr+dg*dg+db*db;
      if(contrast<20**2) continue;
      const blend=(r*dr+g*dg+bl*db)/contrast;
      if(blend<.12||blend>.88) continue;
      const error=(r-blend*dr)**2+(g-blend*dg)**2+(bl-blend*db)**2;
      if(error>Math.min(13**2,contrast*.04)||error>=best) continue;
      best=error;
      edits[p]=blend<.5?ca:cb;
    }
  }
  let changed=0;
  for(let p=0;p<classes.length;p++) if(edits[p]>=0){
    classes[p]=edits[p];
    changed++;
  }
  return changed;
}
