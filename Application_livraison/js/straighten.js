// Redresse les tronçons presque droits d'une frontière : les points intermédiaires
// d'un tronçon dont l'écart à la corde reste sous `tol` pixels sont ramenés sur la corde.
// Les points du bord de la page ne bougent jamais (sinon la somme des aires n'est plus exacte).
// Le nombre de points ne change pas ; les extrémités (jonctions) ne bougent pas.
export function straightenChains(chains,tol,minLength,width,height){
  const onBorder=q=>q[0]===0||q[1]===0||q[0]===width||q[1]===height;
  for(const chain of chains){
    const p=chain.points,n=p.length;
    let i=0;
    while(i<n-2){
      let best=-1;
      for(let j=i+2;j<n;j++){
        const [ax,ay]=p[i],[bx,by]=p[j],dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
        if(!len) break;
        let ok=true,prev=0;
        for(let k=i+1;k<j;k++){
          const t=((p[k][0]-ax)*dx+(p[k][1]-ay)*dy)/(len*len);
          const d=Math.abs((p[k][0]-ax)*dy-(p[k][1]-ay)*dx)/len;
          if(d>tol||t<prev-1e-9||t<0||t>1||onBorder(p[k])){ok=false;break;}
          prev=t;
        }
        if(!ok) break;
        if(len>=minLength) best=j;
      }
      if(best<0){i++;continue;}
      const [ax,ay]=p[i],[bx,by]=p[best],dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;
      for(let k=i+1;k<best;k++){
        const t=((p[k][0]-ax)*dx+(p[k][1]-ay)*dy)/l2;
        p[k]=[ax+t*dx,ay+t*dy];
      }
      i=best;
    }
  }
}
