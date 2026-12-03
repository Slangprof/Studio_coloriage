// Lissage du champ d'étiquettes : chaque couleur est floutée comme une image en noir et blanc
// (1 là où la couleur est présente, 0 ailleurs), puis chaque pixel prend la couleur la plus
// présente autour de lui. Une frontière en escalier devient une pente régulière, une bande
// d'un pixel disparaît, un trait droit reste droit. Le résultat est toujours une partition
// complète : chaque pixel a une seule couleur, donc les frontières sont partagées.
// Déterministe : ordre fixe des couleurs, égalité départagée par le plus petit numéro.
export function smoothLabelField(classes,count,width,height,sigma){
  const n=classes.length;
  const radius=Math.max(1,Math.ceil(sigma*2.5));
  const kernel=new Float32Array(radius*2+1);
  let total=0;
  for(let i=-radius;i<=radius;i++){kernel[i+radius]=Math.exp(-i*i/(2*sigma*sigma));total+=kernel[i+radius];}
  for(let i=0;i<kernel.length;i++) kernel[i]/=total;
  const best=new Float32Array(n).fill(-1),label=new Uint16Array(n);
  const indicator=new Float32Array(n),pass=new Float32Array(n),blurred=new Float32Array(n);
  const present=new Uint8Array(count);
  for(let p=0;p<n;p++) present[classes[p]]=1;
  for(let c=0;c<count;c++){
    if(!present[c]) continue;
    for(let p=0;p<n;p++) indicator[p]=classes[p]===c?1:0;
    // horizontal
    for(let y=0;y<height;y++){
      const row=y*width;
      for(let x=0;x<width;x++){
        let sum=0;
        for(let k=-radius;k<=radius;k++){
          let xx=x+k;if(xx<0)xx=0;else if(xx>=width)xx=width-1;
          sum+=kernel[k+radius]*indicator[row+xx];
        }
        pass[row+x]=sum;
      }
    }
    // vertical
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      let sum=0;
      for(let k=-radius;k<=radius;k++){
        let yy=y+k;if(yy<0)yy=0;else if(yy>=height)yy=height-1;
        sum+=kernel[k+radius]*pass[yy*width+x];
      }
      blurred[y*width+x]=sum;
    }
    for(let p=0;p<n;p++) if(blurred[p]>best[p]+1e-6){best[p]=blurred[p];label[p]=c;}
  }
  let changed=0;
  for(let p=0;p<n;p++) if(classes[p]!==label[p]){classes[p]=label[p];changed++;}
  return changed;
}
