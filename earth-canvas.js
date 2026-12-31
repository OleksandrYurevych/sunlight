/* WebGL-free, orthographic Earth fallback: same geography, links and controls. */
window.SLWorldGlobeFallback=(container,countries)=>{
'use strict';
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return false;
const layer=document.createElement('div');layer.className='sl-earth-flat-markers';canvas.className='sl-earth-flat-canvas';canvas.setAttribute('aria-label','Interactive Earth. Use zoom buttons and drag to rotate.');container.replaceChildren(canvas,layer);container.dataset.renderMode='canvas2d';
const styleSelect=document.getElementById('sl-earth-style'),status=document.getElementById('sl-earth-status'),styles={marble:{file:'earth-blue-marble.jpg',glow:'#65cfff'},day:{file:'earth-day.jpg',glow:'#8ed9ff'},night:{file:'earth-night.jpg',glow:'#6887ff'},gold:{file:'earth-day.jpg',glow:'#ffd477'}},assets='https://cdn.jsdelivr.net/npm/three-globe/example/img/';const rad=Math.PI/180,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let lat=20,lng=10,zoom=.73,mode='marble',loadSeq=0,texture=null,buf=null,size=0,dirty=true,holdUntil=0,pointer=new Map(),pinch=0,lastMode='',searchHold=false;
const markerList=countries.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)).map(p=>{
 const a=document.createElement('a');a.className='sl-earth-flat-flag';a.dataset.countryCode=p.code;a.href=p.url;a.target='_blank';a.rel='noopener noreferrer';a.title=p.name;a.setAttribute('aria-label','Visit '+p.name+' community');a.draggable=false;const flag=document.createElement('img');flag.alt=p.name;flag.draggable=false;if(p.code.toLowerCase()==='ru')a.textContent='RU';else{flag.src='https://flagcdn.com/w40/'+p.code.toLowerCase()+'.png';flag.onerror=()=>{a.textContent=p.code};a.append(flag)};layer.append(a);
 const f=p.lat*rad,l=p.lng*rad;return{a,code:p.code,x:Math.cos(f)*Math.cos(l),y:Math.sin(f),z:Math.cos(f)*Math.sin(l)}
});
function loadTexture(next){if(!styles[next])next='marble';const seq=++loadSeq,file=styles[next].file;status.textContent='';styleSelect.value=next;const urls=next==='marble'?['https://unpkg.com/three-globe/example/img/'+file,assets+file]:[assets+file,'https://unpkg.com/three-globe/example/img/'+file];
 function attempt(i){if(i>=urls.length){if(seq===loadSeq){status.textContent='Texture unavailable; country links remain available.';styleSelect.value=mode;dirty=true}return}const img=new Image();img.crossOrigin='anonymous';img.onload=()=>{if(seq!==loadSeq)return;try{const t=document.createElement('canvas');t.width=1024;t.height=512;const c=t.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0,t.width,t.height);texture={pixels:c.getImageData(0,0,t.width,t.height).data,w:t.width,h:t.height};mode=next;styleSelect.value=mode;updateHalo();try{localStorage.setItem('sl-earth-style-v1',mode)}catch{};dirty=true;draw()}catch{attempt(i+1)}};img.onerror=()=>{if(seq===loadSeq)attempt(i+1)};img.src=urls[i]}attempt(0);
}
function resize(){const n=Math.max(100,Math.min(420,Math.round(container.clientWidth)));if(n===size)return;size=n;canvas.width=canvas.height=n;buf=ctx.createImageData(n,n);dirty=true;draw()}
function updateHalo(){const c=styles[mode].glow.slice(1),rgb=[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)).join(',');const r=Math.min(94,zoom*100),spread=Math.min(22,99-r);container.style.setProperty('--earth-halo-rgb',rgb);container.style.setProperty('--earth-halo-radius',r+'%');container.style.setProperty('--earth-halo-mid',(r+spread*.36)+'%');container.style.setProperty('--earth-halo-end',(r+spread)+'%')}
function draw(){
 if(!size||!buf||!dirty)return;dirty=false;updateHalo();
 const p=lat*rad,l=lng*rad,sp=Math.sin(p),cp=Math.cos(p),sl=Math.sin(l),cl=Math.cos(l),r=size*zoom/2,mid=size/2,d=buf.data;d.fill(0);
 const t=texture;const golden=mode==='gold';
 for(let j=Math.max(0,Math.floor(mid-r));j<Math.min(size,Math.ceil(mid+r));j++){const ny=(mid-j-.5)/r;for(let i=Math.max(0,Math.floor(mid-r));i<Math.min(size,Math.ceil(mid+r));i++){const nx=(i+.5-mid)/r,sq=nx*nx+ny*ny;if(sq>=1)continue;const nz=Math.sqrt(1-sq);const X=nz*cp*cl-nx*sl-ny*sp*cl,Y=nz*sp+ny*cp,Z=nz*cp*sl+nx*cl-ny*sp*sl;
 const out=(j*size+i)*4,shade=.70+.30*nz;
 let red=26,green=65,blue=108;if(t){const tx=((Math.floor((Math.atan2(Z,X)/(2*Math.PI)+.5)*t.w)%t.w)+t.w)%t.w,ty=Math.max(0,Math.min(t.h-1,Math.floor((.5-Math.asin(Math.max(-1,Math.min(1,Y)))/Math.PI)*t.h))),idx=(ty*t.w+tx)*4;red=t.pixels[idx];green=t.pixels[idx+1];blue=t.pixels[idx+2];}
 if(golden){const lum=.3*red+.59*green+.11*blue;red=Math.min(255,lum*1.22+26);green=Math.min(255,lum*.88+16);blue=lum*.48+8;}
 d[out]=red*shade;d[out+1]=green*shade;d[out+2]=blue*shade;d[out+3]=Math.min(255,(1-Math.sqrt(sq))*r*255);
 }}
 ctx.putImageData(buf,0,0);
 for(const m of markerList){const depth=m.x*cp*cl+m.y*sp+m.z*cp*sl,xx=-m.x*sl+m.z*cl,yy=-m.x*sp*cl+m.y*cp-m.z*sp*sl;
 m.a.hidden=depth<=.14;if(depth>.14){m.a.style.left=(50+xx*zoom*50)+'%';m.a.style.top=(50-yy*zoom*50)+'%';m.a.style.zIndex=String(Math.round(depth*100));}}
}
function focusCountry(code,region){const country=countries.find(c=>c.code===code&&Number.isFinite(c.lat)&&Number.isFinite(c.lng)),target=country||((region&&Number.isFinite(region.lat)&&Number.isFinite(region.lng))?region:null);for(const m of markerList)m.a.classList.toggle('sl-country-map-highlight',!!country&&m.code===country.code);searchHold=!!target;if(!target)return;lat=target.lat;lng=target.lng;if(!country)zoom=.73;dirty=true;draw()}
container.addEventListener('sl-country-focus',e=>focusCountry(e.detail?.code||'',e.detail?.region));
function setZoom(v){zoom=Math.max(.35,Math.min(.94,v));dirty=true;draw()}
function deltaZoom(k){holdUntil=Date.now()+1200;setZoom(zoom*k)}
function end(e){pointer.delete(e.pointerId);pinch=0;holdUntil=Date.now()+1200}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;searchHold=false;pointer.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);holdUntil=Date.now()+1200;});
canvas.addEventListener('pointermove',e=>{const prev=pointer.get(e.pointerId);if(!prev)return;pointer.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointer.size===2){const [a,b]=[...pointer.values()],dist=Math.hypot(a.x-b.x,a.y-b.y);if(pinch>0)setZoom(zoom*dist/pinch);pinch=dist;}
 else if(pointer.size===1){lng-=(e.clientX-prev.x)*220/Math.max(1,container.clientWidth);lat=Math.max(-89,Math.min(89,lat+(e.clientY-prev.y)*160/Math.max(1,container.clientHeight)));dirty=true;draw();}
 holdUntil=Date.now()+1200});
