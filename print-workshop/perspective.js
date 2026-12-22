export const corners=[[0,0],[1,0],[1,1],[0,1]]

export function validCorners(points) {
  return points.every(([x,y],i)=>{
    const [bx,by]=points[(i+1)%4], [cx,cy]=points[(i+2)%4]
    return (bx-x)*(cy-by)-(by-y)*(cx-bx)>.008
  })
}

export function rectify(source,points) {
  if (!validCorners(points)) throw new Error('裁剪框的四角不能交叉。')
  if(points.every(([x,y],i)=>x===corners[i][0] && y===corners[i][1])) return source
  const [a,b,c,d]=points.map(([x,y])=>[x*(source.width-1),y*(source.height-1)])
  const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
  const w=Math.max(2,Math.round((distance(a,b)+distance(d,c))/2))
  const h=Math.max(2,Math.round((distance(a,d)+distance(b,c))/2))
  const [x0,y0]=a,[x1,y1]=b,[x2,y2]=c,[x3,y3]=d
  const dx=x1-x2,dy=y1-y2,ex=x3-x2,ey=y3-y2
  const sx=x0-x1+x2-x3,sy=y0-y1+y2-y3
  const det=dx*ey-ex*dy
  const g=(sx*ey-ex*sy)/det,k=(dx*sy-sx*dy)/det
  const out=Object.assign(document.createElement('canvas'),{width:w,height:h})
  const ctx=out.getContext('2d')
  const pixels=source.getContext('2d').getImageData(0,0,source.width,source.height).data
  const image=ctx.createImageData(w,h)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const u=x/(w-1),v=y/(h-1),z=1+g*u+k*v
    const px=Math.max(0,Math.min(source.width-1,(x0+(x1-x0+g*x1)*u+(x3-x0+k*x3)*v)/z))
    const py=Math.max(0,Math.min(source.height-1,(y0+(y1-y0+g*y1)*u+(y3-y0+k*y3)*v)/z))
    const ix=Math.floor(px),iy=Math.floor(py), fx=px-ix,fy=py-iy
    const left=(iy*source.width+ix)*4, right=(iy*source.width+Math.min(ix+1,source.width-1))*4
    const stride=iy<source.height-1?source.width*4:0
    const dst=(y*w+x)*4
    for(let channel=0;channel<4;channel++) {
      const l=left+channel,r=right+channel
      image.data[dst+channel]=(1-fy)*((1-fx)*pixels[l]+fx*pixels[r])+fy*((1-fx)*pixels[l+stride]+fx*pixels[r+stride])
    }
  }
  ctx.putImageData(image,0,0)
  return out
}
