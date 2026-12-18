/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mesh-solid-fixtures.mjs — meshes with a known truth for Mesh to solid (MW.941): wavyBlock() a scanned-looking free-form top on a
 * block, blob() a closed free-form lump (no flat or round face at all). Both { positions (mm, Y up), indices }.
 */
export function wavyBlock(nx=30,ny=24){const W=60,D=40,P=[],I=[],key=new Map();
const h=(x,y)=>15+4*Math.sin(x/W*5)*Math.cos(y/D*4)+2*Math.cos(x/W*9+y/D*3);
const v=(x,y,z)=>{const k=[x,y,z].map(a=>a.toFixed(6)).join();if(!key.has(k)){key.set(k,P.length/3);P.push(x,z,-y);}return key.get(k);};
const q=(a,b,c,d)=>I.push(a,b,c,a,c,d);
const xs=Array.from({length:nx+1},(_,i)=>W*i/nx),ys=Array.from({length:ny+1},(_,i)=>D*i/ny);
for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const [a,b,c,d]=[xs[i],xs[i+1],ys[j],ys[j+1]];
q(v(a,c,h(a,c)),v(b,c,h(b,c)),v(b,d,h(b,d)),v(a,d,h(a,d)));q(v(a,c,0),v(a,d,0),v(b,d,0),v(b,c,0));}
for(let i=0;i<nx;i++){const [a,b]=[xs[i],xs[i+1]];q(v(a,0,0),v(b,0,0),v(b,0,h(b,0)),v(a,0,h(a,0)));q(v(b,D,0),v(a,D,0),v(a,D,h(a,D)),v(b,D,h(b,D)));}
for(let j=0;j<ny;j++){const [c,d]=[ys[j],ys[j+1]];q(v(0,d,0),v(0,c,0),v(0,c,h(0,c)),v(0,d,h(0,d)));q(v(W,c,0),v(W,d,0),v(W,d,h(W,d)),v(W,c,h(W,c)));}
return {positions:Float64Array.from(P),indices:Uint32Array.from(I)};}
export function blob(n=40){const P=[],I=[];const id=(i,j)=>i===0?0:i===n?1:2+(i-1)*(2*n)+(j%(2*n));
const pt=(t,p)=>{const r=25*(1+0.18*Math.sin(3*t)*Math.cos(4*p)+0.1*Math.cos(5*t+p));return [r*Math.sin(t)*Math.cos(p),r*Math.cos(t),-r*Math.sin(t)*Math.sin(p)];};
P.push(...pt(0,0),...pt(Math.PI,0));for(let i=1;i<n;i++)for(let j=0;j<2*n;j++)P.push(...pt(Math.PI*i/n,Math.PI*j/n));
for(let j=0;j<2*n;j++){I.push(0,id(1,j),id(1,j+1));I.push(1,id(n-1,j+1),id(n-1,j));for(let i=1;i<n-1;i++)I.push(id(i,j),id(i+1,j),id(i+1,j+1),id(i,j),id(i+1,j+1),id(i,j+1));}
return {positions:Float64Array.from(P),indices:Uint32Array.from(I)};}