for(const e of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(e,end);
canvas.addEventListener('wheel',e=>{e.preventDefault();deltaZoom(e.deltaY>0?.93:1.07)},{passive:false});
container.addEventListener('mouseenter',()=>holdUntil=Infinity);container.addEventListener('mouseleave',()=>holdUntil=Date.now()+1200);
styleSelect.onchange=()=>loadTexture(styleSelect.value);
document.getElementById('sl-earth-zoom-in').onclick=()=>deltaZoom(1.14);document.getElementById('sl-earth-zoom-out').onclick=()=>deltaZoom(.87);document.getElementById('sl-earth-reset').onclick=()=>{delete container.dataset.countryFocus;delete container.dataset.regionFocus;container.dispatchEvent(new CustomEvent('sl-country-focus',{detail:{code:''}}));lat=20;lng=10;holdUntil=Date.now()+1200;setZoom(.73)};
let initial='marble';try{initial=localStorage.getItem('sl-earth-style-v1')||'marble'}catch{};const requested=new URL(location.href).searchParams.get('earth');if(styles[requested])initial=requested;
if(window.ResizeObserver)new ResizeObserver(resize).observe(container);else window.addEventListener('resize',resize);resize();loadTexture(initial);if(container.dataset.countryFocus||container.dataset.regionFocus)focusCountry(container.dataset.countryFocus,window.SLCountryVoice?.regionById(container.dataset.regionFocus)||window.SLWorldGeoAtlas?.get(container.dataset.regionFocus));
if(!reduce)setInterval(()=>{if(!document.hidden&&!searchHold&&pointer.size===0&&Date.now()>holdUntil){lng=(lng+.20)%360;dirty=true;draw()}},66);
return true;
};