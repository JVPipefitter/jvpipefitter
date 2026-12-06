const fs=require('fs');
const D='node_modules/d3-celestial/data/';
const r2=x=>Math.round(x*100)/100;
// ---- stars
const sf=JSON.parse(fs.readFileSync(D+'stars.6.json')).features.filter(f=>f.properties.mag<=5.0);
const names=JSON.parse(fs.readFileSync(D+'starnames.json'));
const greek={'α':'Alpha','β':'Beta','γ':'Gamma','δ':'Delta','ε':'Epsilon','ζ':'Zeta','η':'Eta','θ':'Theta','ι':'Iota','κ':'Kappa','λ':'Lambda','μ':'Mu','ν':'Nu','ξ':'Xi','ο':'Omicron','π':'Pi','ρ':'Rho','σ':'Sigma','τ':'Tau','υ':'Upsilon','φ':'Phi','χ':'Chi','ψ':'Psi','ω':'Omega'};
const stars=[]; // [ra,dec,mag,bv,label]
let named=0;
sf.sort((a,b)=>a.properties.mag-b.properties.mag);
for(const f of sf){
  let [lon,lat]=f.geometry.coordinates; if(lon<0)lon+=360;
  const n=names[f.id]||{}; let label='';
  if(n.name && f.properties.mag<=3.4){label=n.name;named++;}
  else if(n.bayer && f.properties.mag<=4.2){label=(greek[n.bayer]||n.bayer)+' '+(n.c||'');}
  stars.push([Math.round(lon*100),Math.round(lat*100),Math.round(f.properties.mag*100),Math.round((parseFloat(f.properties.bv)||0)*100),label]);
}
console.log('stars',stars.length,'named',named);
// ---- constellations
const cl=JSON.parse(fs.readFileSync(D+'constellations.lines.json')).features;
const cn=JSON.parse(fs.readFileSync(D+'constellations.json')).features;
const cnm={};cn.forEach(f=>cnm[f.id]=f);
const cons=cl.map(f=>{const c=cnm[f.id];const d=c&&c.geometry.coordinates;
  return {id:f.id,name:c?c.properties.name:f.id,c:d?[d[0]<0?d[0]+360:d[0],d[1]]:null,
   l:f.geometry.coordinates.map(line=>line.map(p=>[Math.round((p[0]<0?p[0]+360:p[0])*100),Math.round(p[1]*100)]))};});
console.log('cons',cons.length);
// ---- milky way
const mw=JSON.parse(fs.readFileSync(D+'milkyway.json')).features.map(f=>{
  const rings=f.geometry.coordinates; const out=[];
  for(const ring of rings){ // decimate to >=1.2 deg
    const pts=[];let last=null;
    for(const p of ring){ if(!last||Math.hypot(p[0]-last[0],p[1]-last[1])>=1.5){pts.push([Math.round(p[0]*10),Math.round(p[1]*10)]);last=p;} }
    if(pts.length>=4)out.push(pts);
  } return out;});
// ---- land
const topo=JSON.parse(fs.readFileSync('node_modules/world-atlas/land-110m.json'));
const tc=require('topojson-client');
const land=tc.feature(topo,topo.objects.land);
const polys=[];
const geoms=land.type==='FeatureCollection'?land.features.map(f=>f.geometry):[land.geometry||land];
for(const g of geoms){ const ps=g.type==='Polygon'?[g.coordinates]:g.coordinates; for(const p of ps){ polys.push(p[0].map(q=>[Math.round(q[0]*10),Math.round(q[1]*10)])); } }
const out={stars,cons,mw,land:polys};
fs.writeFileSync('src/skydata.json',JSON.stringify(out));
console.log('skydata bytes',fs.statSync('src/skydata.json').size, 'mw',JSON.stringify(mw).length,'land',JSON.stringify(polys).length, polys.length);
