import { t, locale } from './i18n.js';
import { captureAtlasView, directionToGaia } from './atlas-view-state.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { catalog, scales, seededRandom } from './data.js';
import { vertexShader, fragmentShader } from './shaders.js';
import { createXR } from './xr.js';
import { createDesktopImmersive } from './desktop-immersive.js';
import { createImmersiveEffects } from './immersive-effects.js';
import { createImmersiveEnvironment } from './immersive-environment.js';
import { createSpatialHud } from './spatial-hud.js';
import { moonRotationDays, setMoonOrientation } from './moon-orientation.js';
import { planetOrientation } from './planet-ephemeris.js';
import {orbitPath} from './orbit-paths.js';
import { createCombinedMap } from './combined-map.js';
import { loadCelestialCatalog } from './celestial-catalog.js';
import { createPlanetVisual, disposePlanetTextures, updatePlanetVisualLighting } from './planet-visuals.js';
import { hostView, exoplanets } from './planets.js';
import { createMoonEphemeris } from './moon-ephemeris.js';
import { solarMoons, moonsForPlanet, updateSolarPositions } from './moons.js';
import { planetCameraFraming, overviewDistance } from './planet-navigation.js';
import { loadConstellationSelection, loadConstellations } from './constellation-catalog.js';
import { createConstellationView } from './constellation-visuals.js';
import { makeEarthReference } from './earth-reference.js';
import { createCatalogueSkyView, catalogueObjectFov } from './catalogue-sky-visuals.js';

const SOLAR_OBJECTS = [...catalog.solar, ...solarMoons];
const GOLD = 0x68cfbb;
const vec = (a) => new THREE.Vector3(...a);
const ease = (t) => t*t*(3-2*t);

export class Universe {
  constructor({canvas,labelContainer,onSelect=()=>{},onMotionUpdate=()=>{},onScale=()=>{},onMessage=()=>{},onImmersiveChange=()=>{},onPreviewChange=()=>{},onNavigate=()=>{},onObjectLayersChange=()=>{},onGaiaStreamStatus=()=>{},onCatalogueProgress=()=>{},objectLayers={},initialCombined=false}) {
    this.moonEphemeris=createMoonEphemeris(solarMoons.map(moon=>moon.id));
    this.canvas=canvas; this.labelContainer=labelContainer;
    this.onSelect=onSelect;this.onMotionUpdate=onMotionUpdate;this.onScale=onScale;this.onMessage=onMessage;this.onImmersiveChange=onImmersiveChange;this.onNavigate=onNavigate;
    this.objectLayers=Object.fromEntries(['planets','stars','nebulae'].map(name=>[name,objectLayers[name]!==false]));this.onObjectLayersChange=onObjectLayersChange;this.onGaiaStreamStatus=onGaiaStreamStatus;this.gaiaSkyView=null;this.onCatalogueProgress=onCatalogueProgress;
    this.index=0;this.earthVisible=true;this.earthPerspective=false;this.immersive=false;this.focusedPlanet=null;this.focusedMoonSystem=null;this.viewContext=scales[0];this.objects=SOLAR_OBJECTS;this.systemHost=null;this.bodyVisuals=new Map();this.bodyWorldPosition=new THREE.Vector3();this.lightWorldPosition=new THREE.Vector3();this.bodyLightDirection=new THREE.Vector3();this.layers={labels:true,grid:true,particles:true};this.quality='high';
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.autoRotate=!this.reducedMotion;this.ready=false;this.elapsed=0;this.labels=[];this.targets=[];this.retiring=[];
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.setClearColor(0x080c11);this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.xr.enabled=true;
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(44,1,.008,1500);this.camera.position.set(0,27,41);
    this.controls=new OrbitControls(this.camera,canvas);this.controls.enableDamping=true;this.controls.dampingFactor=.055;
    this.controls.minDistance=4;this.controls.maxDistance=250;this.controls.autoRotate=this.autoRotate;this.controls.autoRotateSpeed=.15;
    this.controls.maxPolarAngle=Math.PI*.92;this.controls.enablePan=true;
    this.controls.addEventListener('start',()=>{this.cameraFlight=null;});
    this.mapRoot=new THREE.Group();this.scene.add(this.mapRoot);
    this.glowTexture=this.makeGlow();
    this.sky=this.makeSky();this.scene.add(this.sky);
    this.ambient=new THREE.AmbientLight(0xffffff,.07);this.scene.add(this.ambient);
    this.sunLight=new THREE.PointLight(0xffffff,3.2,0,0);this.mapRoot.add(this.sunLight);
    this.effects=createImmersiveEffects({parent:this.mapRoot});this.spatialRevealAge=null;
    this.environment=createImmersiveEnvironment({parent:this.scene,progressive:true});this.mrDimming=.56;this.spatialViewer=new THREE.Vector3();this.spatialScale=new THREE.Vector3();this.spatialCenter=new THREE.Vector3();
    this.xr=createXR({renderer:this.renderer,scene:this.scene,camera:this.camera,controls:this.controls,mapRoot:this.mapRoot,getReducedMotion:()=>this.reducedMotion,
      getObjectLayers:()=>this.index===9?this.objectLayers:null,onObjectLayerChange:(name,value)=>this.setObjectLayer(name,value),onMapAction:event=>this.spatialMapAction(event),getBoundsRadius:()=>this.boundsRadius,getEnvironment:()=>[this.sky],getPresentationMode:()=>this.isSkyNavigation()?'planetarium':'atlas',getSkyFrame:()=>this.index===6&&this.earthPerspective?this.earthSkyFrame:null,onSessionEnd:({viewChanged})=>{this.environment.configure({active:false});this.effects.setActive(false);this.spatialRevealAge=null;this.resize();this.setLayer('particles',this.layers.particles);if(viewChanged)this.resetView(true);},getTargets:()=>this.spatialTargets(),onTravel:object=>this.travelToObject(object),onNavigateBack:()=>this.navigateSpatialOut(),onSelect:(o)=>this.activateObject(o),onFocus:(o)=>this.focusFromXR(o),onScale:(delta)=>this.navigateFromXR(delta),getScale:()=>this.index,onMessage,onImmersiveChange:(value)=>this.setImmersive(value)});
    this.preview=createDesktopImmersive({canvas,camera:this.camera,controls:this.controls,mapRoot:this.mapRoot,
      getBoundsRadius:()=>this.boundsRadius,getPresentationMode:()=>this.isSkyNavigation()?'planetarium':'atlas',getSkyFrame:()=>this.index===6&&this.earthPerspective?this.earthSkyFrame:null,getTargets:()=>this.spatialTargets(),onTravel:object=>this.travelToObject(object),onNavigateBack:()=>this.navigateSpatialOut(),
      onMapAction:event=>this.spatialMapAction(event),onSelect:(object)=>this.activateObject(object),onMessage,onChange:(active,details)=>{
        if(!active){this.environment.configure({active:false});this.setLayer('particles',this.layers.particles);this.effects.setActive(false);this.spatialRevealAge=null;this.resize();if(details.viewChanged||this.previewEntryIndex!==this.index){this.controls.enabled=!this.isSkyNavigation();this.controls.autoRotate=!this.isSkyNavigation()&&this.autoRotate;this.resetView(true);}}
        onPreviewChange(active,details);
      }});
    this.hud=createSpatialHud({scene:this.scene,canvas,getCamera:()=>this.renderer.xr.isPresenting?this.renderer.xr.getCamera():this.camera,
      getTargets:()=>this.spatialTargets(),getMode:()=>({xr:this.renderer.xr.isPresenting,spatial:this.renderer.xr.isPresenting||this.preview.isActive,immersive:this.immersive}),
      getHover:()=>this.xr.hoverHit,isBlocked:()=>Boolean(this.cameraFlight||this.skyFlight||this.preview.isTransitioning||this.xr.isTransitioning||this.renderer.xr.isPresenting&&this.xr.hoverBlocked),
      resolveObject:object=>object.gaiaStreamed&&this.gaiaSkyView?this.gaiaSkyView.resolve(object):object.environmentReference?this.catalogueData?.byId?.get(object.id)||object:object});
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas.parentElement);this.resize();
    this.pointerStart=null;this.skyPointers=new Map();this.viewRequest=0;
    canvas.addEventListener('pointerdown',this.onPointerDown=(e)=>{if(this.preview?.isActive)return;this.pointerStart={x:e.clientX,y:e.clientY,time:performance.now()};if(this.isSkyNavigation()){this.skyFlight=null;this.skyEntry=null;this.skyPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);}});
    canvas.addEventListener('pointerup',this.onPointerUp=(e)=>{if(this.preview?.isActive)return;this.skyPointers.delete(e.pointerId);const start=this.pointerStart;this.pointerStart=null;if(e.button!==0||!start||Math.hypot(e.clientX-start.x,e.clientY-start.y)>6||performance.now()-start.time>450)return;this.pick(e,true);});
    canvas.addEventListener('pointermove',this.onSkyMove=(event)=>{
      if(!this.isSkyNavigation()||!this.skyPointers.has(event.pointerId)||this.preview?.isActive||this.renderer.xr.isPresenting)return;
      const old=this.skyPointers.get(event.pointerId),other=[...this.skyPointers.entries()].find(([id])=>id!==event.pointerId)?.[1];
      if(other){const before=Math.hypot(old.x-other.x,old.y-other.y),after=Math.hypot(event.clientX-other.x,event.clientY-other.y);if(after>2)this.zoom(before/after);}
      else {this.skyYaw-=(event.clientX-old.x)*.003;this.skyPitch=THREE.MathUtils.clamp(this.skyPitch+(event.clientY-old.y)*.003,this.index===7?-.07:-Math.PI/2+.01,Math.PI/2-.01);this.applySkyLook();}
      this.skyPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    });
    canvas.addEventListener('pointercancel',this.onSkyCancel=e=>this.skyPointers.delete(e.pointerId));
    canvas.addEventListener('wheel',this.onSkyWheel=e=>{if(this.preview?.isActive)return;if(this.isSkyNavigation()){e.preventDefault();this.zoom(Math.exp(e.deltaY*.001));}},{passive:false});
    canvas.addEventListener('webglcontextlost',this.onContextLost=(e)=>{e.preventDefault();this.onMessage(t("The graphics context was interrupted. Reload the page to resume.","Il contesto grafico è stato interrotto. Ricarica la pagina per riprendere."));});
    if(initialCombined)this.buildCombinedMap({}, {deferCatalogue:true,initial:true});else this.setScale(0,true);
    this.lastTime=performance.now();this.renderer.setAnimationLoop((time)=>this.animate(time));this.ready=true;
  }
  makeGlow(){const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');const g=ctx.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,251,233,1)');g.addColorStop(.045,'rgba(255,244,216,.95)');g.addColorStop(.13,'rgba(255,231,183,.45)');g.addColorStop(.4,'rgba(242,205,151,.07)');g.addColorStop(1,'rgba(255,220,173,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);}
  particleCloud(positions,colors,sizes,opacity=1){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('aSize',new THREE.Float32BufferAttribute(sizes,1));
    geometry.setAttribute('aPhase',new THREE.Float32BufferAttribute(sizes.map((_,i)=>i*2.399),1));
    const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uTime:{value:0},uPixelRatio:{value:this.renderer.getPixelRatio()},uOpacity:{value:opacity}}});
    material.userData.baseOpacity=opacity;const cloud=new THREE.Points(geometry,material);cloud.userData.particles=true;return cloud;
  }
  makeSky(){const random=seededRandom(7),p=[],c=[],s=[];for(let i=0;i<2200;i++){const a=random()*Math.PI*2,z=random()*2-1,r=150+random()*180,t=Math.sqrt(1-z*z);p.push(r*t*Math.cos(a),r*z,r*t*Math.sin(a));const tint=random();c.push(.35+tint*.28,.43+tint*.22,.51+tint*.2);s.push(1+random()*2.5);}return this.particleCloud(p,c,s,.72);}
  line(points,color=GOLD,opacity=.12,closed=false){const g=new THREE.BufferGeometry().setFromPoints(points);const m=new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false});m.userData.baseOpacity=opacity;return closed?new THREE.LineLoop(g,m):new THREE.Line(g,m);}
  ring(radius,opacity=.15){return this.line(Array.from({length:241},(_,i)=>new THREE.Vector3(Math.cos(i/240*Math.PI*2)*radius,0,Math.sin(i/240*Math.PI*2)*radius)),GOLD,opacity);}
  makeGrid(){const g=new THREE.Group();g.name='grid';for(const r of [5,10,15,20,23])g.add(this.ring(r,r===23?.22:.09));
    for(let i=0;i<72;i++){const a=i/72*Math.PI*2,r=23,len=i%6===0?.6:.22;g.add(this.line([new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r),new THREE.Vector3(Math.cos(a)*(r+len),0,Math.sin(a)*(r+len))],GOLD,i%6===0?.38:.17));}
    for(let i=0;i<8;i++){const a=i*Math.PI/4;g.add(this.line([new THREE.Vector3(Math.cos(a)*2,0,Math.sin(a)*2),new THREE.Vector3(Math.cos(a)*23,0,Math.sin(a)*23)],GOLD,.07));}
    const meridian=this.ring(23,.065);meridian.rotation.x=Math.PI/2;g.add(meridian);const second=this.ring(23,.065);second.rotation.z=Math.PI/2;g.add(second);g.position.y=-.4;return g;
  }
  makeGalaxy(seed=81,count=38000,radius=18){
    const random=seededRandom(seed),p=[],c=[],s=[];const warm=new THREE.Color('#dbb87e'),blue=new THREE.Color('#86a7b7'),white=new THREE.Color('#f6e4b6');
    for(let i=0;i<count;i++){
      const bulge=i<count*.19;const r=bulge?Math.pow(random(),1.7)*radius*.27:Math.pow(random(),.65)*radius;
      const arm=i%4;const spread=(random()+random()+random()-1.5)*(bulge?2.2:.48);
      const a=arm*Math.PI*.5+r*.30+spread;let x=Math.cos(a)*r,z=Math.sin(a)*r;
      const y=(random()+random()+random()-1.5)*(bulge?1.6:Math.max(.15,.9-r*.038));
      if(bulge){x*=1.45;z*=.65;}
      p.push(x,y,z);const color=white.clone().lerp(r/radius>.4&&random()>.6?blue:warm,Math.min(1,r/radius+.1));color.multiplyScalar(.55+random()*.8);c.push(color.r,color.g,color.b);s.push((.32+Math.pow(random(),5)*2.2)*(bulge?1.2:1));
    }
    const g=new THREE.Group();g.add(this.particleCloud(p,c,s,.93));
    const hazeP=[],hazeC=[],hazeS=[];
    for(let i=0;i<1800;i++){const r=Math.pow(random(),.7)*radius,a=i%4*Math.PI*.5+r*.30+(random()-.5)*.36;hazeP.push(Math.cos(a)*r,(random()-.5)*.7,Math.sin(a)*r);hazeC.push(.27,.23,.15);hazeS.push(3+random()*6);}
    g.add(this.particleCloud(hazeP,hazeC,hazeS,.22));
    const core=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowTexture,color:0xffdda3,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.82}));core.material.userData.baseOpacity=.82;core.userData.overviewOnly=true;core.scale.set(13,13,1);g.add(core);
    for(let arm=0;arm<4;arm++){const points=[];for(let i=0;i<170;i++){const r=2+i/170*(radius-2),a=arm*Math.PI*.5+r*.30;points.push(new THREE.Vector3(Math.cos(a)*r,.02,Math.sin(a)*r));}g.add(this.line(points,0xcfaf77,.10));}
    return g;
  }
  makeSolar(){
    const g=new THREE.Group(),random=seededRandom(5),p=[],c=[],sizes=[];
    if(this.index===0){for(let i=0;i<2600;i++){const r=11.1+(random()-.5)*1.3,a=random()*Math.PI*2;p.push(Math.cos(a)*r,(random()-.5)*.2,Math.sin(a)*r);c.push(.38,.56,.43);sizes.push(.25+random()*.4);}const belt=this.particleCloud(p,c,sizes,.65);belt.rotation.x=THREE.MathUtils.degToRad(23.43928);g.add(belt);}
    const orbits=new THREE.Group();orbits.name='orbits';
    for(const o of this.objects){if(o.orbit&&o.bodyKind!=='moon'){const path=this.line(orbitPath(o).map(vec),GOLD,.25);path.userData.orbitBodyId=o.id;orbits.add(path);}}
    orbits.visible=this.layers.grid&&!this.immersive;g.add(orbits);
    if(this.index===0){
      for(const parent of catalog.solar){
        const moons=moonsForPlanet(parent.id);if(!moons.length)continue;
        const paths=new THREE.Group();paths.name='moon-orbits-'+parent.id;paths.userData.moonParentId=parent.id;
        paths.position.copy(vec(parent.position));paths.visible=false;
        for(const moon of moons){const points=orbitPath(moon,parent.position).map(point=>vec(point).sub(vec(parent.position)));const path=this.line(points,GOLD,.32);path.userData.orbitBodyId=moon.id;paths.add(path);}
        g.add(paths);
      }
    }
    return g;
  }
  makeLocal(){const g=new THREE.Group();for(const [i,o] of catalog.local.entries()){const galaxy=this.makeGalaxy(30+i,i<3?6500:600,i<3?1.5:.27);galaxy.position.copy(vec(o.position));galaxy.rotation.set(.2*i,.8*i,.4*i);g.add(galaxy);}return g;}
  makeStars(){const g=new THREE.Group(),p=[],c=[],s=[];for(const o of catalog.stars.slice(1)){if(o.measured){p.push(...o.position);const color=new THREE.Color(o.color);c.push(color.r,color.g,color.b);s.push(1.5+Math.max(0,8-(o.mag??8))*.18);}else{g.add(this.line([new THREE.Vector3(),vec(o.position)],0x839ba8,.11));const flat=vec(o.position);flat.y=0;g.add(this.line([flat,vec(o.position)],GOLD,.09));}}const measuredCloud=this.particleCloud(p,c,s,.95);measuredCloud.userData.particles=false;g.add(measuredCloud);return g;}
  makeCosmic(){const g=new THREE.Group(),random=seededRandom(103),p=[],c=[],s=[],nodes=[];
    for(let i=0;i<68;i++)nodes.push(new THREE.Vector3((random()-.5)*39,(random()-.5)*24,(random()-.5)*35));
    for(let i=0;i<nodes.length;i++){const neighbors=nodes.map((n,j)=>({n,j,d:n.distanceTo(nodes[i])})).filter(n=>n.j>i&&n.d<13).sort((a,b)=>a.d-b.d).slice(0,3);
      for(const {n} of neighbors){const start=nodes[i],mid=start.clone().lerp(n,.5).add(new THREE.Vector3((random()-.5)*3,(random()-.5)*3,(random()-.5)*3));const curve=new THREE.QuadraticBezierCurve3(start,mid,n);g.add(this.line(curve.getPoints(25),0xa78d69,.065));for(let k=0;k<260;k++){const t=random(),v=curve.getPoint(t),spread=.1+Math.sin(t*Math.PI)*.42;v.add(new THREE.Vector3((random()+random()-1)*spread,(random()+random()-1)*spread,(random()+random()-1)*spread));p.push(v.x,v.y,v.z);const warm=random()>.3;c.push(warm?.68:.38,warm?.51:.52,warm?.3:.66);s.push(.25+random()*1.15);}}
      for(let k=0;k<100;k++){const v=nodes[i].clone().add(new THREE.Vector3((random()+random()-1)*.8,(random()+random()-1)*.8,(random()+random()-1)*.8));p.push(v.x,v.y,v.z);c.push(.85,.72,.51);s.push(.4+random()*1.2);}
    }g.add(this.particleCloud(p,c,s,.85));return g;
  }
  isPlanet(object){return object?.bodyKind==='exoplanet'||object?.bodyKind==='planet';}
  isInspectableBody(object){return this.isPlanet(object)||object?.bodyKind==='moon'||object?.id==='sun';}
  isPlanetaryView(){return this.index===0||this.index===5;}
  makeMarker(o){
    const g=new THREE.Group();g.position.copy(vec(o.position));g.userData.object=o;
    const planetary=this.isPlanetaryView(),size=planetary?(o.size||.5):.10;
    if(planetary){const visual=createPlanetVisual(o);g.add(visual);this.registerBodyVisual(visual);}
    else if(!o.measured){
      g.add(new THREE.Mesh(new THREE.SphereGeometry(size,20,14),new THREE.MeshBasicMaterial({color:o.color})));
      const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowTexture,color:o.color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.85}));glow.scale.setScalar(2.3);glow.material.userData.baseOpacity=.85;g.add(glow);
    }
    const catalogueHit=this.index===8?Math.max(.0005,60*Math.tan(THREE.MathUtils.degToRad(this.camera.fov))*8/Math.max(1,this.canvas.clientHeight),o.bodyKind==='nebula'&&o.angularSizeArcmin>0?60*Math.tan(THREE.MathUtils.degToRad(Math.min(o.angularSizeArcmin/60,120)/2)):0):.5;
    const hit=new THREE.Mesh(new THREE.SphereGeometry(planetary?(o.bodyKind==='moon'?Math.max((this.bodyVisuals.get(o.id)?.userData.bodyRadius||size)*1.15,.08):Math.max(this.bodyVisuals.get(o.id)?.userData.visualRadius||size,.52)):catalogueHit,12,8),new THREE.MeshBasicMaterial({visible:false}));hit.userData.object=o;g.add(hit);if(this.index!==7||o.altitudeDeg>=0)this.targets.push(hit);this.content.add(g);
    const label=document.createElement('button');label.className='map-label'+(o.id==='solar-system'||o.id==='earth'?' home':'');label.textContent=o.name;const action=Number.isInteger(o.targetScale)&&scales[o.targetScale]?t(`Enter ${scales[o.targetScale].name}`,`Entra in ${scales[o.targetScale].name}`):t(`Select ${o.name}`,`Seleziona ${o.name}`);label.setAttribute('aria-label',action);label.title=action;label.addEventListener('click',()=>this.activateObject(o,{focus:true}));this.labelContainer.append(label);this.labels.push({element:label,object:g,data:o});return g;
  }
  setScale(index,initial=false){
    index=Math.round(THREE.MathUtils.clamp(index,0,4));if(!initial&&index===this.index){this.viewRequest++;return;}
    this.viewRequest++;this.systemHost=null;this.buildView(index,index===0?SOLAR_OBJECTS:catalog[scales[index].id],scales[index],initial);
  }
  openObject(object){
    const destination=object?.targetScale;
    if(!Number.isInteger(destination)||!scales[destination]||destination===this.index)return false;
    this.onNavigate?.(object,destination);this.setScale(destination);return true;
  }
  // Only deliberate activation follows map links. Initial selection and info
  // updates must not immediately leave a newly opened scale.
  activateObject(object,{focus=false}={}){
    if(!object)return false;
    if(this.openObject(object))return true;
    if(focus&&this.isInspectableBody(object))this.focusObject(object);else this.selectObject(object);
    return true;
  }
  showSystem(planet){
    if(this.index===5&&this.systemHost===planet.host)return;
    this.viewRequest++;const {objects,context}=hostView(planet);this.systemHost=planet.host;this.buildView(5,objects,context);
  }
  navigateFromXR(delta){
    if(this.index<6||this.index===8||this.index===9){this.setScale(THREE.MathUtils.clamp((this.index===5||this.index===8||this.index===9?0:this.index)+delta,0,4));return;}
    const current=this.constellationData,request=this.viewRequest;
    return loadConstellations().then(({constellations})=>{
      if(this.constellationData!==current||this.viewRequest!==request||(this.index!==6&&this.index!==7))return;
      const ordered=[...constellations].sort((a,b)=>a.name.localeCompare(b.name,locale()));
      const ids=current.ids||(current.figure?[current.figure.id]:[]),selected=new Set(ids);
      const step=delta<0?-1:1;
      let cursor=ordered.findIndex(item=>item.id===ids.at(-1));
      if(cursor<0)cursor=step>0?-1:0;
      for(let offset=1;offset<=ordered.length;offset++){
        const figure=ordered[(cursor+step*offset+ordered.length*2)%ordered.length];
        if(!selected.has(figure.id))return this.showConstellations([...ids,figure.id],{mode:'space',observer:current.observer});
      }
    }).catch(error=>this.onMessage(error.message));
  }
  focusFromXR(object){
    if(this.index<6||this.index===8||this.index===9){this.focusObject(object);return;}
    if(this.earthPerspective)this.returnToSpaceOrbit();else this.viewFromEarth();
  }
  showConstellation(id,options={}){return this.showConstellations([id],options);}
  async showConstellations(ids,options={}){
    const request=++this.viewRequest;
    const observer=options.observer||this.constellationData?.observer;
    const data=await loadConstellationSelection(ids,{...options,mode:'space',observer});
    if(request!==this.viewRequest||this.disposed)return false;
    const earthPerspective=options.earthPerspective??(options.mode==='earth'||this.index===6&&this.earthPerspective);
    const preserveNavigation=this.index===6&&this.earthPerspective===earthPerspective&&options.reframe!==true;
    const previousFrame=this.earthSkyFrame?.clone(),previousObserver=this.constellationData?.observer;
    const observerChanged=previousObserver?.latitude!==data.observer.latitude||previousObserver?.longitude!==data.observer.longitude||previousObserver?.dateIso!==data.observer.dateIso;
    const distanceFactor=options.distanceFactor??(this.index===6?this.constellationView?.distanceFactor:undefined);
    const view=createConstellationView({...data,renderer:this.renderer,distanceFactor});
    const m=view.skyTransform.equatorialToLocal;
    this.earthSkyFrame=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(m[0],m[1],m[2],0,m[3],m[4],m[5],0,m[6],m[7],m[8],0,0,0,0,1));
    this.earthSkyInverse=this.earthSkyFrame.clone().invert();
    this.constellationData={...data,distanceFactor:view.distanceFactor};this.constellationView=view;this.systemHost=null;
    view.context.earthVisible=this.earthVisible;view.context.earthPerspective=preserveNavigation&&earthPerspective;
    this.buildView(6,view.objects,view.context,false,view.group,{preserveNavigation});
    if(preserveNavigation&&earthPerspective&&observerChanged){
      if(this.preview?.isActive||this.renderer.xr.isPresenting){
        if(previousFrame)this.mapRoot.quaternion.multiply(previousFrame.invert()).multiply(this.earthSkyFrame).normalize();
        this.mapRoot.updateMatrixWorld(true);
      }else this.applySkyLook();
    }else if(!preserveNavigation&&earthPerspective)this.viewFromEarth({immediate:true});
    return true;
  }
  async showCatalogueObject(object,data=this.catalogueData){
    if(this.disposed)return false;
    if(object?.gaiaStreamed)return this.showGaiaSky({object});
    const view=createCatalogueSkyView(data,object,{pixelRatio:this.renderer.getPixelRatio()});
    this.viewRequest++;this.catalogueData=data;this.catalogueSkyView=view;this.systemHost=null;
    this.buildView(8,view.objects,view.context,false,view.group);
    return true;
  }
  captureAtlasView(){return captureAtlasView(this);}
  directionToGaia(){return directionToGaia(this);}
  async prepareGaiaSky({direction,fov=this.camera.fov}={}){
    const {createGaiaStreamedSky}=await import('./gaia-streamed-sky.js');
    if(this.disposed)return null;
    const view=createGaiaStreamedSky({pixelRatio:this.renderer.getPixelRatio(),quality:this.quality,onStatus:status=>{if(this.gaiaSkyView===view)this.onGaiaStreamStatus(status);}});
    await view.prepare(vec(direction),THREE.MathUtils.clamp(fov,.05,100),this.camera.aspect);
    if(this.disposed){view.dispose();return null;}return view;
  }
  async restoreAtlasView(saved){
    if(!saved)return this.showCombinedMap();
    const previewActive=Boolean(this.preview.isActive),xrActive=Boolean(this.renderer.xr.isPresenting);
    if(typeof saved.earthVisible==='boolean')this.earthVisible=saved.earthVisible;
    let result;
    if(saved.index===9){result=this.buildCombinedMap(this.catalogueData);}
    else if(saved.index===6||saved.index===7){result=this.showConstellations(saved.constellation?.ids??(saved.constellation?.id?[saved.constellation.id]:[]),{mode:'space',observer:saved.constellation?.observer,distanceFactor:saved.constellation?.distanceFactor,earthPerspective:saved.earthPerspective||saved.index===7});}
    else if(saved.index===8){result=this.showCatalogueObject(saved.selected,this.catalogueData);}
    else if(saved.index===5){result=this.showSystem(saved.objects.find(object=>object.bodyKind==='exoplanet'));}
    else result=this.setScale(saved.index);
    const request=this.viewRequest;
    if(await result===false||this.disposed||this.viewRequest!==request)return false;
    if(Boolean(this.preview.isActive)!==previewActive||Boolean(this.renderer.xr.isPresenting)!==xrActive)return false;
    const constellationRestore=saved.index===6||saved.index===7;
    const selected=this.objects.find(object=>object.id===saved.selected?.id)||(constellationRestore?null:saved.selected);
    if(selected||constellationRestore)this.selectObject(selected);
    if(saved.previewActive&&!previewActive){this.focusedPlanet=null;this.focusedMoonSystem=null;this.resetView(true);return true;}
    this.focusedPlanet=saved.focusedPlanet;this.focusedMoonSystem=saved.focusedMoonSystem;this.updateMoonOrbits();
    this.cameraFlight=null;this.skyFlight=null;this.skyEntry=null;
    if(saved.previewActive&&this.preview.isActive&&saved.preview)return this.preview.restoreNavigationState(saved.preview);
    if(this.preview.isActive||this.renderer.xr.isPresenting)return true;
    const {camera,controls,mapTransform,sky}=saved;
    this.mapRoot.position.copy(mapTransform.position);this.mapRoot.quaternion.copy(mapTransform.quaternion);this.mapRoot.scale.copy(mapTransform.scale);
    this.controls.target.copy(camera.target);Object.assign(this.controls,controls);
    Object.assign(this.camera,{fov:camera.fov,near:camera.near,far:camera.far,zoom:camera.zoom});
    this.camera.up.copy(camera.up);this.camera.position.copy(camera.position);this.camera.quaternion.copy(camera.quaternion);
    this.skyYaw=sky.yaw;this.skyPitch=sky.pitch;this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld(true);
    this.content.userData.born=this.elapsed-2;return true;
  }
  async showGaiaSky({object,direction,fov,preparedView}={}){
    if(this.disposed)return false;
    if(this.gaiaSkyView){if(preparedView&&preparedView!==this.gaiaSkyView)preparedView.dispose();if(object){this.selectObject(object);if(!this.xr.isPresenting)this.lookAtSky(vec(object.position));}return true;}
    const request=++this.viewRequest;
    const {createGaiaStreamedSky}=preparedView?{}:await import('./gaia-streamed-sky.js');
    if(this.disposed||request!==this.viewRequest){preparedView?.dispose();return false;}
    const view=preparedView||createGaiaStreamedSky({pixelRatio:this.renderer.getPixelRatio(),quality:this.quality,onStatus:status=>this.onGaiaStreamStatus(status)});
    this.gaiaSkyView=view;this.catalogueSkyView=view;this.systemHost=null;
    if(object)view.objects=[object];
    else if(Array.isArray(direction)&&direction.length===3&&direction.every(Number.isFinite)&&Math.hypot(...direction)>0){
      const look=vec(direction).normalize();view.lookDirection.copy(look);view.objects[0].position=look.clone().multiplyScalar(60).toArray();
      view.objects[0].raDeg=(Math.atan2(-look.z,look.x)*180/Math.PI+360)%360;view.objects[0].decDeg=Math.asin(look.y)*180/Math.PI;
    }
    if(Number.isFinite(fov))view.fov=THREE.MathUtils.clamp(fov,.05,100);
    this.buildView(8,view.objects,view.context,false,view.group);
    if(preparedView){this.content.userData.born=this.elapsed-2;this.onGaiaStreamStatus(preparedView.diagnostics);}
    this.camera.fov=view.fov;this.camera.updateProjectionMatrix();
    if(!this.xr.isPresenting&&!this.preview?.isActive)this.lookAtSky(object?vec(object.position):view.lookDirection,true);
    return true;
  }
  retryGaiaStream(){this.gaiaSkyView?.retry();}
  cancelPendingView(){this.viewRequest++;}
  async showCombinedMap(data=null){
    const request=++this.viewRequest;
    const catalogue=data||await loadCelestialCatalog();
    if(this.disposed||request!==this.viewRequest)return false;
    this.buildCombinedMap(catalogue);
    return this.combinedView.ready;
  }
  buildCombinedMap(data,{preserveNavigation=false,deferCatalogue=false,initial=false}={}){
    if(this.disposed)return false;
    this.viewRequest++;this.catalogueData=deferCatalogue?null:data;this.systemHost=null;if(!deferCatalogue)this.environment?.setCatalogue(data);
    updateSolarPositions(Date.now(),this.moonEphemeris?.at(Date.now()));
    const view=createCombinedMap({catalogue:data,planets:SOLAR_OBJECTS,exoplanets,pixelRatio:this.renderer.getPixelRatio(),quality:this.quality,progressive:true,deferCatalogue,reducedMotion:this.reducedMotion,onProgress:progress=>{
      if(this.index===9&&this.combinedView===view&&!this.disposed){
        if(!progress.loading&&view.group.userData.opening)this.desktopOpeningAge=0;
        this.onCatalogueProgress(progress);
      }
    }});
    this.combinedView=view;
    view.ready.catch(error=>{if(this.combinedView===view&&!this.disposed)this.onMessage(error.message);});
    for(const [name,visible] of Object.entries(this.objectLayers))this.combinedView.setLayer(name,visible);
    this.buildView(9,this.combinedView.objects,this.combinedView.context,initial,this.combinedView.group,{preserveNavigation});
    if(deferCatalogue){view.group.userData.opening=true;this.desktopOpeningAge=0;this.effects.setActive(true);this.effects.reveal();}
    this.onCatalogueProgress({loading:true,waiting:deferCatalogue,stars:0,nebulae:0,totalStars:data.stars?.length||0,totalNebulae:data.nebulae?.length||0});
    this.onObjectLayersChange({...this.objectLayers});return true;
  }
  attachCombinedCatalogue(data,view=this.combinedView){
    if(this.disposed||this.index!==9||this.combinedView!==view||!view.setCatalogue(data))return false;
    this.catalogueData=data;this.environment?.setCatalogue(data);
    this.desktopOpeningAge=0;this.effects.setActive(true);this.effects.reveal();
    view.ready.catch(error=>{if(this.combinedView===view&&!this.disposed)this.onMessage(error.message);});
    return true;
  }
  setObjectLayer(name,value){
    if(!Object.hasOwn(this.objectLayers,name))return false;
    this.hud?.reset();this.objectLayers[name]=Boolean(value);
    if(this.index===9){this.combinedView.setLayer(name,Boolean(value));this.updateMoonOrbits();this.configureImmersiveEffects();}
    this.onObjectLayersChange({...this.objectLayers});return true;
  }
  spatialTargets(){return this.environment?.group.visible?[...this.targets,...(this.environment.targets||[])]:this.targets;}
  ensureSurroundingCatalogue(){
    if(this.catalogueData){this.environment.setCatalogue(this.catalogueData);return Promise.resolve(this.catalogueData);}
    if(this.surroundingRequest)return this.surroundingRequest;
    this.surroundingRequest=loadCelestialCatalog().then(data=>{if(!this.disposed){this.catalogueData=data;this.environment.setCatalogue(data);}return data;}).catch(error=>{if(!this.disposed)this.onMessage(error.message);return null;}).finally(()=>{this.surroundingRequest=null;});
    return this.surroundingRequest;
  }
  setMRDimming(value){this.mrDimming=THREE.MathUtils.clamp(Number(value)||0,0,.8);return this.mrDimming;}
  spatialExtent(object){
    const visual=this.bodyVisuals.get(object.id);
    if(visual)return visual.userData.visualRadius||visual.userData.bodyRadius||object.size||.5;
    if(object.bodyKind==='nebula'&&object.angularSizeArcmin>0)return Math.max(.15,60*Math.tan(THREE.MathUtils.degToRad(Math.min(object.angularSizeArcmin/60,120)/2)));
    return object.size||.3;
  }
  travelToObject(object){
    if(!object)return false;
    if(object.environmentReference){const source=this.catalogueData?.byId?.get(object.id);if(source)object={...source,position:object.position};}
    const driver=this.preview?.isActive?this.preview:this.xr;
    if(!this.preview?.isActive&&!this.xr?.isPresenting)return this.activateObject(object,{focus:true});
    if(this.openObject(object))return true;
    if(object.bodyKind==='exoplanet'&&object.host){
      this.showSystem(object);object=this.objects.find(item=>item.id===object.id)||object;
    }else if((object.nasaCatalogue||object.gaiaCatalogue)&&this.index!==9&&this.catalogueData&&!this.isSkyNavigation()){
      this.buildCombinedMap(this.catalogueData);object=this.combinedView.getObject(object.id)||object;
    }else if(this.index===9)object=this.combinedView.getObject(object.id)||object;
    if(!Array.isArray(object.position))return false;
    this.selectObject(object);
    if(this.isSkyNavigation()){if(driver===this.preview)driver.lookAtObject(object);return true;}
    this.focusedPlanet=this.isInspectableBody(object)?object:null;this.updateMoonOrbits();
    return driver.focusObject(object,this.spatialExtent(object));
  }
  navigateSpatialOut(){
    if(this.index===6&&this.earthPerspective){this.returnToSpaceOrbit();return;}
    this.focusedPlanet=null;this.focusedMoonSystem=null;
    const localView=this.index===0||this.index===5||this.index>=6&&this.index!==9;
    if(localView&&this.catalogueData){this.buildCombinedMap(this.catalogueData);return;}
    this.setScale(localView||this.index===9?1:Math.min(4,this.index+1));
  }
  updateImmersiveEnvironment(dt){
    if(!this.environment)return;
    const active=Boolean(this.preview?.isActive||this.xr?.isPresenting),driver=this.preview?.isActive?this.preview:this.xr;
    const viewer=this.xr?.isPresenting?this.renderer.xr.getCamera():this.camera;
    viewer.getWorldPosition(this.spatialViewer);this.mapRoot.getWorldPosition(this.spatialCenter);this.mapRoot.getWorldScale(this.spatialScale);
    const radius=Math.abs(this.spatialScale.x)*(this.boundsRadius||23);
    const displaced=this.spatialViewer.distanceTo(this.spatialCenter)>radius*.6;
    const skyVisible=!this.isSkyNavigation()&&this.index!==6&&(this.index!==9||driver?.isInspecting||radius>40||displaced);
    this.environment.configure({active,mode:this.xr?.isPresenting?(this.xr.mode==='immersive-ar'?'mr':'vr'):'desktop',blendMode:this.xr.environmentBlendMode||'opaque',dim:this.mrDimming,nearField:Boolean(driver?.isInspecting)&&!this.isSkyNavigation()&&this.layers.particles&&(this.index!==9||Object.values(this.objectLayers).some(Boolean)),skyVisible,stars:this.objectLayers.stars,nebulae:this.objectLayers.nebulae,quality:this.quality,pixelRatio:this.renderer.getPixelRatio(),reducedMotion:this.reducedMotion});
    this.environment.update(dt,this.spatialViewer);
    if(active)this.sky.visible=false;
  }
  isSkyNavigation(){return this.index===7||this.index===8||(this.index===6&&this.earthPerspective);}
  publishEarthState(){
    if(this.index!==6)return;
    this.viewContext={...this.viewContext,...this.constellationView.context,earthVisible:this.earthVisible,earthPerspective:this.earthPerspective};
    this.onScale(this.index,this.viewContext);
  }
  updateEarthVisibility(){
    const visible=this.index===6&&this.earthVisible&&!this.earthPerspective;
    if(this.earthReference)this.earthReference.visible=visible;
    if(this.earthMarker)this.earthMarker.visible=visible;
    if(this.earthLabel)this.earthLabel.element.hidden=!visible;
    if(this.index!==6)return;
    const view=this.constellationView,angularActive=this.earthPerspective&&!this.skyEntry;
    view.setEarthPerspective(angularActive);
    if(angularActive&&!view.angularMarkers){
      view.angularMarkers=new THREE.Group();view.angularMarkers.name='earth-angular-markers';this.content.add(view.angularMarkers);
      for(const object of view.angularObjects)view.angularMarkers.add(this.makeMarker(object));
    }
    if(view.angularMarkers)view.angularMarkers.visible=angularActive;
    for(const label of this.labels)if(label.data.earthAngularReference)label.element.hidden=!angularActive;
    this.objects=angularActive?[...view.objects,...view.angularObjects]:view.objects;
    if(!angularActive&&this.selected?.earthAngularReference){this.selectObject(view.objects[0]);}
  }
  setEarthVisible(value){this.earthVisible=Boolean(value);this.updateEarthVisibility();this.publishEarthState();}
  viewFromEarth({immediate=false}={}){
    if(this.index!==6)return false;
    const from=this.camera.position.clone(),fromQuaternion=this.camera.quaternion.clone();
    this.earthPerspective=true;this.cameraFlight=null;this.skyFlight=null;this.skyEntry=null;
    this.controls.enabled=false;this.controls.autoRotate=false;
    this.camera.fov=70;this.camera.updateProjectionMatrix();
    const direction=this.constellationView.earthLookDirection.clone();
    this.lookAtSky(direction,true);
    if(!immediate&&!this.reducedMotion&&!this.renderer.xr.isPresenting&&!this.preview?.isActive)this.skyEntry={start:this.elapsed,from,fromQuaternion,toQuaternion:this.camera.quaternion.clone()};
    this.updateEarthVisibility();this.publishEarthState();
    if(this.preview?.isActive){this.preview.onViewChanged();this.preview.lookAtObject({position:direction.multiplyScalar(60).toArray()});}
    else if(this.renderer.xr.isPresenting)this.xr.recenter();
    return true;
  }
  returnToSpaceOrbit(){if(this.index===6)this.resetView();}
  makeEarthMarker(){
    const marker=new THREE.Group(),object={id:'earth-reference',name:t("Earth","Terra"),position:[0,0,0],bodyKind:'reference-earth'};
    const hit=new THREE.Mesh(new THREE.SphereGeometry(.72,16,12),new THREE.MeshBasicMaterial({visible:false}));
    hit.userData.object=object;marker.add(hit);this.targets.push(hit);this.content.add(marker);this.earthMarker=marker;
    const element=document.createElement('button');element.className='map-label home';element.textContent=t("Earth","Terra");
    element.setAttribute('aria-label',t("View the constellation from Earth’s position in 3D space","Guarda la costellazione dalla posizione della Terra, nello spazio 3D"));
    element.addEventListener('click',()=>this.viewFromEarth());this.labelContainer.append(element);
    this.earthLabel={element,object:marker,data:object};this.labels.push(this.earthLabel);
  }
  applySkyLook(){
    if(this.renderer.xr.isPresenting||this.preview?.isActive)return;
    const direction=new THREE.Vector3(Math.cos(this.skyPitch)*Math.sin(this.skyYaw),Math.sin(this.skyPitch),-Math.cos(this.skyPitch)*Math.cos(this.skyYaw));
    this.camera.up.set(0,1,0);
    if(this.index===6&&this.earthPerspective&&this.earthSkyInverse){direction.applyQuaternion(this.earthSkyInverse);this.camera.up.applyQuaternion(this.earthSkyInverse);}
    if(this.skyEntry){
      const entry=this.skyEntry,t=THREE.MathUtils.clamp((this.elapsed-entry.start)/1.35,0,1);
      this.camera.position.copy(entry.from).multiplyScalar(1-ease(t));
      this.camera.quaternion.slerpQuaternions(entry.fromQuaternion,entry.toQuaternion,ease(t));
      if(t===1){this.skyEntry=null;this.updateEarthVisibility();this.publishEarthState();}
    } else {this.camera.position.set(0,0,0);this.camera.lookAt(direction);}
    this.controls.target.copy(this.camera.position).addScaledVector(direction,60);
  }
  lookAtSky(direction,immediate=false){
    const local=direction.clone().normalize();
    if(this.index===6&&this.earthPerspective&&this.earthSkyFrame)local.applyQuaternion(this.earthSkyFrame);
    const pitch=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(local.y,-1,1)),this.index===7?-.07:-Math.PI/2+.01,Math.PI/2-.01);
    let yaw=Math.atan2(local.x,-local.z);
    if(!Number.isFinite(this.skyYaw)){this.skyYaw=yaw;this.skyPitch=pitch;}
    while(yaw-this.skyYaw>Math.PI)yaw-=Math.PI*2;
    while(yaw-this.skyYaw<-Math.PI)yaw+=Math.PI*2;
    if(immediate||this.reducedMotion){this.skyYaw=yaw;this.skyPitch=pitch;this.skyFlight=null;this.applySkyLook();}
    else this.skyFlight={start:this.elapsed,fromYaw:this.skyYaw,toYaw:yaw,fromPitch:this.skyPitch,toPitch:pitch};
  }
  buildView(index,objects,context,initial=false,customMap=null,{preserveNavigation=false}={}){
    const selectedId=preserveNavigation?this.selected?.id:null;
    if(this.gaiaSkyView&&customMap!==this.gaiaSkyView.group){this.gaiaSkyView.dispose();this.gaiaSkyView=null;this.onGaiaStreamStatus({active:false});}
    this.hud?.reset();this.cameraFlight=null;this.skyFlight=null;this.skyEntry=null;this.skyPointers.clear();
    if(!preserveNavigation)this.earthPerspective=false;this.earthReference=null;this.earthMarker=null;this.earthLabel=null;
    const previousIndex=this.index;
    this.content?.traverse(node=>node.userData.cancelLoading?.());
    if(index!==9)this.onCatalogueProgress(null);
    if(preserveNavigation||previousIndex===7||previousIndex===8||index===7||index===8){for(const retiring of this.retiring)this.disposeGroup(retiring.group);this.retiring=[];if(this.content){this.disposeGroup(this.content);this.content=null;}}
    if(this.content)this.retiring.push({group:this.content,start:this.elapsed});
    if(index===0)updateSolarPositions(Date.now(),this.moonEphemeris?.at(Date.now()));
    this.solarMinute=null;
    this.index=index;this.objects=objects;this.viewContext=context;this.focusedPlanet=null;this.focusedMoonSystem=null;this.bodyVisuals.clear();this.targets=[];this.labels.forEach(l=>l.element.remove());this.labels=[];
    this.controls.enabled=!this.isSkyNavigation()&&!this.renderer.xr.isPresenting&&!this.preview?.isActive;
    this.controls.autoRotate=!this.isSkyNavigation()&&this.autoRotate;
    if(!preserveNavigation){this.camera.fov=index===8?this.catalogueSkyView.fov:index===7?70:(this.canvas.clientWidth<700?59:44);this.camera.updateProjectionMatrix();}
    this.content=new THREE.Group();this.mapRoot.add(this.content);this.content.userData.born=preserveNavigation?this.elapsed-3:this.elapsed;
    this.boundsRadius=this.isPlanetaryView()?Math.max(20,...objects.map(o=>Math.max(o.orbit||0,Math.hypot(...o.position)+(o.size||0))))+2.6:23;
    if(customMap){
      this.boundsRadius=index===9?this.combinedView.radius:index===8?this.catalogueSkyView.radius:this.constellationView.radius;
      const grid=customMap.getObjectByName('grid');if(grid)grid.visible=this.layers.grid&&!this.immersive;
      if(index===6){
        const oldOrigin=customMap.getObjectByName('solar-origin');if(oldOrigin)this.disposeGroup(oldOrigin);
        this.earthReference=makeEarthReference();customMap.add(this.earthReference);
      }
      this.content.add(customMap);
    } else {
      if(!this.isPlanetaryView()){const grid=this.makeGrid();grid.scale.setScalar(this.boundsRadius/23);grid.visible=this.layers.grid&&!this.immersive;this.content.add(grid);}
      const map=this.isPlanetaryView()?this.makeSolar():[null,()=>this.makeStars(),()=>this.makeGalaxy(81,this.quality==='high'?38000:15000),()=>this.makeLocal(),()=>this.makeCosmic()][index]();map.name='map';this.content.add(map);
    }
    if(this.gaiaSkyView)this.targets=this.gaiaSkyView.targets;
    else if(index===9){this.targets=this.combinedView.targets;this.content.traverse(node=>{if(node.userData.bodyId)this.registerBodyVisual(node);});}
    else for(const o of objects)this.makeMarker(o);
    if(index===6){this.makeEarthMarker();this.updateEarthVisibility();this.earthReference?.traverse(node=>{if(node.userData.bodyId)this.registerBodyVisual(node);});}
    const source=objects.find(object=>object.id==='sun'||object.bodyKind==='star');
    this.sunLight.position.fromArray(source?.position||[0,0,0]);
    this.sunLight.visible=this.isPlanetaryView()||index===9;
    this.configureImmersiveEffects();
    this.selected=null;this.onScale(index,context);
    this.selectObject(this.objects.find(object=>object.id===selectedId)||(index===9?objects.find(object=>this.objectLayers[object.combinedLayer]):this.objects[0])||null);this.setLayer('particles',this.layers.particles);
    if(index===6){
      this.controls.maxDistance=Math.max(this.controls.maxDistance,this.boundsRadius*8);
      const extent=this.constellationView.sceneExtentRadius||this.boundsRadius*2;
      const mapScale=Math.max(...this.mapRoot.getWorldScale(new THREE.Vector3()).toArray().map(Math.abs));
      const eyeDistance=this.camera.getWorldPosition(new THREE.Vector3()).distanceTo(this.mapRoot.getWorldPosition(new THREE.Vector3()));
      this.camera.far=Math.max(this.camera.far,1500,eyeDistance+extent*mapScale*2,this.controls.maxDistance+extent*2);this.camera.updateProjectionMatrix();
    }
    if(preserveNavigation)return;
    if(this.preview?.isActive){this.preview.onViewChanged();if(this.isSkyNavigation())this.preview.lookAtObject?.(this.selected);}else if(!this.renderer.xr.isPresenting)this.resetView(initial||previousIndex===7||previousIndex===8||index===7||index===8);else this.xr.recenter();
    if(initial)this.content.userData.born=-3;
  }
  registerBodyVisual(visual){
    this.bodyVisuals.set(visual.userData.bodyId,visual);
  }
  updatePlanetMotion(utcMs) {
    if (this.index !== 0 && this.index !== 9) return;
    const minute = Math.floor(utcMs/60000);
    const second = Math.floor(utcMs/1000);
    if (second === this.spinSecond && minute === this.solarMinute) return;
    this.spinSecond=second;
    const week=this.moonEphemeris?.at(utcMs) || null;
    const refreshGuides=minute!==this.solarMinute || week!==this.loadedMoonWeek;
    this.loadedMoonWeek=week;
    this.solarMinute=minute;
    updateSolarPositions(utcMs,week,refreshGuides);
    const days = moonRotationDays(utcMs);
    const inspecting = this.focusedPlanet || this.focusedMoonSystem;
    for (const record of SOLAR_OBJECTS) {
      const visual = this.bodyVisuals.get(record.id);
      if (!visual) continue;
      const marker = visual.parent, object = marker.userData.object;
      if (!object) continue;
      if (inspecting?.id === record.id && !this.preview?.isActive && !this.xr.isPresenting) {
        const movement = vec(record.position).sub(marker.position);
        if (this.cameraFlight) {
          this.cameraFlight.targetTo.add(movement);
          this.cameraFlight.to.add(movement);
        } else {
          this.controls.target.add(movement);
          this.camera.position.add(movement);
        }
      }
      if (record.bodyKind==='moon') {
        setMoonOrientation(visual.userData.surface.parent.quaternion, record, days);
        object.moonState=record.moonState;
        object.positionKind=record.positionKind;
        object.positionNote=record.positionNote;
        object.localPosition=record.localPosition;
      }
      object.position = record.position;
      marker.position.fromArray(record.position);
      if (this.selected?.id === object.id && this.selectionRing) {
        this.selectionRing.position.copy(marker.position);
        this.selectionRing.position.y += .06;
      }
      if (!record.ephemeris) continue;
      object.ephemeris = record.ephemeris;
      const {ra,dec,angle} = planetOrientation(record.id,utcMs);
      if (!refreshGuides) {
        if (visual.userData.surface) visual.userData.surface.rotation.y=angle;
        continue;
      }
      // IAU equator node, north pole and their cross product in atlas coordinates.
      const node = new THREE.Vector3(-Math.sin(ra),0,-Math.cos(ra));
      const pole = new THREE.Vector3(Math.cos(dec)*Math.cos(ra),Math.sin(dec),-Math.cos(dec)*Math.sin(ra));
      const surface = visual.userData.surface;
      surface.parent.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(node,pole,node.clone().cross(pole)));
      surface.rotation.y = angle;
      if (this.index === 0) {
        const moons = this.content.getObjectByName('moon-orbits-'+record.id);
        if (moons) {
          moons.position.copy(marker.position);
          for (const line of moons.children) {
            const moon=solarMoons.find(body=>body.id===line.userData.orbitBodyId);
            const points=orbitPath(moon,record.position).map(point=>vec(point).sub(marker.position));
            line.geometry.setFromPoints(points);
            line.geometry.computeBoundingSphere();
          }
        }
      }
    }
    if (!refreshGuides) return;
    if (this.selected?.bodyKind==='moon') this.onMotionUpdate?.(this.selected);
    if (this.index === 9) this.combinedView.refreshSolarOrbits();
    else for (const line of this.content.getObjectByName('orbits').children) {
      const body = catalog.solar.find(object=>object.id===line.userData.orbitBodyId);
      line.geometry.setFromPoints(orbitPath(body).map(vec));
      line.geometry.computeBoundingSphere();
    }
  }
  updateBodyLighting(){
    this.sunLight.getWorldPosition(this.lightWorldPosition);
    for(const visual of this.bodyVisuals.values()){
      if(!visual.userData.lightingMaterials?.length)continue;
      visual.getWorldPosition(this.bodyWorldPosition);
      this.bodyLightDirection.copy(this.lightWorldPosition).sub(this.bodyWorldPosition);
      if(this.bodyLightDirection.lengthSq()<1e-12)this.bodyLightDirection.set(.6,.3,1);
      updatePlanetVisualLighting(visual,this.bodyLightDirection.normalize());
    }
  }
  setOpacity(group,opacity){
    if (opacity===1 && group.userData.lastOpacity===1) return;
    group.userData.lastOpacity=opacity;
    group.traverse(o=>{if(!o.material)return;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(m.uniforms?.uOpacity)m.uniforms.uOpacity.value=(m.userData.baseOpacity??1)*opacity;else if(m.visible!==false){if(m.userData.baseOpacity===undefined)m.userData.baseOpacity=m.opacity;m.transparent=true;m.opacity=m.userData.baseOpacity*opacity;}}});}
  disposeGroup(group){group.traverse(o=>{o.userData.cancelLoading?.();if(o.userData.bodyId)o.userData.dispose?.();o.geometry?.dispose();if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});group.removeFromParent();}
  selectObject(object){
    if(!object){
      this.selected=null;this.focusedPlanet=null;this.focusedMoonSystem=null;
      if(this.selectionRing){this.selectionRing.removeFromParent();this.selectionRing.geometry.dispose();this.selectionRing.material.dispose();this.selectionRing=null;}
      for(const label of this.labels)label.element.classList.remove('selected');
      this.onSelect(null);this.xr?.setInfo({name:this.viewContext.name,scaleLabel:this.viewContext.name});this.updateMoonOrbits();return;
    }
    if(object.gaiaStreamed&&this.gaiaSkyView)object=this.gaiaSkyView.resolve(object);
    if(this.index===9){
      const placed=this.combinedView.getObject(object.id);
      if(placed){if(!Array.isArray(placed.position)){this.onSelect(placed);this.onMessage(t('Sky coordinates are unavailable for this catalogue object.','Le coordinate celesti non sono disponibili per questo oggetto di catalogo.'));return;}object=placed;if(!this.objectLayers[object.combinedLayer])this.setObjectLayer(object.combinedLayer,true);}
    }
    if(this.index===8&&!this.gaiaSkyView&&this.catalogueSkyView.objects[0].id!==object.id){this.showCatalogueObject(object).catch(error=>this.onMessage(error.message));return;}
    if(object.id==='earth-reference'){this.viewFromEarth();return;}
    if(object.bodyKind==='exoplanet'&&this.index!==9)this.showSystem(object);
    if(object.bodyKind==='moon'&&this.index!==0&&this.index!==9)this.setScale(0);
    this.focusedMoonSystem=null;
    if(this.focusedPlanet?.id!==object.id)this.focusedPlanet=null;
    this.selected=object;this.updateMoonOrbits();for(const l of this.labels)l.element.classList.toggle('selected',l.data.id===object.id);this.onSelect(object);this.xr?.setInfo({...object,scaleLabel:this.viewContext.name});
    if(this.selectionRing){this.selectionRing.removeFromParent();this.selectionRing.geometry.dispose();this.selectionRing.material.dispose();}
    const skyRadius=this.index===8?(object.bodyKind==='nebula'&&object.angularSizeArcmin>0?60*Math.tan(THREE.MathUtils.degToRad(Math.min(object.angularSizeArcmin/60,120)/2))*1.1:.16):.62;
    this.selectionRing=this.ring(this.isPlanetaryView()?(object.size||.4)*1.8:skyRadius,.75);this.selectionRing.position.copy(vec(object.position));
    if(this.index===8)this.selectionRing.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),vec(object.position).normalize());else this.selectionRing.position.y+=.06;
    this.selectionRing.visible=!this.immersive&&(this.index!==7||object.altitudeDeg>=0);this.content.add(this.selectionRing);this.updateMoonOrbits();
    if(this.preview?.isActive||this.xr?.isPresenting){
      this.mapRoot.updateWorldMatrix(true,true);
      const target=this.targets.find(node=>node.userData.object?.id===object.id);
      const position=target?this.mapRoot.worldToLocal(target.getWorldPosition(new THREE.Vector3())):vec(object.position);
      this.effects.select({position,radius:Math.max(object.size||.15,(this.boundsRadius||23)*.008)});
    }
  }
  updateMoonOrbits(){
    const parentId=this.selected?.parentId||this.selected?.id;
    const inspectingMoon=this.focusedPlanet?.bodyKind==='moon'&&this.focusedPlanet.id===this.selected?.id;
    const inspectingBody=this.isInspectableBody(this.focusedPlanet)&&this.focusedPlanet?.id===this.selected?.id;
    const visible=this.layers.grid&&!this.immersive&&!inspectingMoon;
    if(this.isPlanetaryView())for(const name of ['grid','orbits']){const guide=this.content?.getObjectByName(name);if(guide)guide.visible=visible;}
    if(this.index===9){const guide=this.content?.getObjectByName('combined-solar-orbits');if(guide)guide.visible=visible;}
    this.content?.traverse(node=>{if(node.userData.moonParentId)node.visible=visible&&node.userData.moonParentId===parentId;});
    if(this.selectionRing)this.selectionRing.visible=!this.immersive&&!inspectingBody&&(this.index!==7||this.selected?.altitudeDeg>=0)&&(this.index!==9||this.objectLayers[this.selected?.combinedLayer]);
  }
  focusMoonSystem(parent){
    if(typeof parent==='string')parent=catalog.solar.find(object=>object.id===parent);
    if(!parent||!moonsForPlanet(parent.id).length)return;
    if(this.index===9){this.focusObject(parent);return;}
    if(this.index!==0)this.setScale(0);
    this.selectObject(parent);this.focusedPlanet=null;this.focusedMoonSystem=parent;this.updateMoonOrbits();
    const extent=Math.max(this.bodyVisuals.get(parent.id)?.userData.visualRadius||parent.size*(parent.id==='saturn'?2.4:1.08),...moonsForPlanet(parent.id).map(moon=>moon.orbitRadius+moon.size));
    if(this.preview?.isActive){this.preview.lookAtObject?.(parent);return;}
    const framing=planetCameraFraming(extent,{fov:this.camera.fov,width:this.canvas.clientWidth,height:this.canvas.clientHeight,immersive:this.immersive});
    this.controls.minDistance=parent.size*1.18;
    if(this.renderer.xr.isPresenting){this.xr.focusObject?.(parent,extent);return;}
    const target=vec(parent.position),direction=new THREE.Vector3(.1,.7,1).normalize();
    this.fly(target.clone().addScaledVector(direction,framing.focusDistance),target);
  }
  focusObject(object){
    if(!object||this.openObject(object))return;
    if(object.id==='earth-reference'){this.viewFromEarth();return;}
    if(this.index===9)object=this.combinedView.getObject(object.id)||object;
    if(!Array.isArray(object.position)){this.onSelect(object);return;}
    this.selectObject(object);if(this.preview?.isActive){this.preview.lookAtObject?.(object);return;}const target=vec(object.position);
    if(this.isSkyNavigation()){if(this.index===7&&object.altitudeDeg<0){this.onMessage(t("This star is below the horizon at the selected time.","Questa stella è sotto l’orizzonte all’ora scelta."));return;}if(this.index===8&&!this.gaiaSkyView&&!this.renderer.xr.isPresenting){this.camera.fov=catalogueObjectFov(object);this.camera.updateProjectionMatrix();}this.lookAtSky(target);return;}

    if(this.isInspectableBody(object)){
      this.focusedPlanet=object;this.updateMoonOrbits();
      const visual=this.bodyVisuals.get(object.id);
      const framing=planetCameraFraming(visual?.userData.bodyRadius||object.size||.5,{fov:this.camera.fov,width:this.canvas.clientWidth,height:this.canvas.clientHeight,rings:object.id==='saturn',visualRadius:visual?.userData.visualRadius,immersive:this.immersive});
      this.controls.minDistance=framing.minDistance;
      if(this.renderer.xr.isPresenting){
        // Bring the chosen body to a comfortable inspection point without moving the viewer.
        this.xr.focusObject?.(object,framing.extent);return;
      }
      // Start inspection on the illuminated side; orbit controls can reveal the night side.
      const direction=this.sunLight.position.clone().sub(target);
      if(direction.lengthSq()<1e-12)direction.set(.1,.28,1);
      const latitude=visual?.userData.appearance?.inspectionLatitudeDeg;
      if(Number.isFinite(latitude)){
        // Voyager imaged the southern hemispheres of these moons. Start where
        // data exist, while retaining the light-facing azimuth and free orbit.
        const pole=new THREE.Vector3(0,1,0).applyQuaternion(visual.getObjectByName('body-axis')?.quaternion||new THREE.Quaternion());
        direction.addScaledVector(pole,-direction.dot(pole));
        if(direction.lengthSq()<1e-12)direction.set(1,0,0).applyQuaternion(visual.userData.surface.parent.quaternion);
        const radians=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(latitude,-80,80));
        direction.normalize().multiplyScalar(Math.cos(radians)).addScaledVector(pole,Math.sin(radians));
      }else{
        direction.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),.45);direction.y+=.24;direction.normalize();
      }
      if(object.id==='sun'){
        // The dated SDO hemisphere rotates with the photosphere, not the camera.
        direction.set(0,0,1);
        if(visual?.userData.surface)direction.applyQuaternion(visual.userData.surface.quaternion);
        const axis=visual?.getObjectByName('body-axis');if(axis)direction.applyQuaternion(axis.quaternion);
      }
      this.fly(target.clone().addScaledVector(direction,framing.focusDistance),target);return;
    }
    if(this.renderer.xr.isPresenting){if(this.isPlanetaryView()||this.index===9)this.xr.focusObject?.(object,object.size||.5);return;}
    this.focusedPlanet=null;this.focusedMoonSystem=null;this.controls.minDistance=this.isPlanetaryView()?(object.size||1)*1.2:2;
    const direction=this.camera.position.clone().sub(this.controls.target).normalize();const distance=this.index===2&&object.id==='milkyway'?40:this.isPlanetaryView()?7:9;this.fly(target.clone().addScaledVector(direction,distance),target);
  }
  fly(position,target){this.cameraFlight={start:this.elapsed,from:this.camera.position.clone(),to:position,targetFrom:this.controls.target.clone(),targetTo:target,duration:this.reducedMotion?.05:1.65};}
  resetView(immediate=false){
    const leavingEarth=this.index===6&&this.earthPerspective;
    this.camera.up.set(0,1,0);
    if(this.index===6&&this.earthPerspective){
      this.earthPerspective=false;this.skyFlight=null;this.skyEntry=null;
      this.controls.enabled=!this.renderer.xr.isPresenting&&!this.preview?.isActive;this.controls.autoRotate=this.autoRotate;
      if(!this.preview?.isActive&&!this.renderer.xr.isPresenting){this.camera.fov=this.canvas.clientWidth<700?59:44;this.camera.updateProjectionMatrix();}
      this.updateEarthVisibility();this.publishEarthState();
    }
    if(this.preview?.isActive){if(leavingEarth)this.preview.onViewChanged();else this.preview.recenter();return;}
    if(this.renderer.xr.isPresenting){this.focusedPlanet=null;this.focusedMoonSystem=null;this.updateMoonOrbits();this.xr.recenter?.();return;}
    if(this.index===7||this.index===8){const view=this.index===8?this.catalogueSkyView:this.constellationView;this.cameraFlight=null;this.camera.fov=this.index===8?(this.gaiaSkyView?.fov||catalogueObjectFov(this.selected)):70;this.camera.updateProjectionMatrix();this.lookAtSky(this.index===8?vec(this.selected.position):view.lookDirection,immediate);return;}
    if(this.index===6){
      this.controls.minDistance=.3;
      const {center,radius}=this.constellationView;
      const distance=overviewDistance(radius,{fov:this.camera.fov,width:this.canvas.clientWidth,height:this.canvas.clientHeight,immersive:this.immersive});
      // Begin near the Earth-facing side, offset enough to reveal depth.
      const direction=center.clone().negate().normalize().add(new THREE.Vector3(.45,.24,.1)).normalize();
      const position=center.clone().addScaledVector(direction,distance);
      if(immediate){this.cameraFlight=null;this.camera.position.copy(position);this.controls.target.copy(center);this.controls.update();}
      else this.fly(position,center);return;
    }
    this.focusedPlanet=null;this.focusedMoonSystem=null;this.updateMoonOrbits();this.controls.minDistance=2;
    const distance=this.isPlanetaryView()||this.index===9?overviewDistance(this.boundsRadius,{fov:this.camera.fov,width:this.canvas.clientWidth,height:this.canvas.clientHeight,immersive:this.immersive}):49;
    const position=new THREE.Vector3(0,.57,.82).normalize().multiplyScalar(distance),target=new THREE.Vector3();
    if(immediate){this.cameraFlight=null;this.camera.position.copy(position);this.controls.target.copy(target);this.controls.update();}else this.fly(position,target);
  }
  zoom(factor){
    if(this.preview?.isActive){this.preview.scaleMap(1/factor);return;}
    if(this.renderer.xr.isPresenting)return;
    if(this.isSkyNavigation()){this.camera.fov=THREE.MathUtils.clamp(this.camera.fov*factor,this.index===8?.05:20,100);this.camera.updateProjectionMatrix();return;}
    const offset=this.camera.position.clone().sub(this.controls.target);offset.setLength(THREE.MathUtils.clamp(offset.length()*factor,this.controls.minDistance,250));this.fly(this.controls.target.clone().add(offset),this.controls.target.clone());
  }
  setLayer(name,value){
    this.layers[name]=value;
    if(name==='labels')this.labelContainer.style.display=value&&!this.immersive?'':'none';
    if(name==='grid'){for(const name of ['grid','orbits']){const grid=this.content.getObjectByName(name);if(grid)grid.visible=value&&!this.immersive;}this.updateMoonOrbits();}
    if(name==='particles'){this.sky.visible=value&&this.index<6&&!(this.xr?.isPresenting&&this.xr.mode==='immersive-ar');this.content.traverse(o=>{if(o.userData.particles)o.visible=value;});this.configureImmersiveEffects();}
  }
  setHudEnabled(value){this.hud?.setEnabled(value);}
  setImmersive(value){
    const changed=this.immersive!==value;this.immersive=value;this.setLayer('labels',this.layers.labels);this.setLayer('grid',this.layers.grid);if(this.selectionRing)this.selectionRing.visible=!value&&(this.index!==7||this.selected?.altitudeDeg>=0);
    const orbits=this.content.getObjectByName('orbits');if(orbits)orbits.visible=this.layers.grid&&!value;
    this.updateMoonOrbits();this.xr.setImmersive?.(value);if(changed)this.onImmersiveChange(value);
    if(this.focusedMoonSystem&&!this.renderer.xr.isPresenting&&!this.preview?.isActive)this.focusMoonSystem(this.focusedMoonSystem);
    else if(this.focusedPlanet&&!this.renderer.xr.isPresenting&&!this.preview?.isActive)this.focusObject(this.focusedPlanet);
  }
  setAutoRotate(value){this.autoRotate=value;this.controls.autoRotate=!this.isSkyNavigation()&&value;}
  setQuality(quality){
    if(this.quality===quality)return;const object=this.selected,host=this.systemHost;
    this.quality=quality;this.renderer.setPixelRatio(Math.min(devicePixelRatio,quality==='low'?1:1.75));
    if(this.gaiaSkyView){this.gaiaSkyView.setQuality(quality,this.renderer.getPixelRatio());this.resize();return;}
    if(this.index===9){this.combinedView.setQuality(quality,this.renderer.getPixelRatio());this.configureImmersiveEffects();this.resize();return;}
    if(this.index===8){const yaw=this.skyYaw,pitch=this.skyPitch,fov=this.camera.fov;this.showCatalogueObject(object,this.catalogueData).then(()=>{if(this.index===8&&!this.preview?.isActive&&!this.renderer.xr.isPresenting){this.skyYaw=yaw;this.skyPitch=pitch;this.camera.fov=fov;this.camera.updateProjectionMatrix();this.applySkyLook();}}).catch(error=>this.onMessage(error.message));this.resize();return;}
    if(this.index>=6){this.showConstellations(this.constellationData.ids||[],{mode:this.constellationData.mode,observer:this.constellationData.observer}).catch(error=>this.onMessage(error.message));this.resize();return;}
    this.buildView(this.index,this.objects,this.viewContext);this.systemHost=host;if(object)this.selectObject(object);this.resize();
  }
  configureImmersiveEffects(){
    this.effects?.configure({radius:this.boundsRadius||23,sky:this.isSkyNavigation(),quality:this.quality,reducedMotion:this.reducedMotion,enabled:this.layers.particles&&(this.index!==9||Object.values(this.objectLayers).some(Boolean))});
  }
  replayImmersiveOpening(){
    const active=Boolean(this.preview?.isActive||this.xr?.isPresenting);
    if(!active)return false;
    this.configureImmersiveEffects();this.effects.setActive(true);this.effects.reveal();this.environment?.reveal();
    this.spatialRevealAge=0;return true;
  }
  spatialMapAction(event){
    if(event.type==='reveal'){this.pendingSpatialArrival=null;this.replayImmersiveOpening();return;}
    if(event.type==='travel'&&event.object)this.pendingSpatialArrival={object:event.object,age:0};
    if(event.type==='grab-start'||event.type==='overview')this.pendingSpatialArrival=null;
    const active=Boolean(this.preview?.isActive||this.xr?.isPresenting);
    if(!active)return;
    this.effects.setActive(true);this.mapRoot.updateWorldMatrix(true,false);
    this.effects.interact({...event,points:event.points?.map(point=>this.mapRoot.worldToLocal(point.clone()))});
  }
  prepareSpatialView(){
    this.cameraFlight=null;this.skyFlight=null;this.skyEntry=null;this.skyPointers.clear();
    for(const item of this.retiring)this.disposeGroup(item.group);this.retiring=[];
    this.content.scale.setScalar(1);this.content.userData.born=-3;this.setOpacity(this.content,1);
  }
  enterPreview(options={}){
    if(this.renderer.xr.isPresenting)return false;
    this.ensureSurroundingCatalogue();this.prepareSpatialView();this.previewEntryIndex=this.index;
    const started=this.preview.enter(options);
    if(started&&this.isSkyNavigation())this.preview.lookAtObject?.(this.selected);
    return started;
  }
  exitPreview(){return this.preview.exit();}
  enterVR(options={}){this.preview.exit();this.ensureSurroundingCatalogue();this.prepareSpatialView();return this.xr.enter(options);}
  pick(event,focus=false){const rect=this.canvas.getBoundingClientRect();const pointer=new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);const ray=new THREE.Raycaster();ray.setFromCamera(pointer,this.camera);const hits=ray.intersectObjects(this.targets.filter(target=>{for(let current=target;current;current=current.parent)if(!current.visible)return false;return true;}),false);if(hits[0]){const object=hits[0].dataObject||hits[0].object.userData.object;this.activateObject(object,{focus});}}
  resize(){if(this.renderer.xr.isPresenting)return;const w=this.canvas.clientWidth,h=this.canvas.clientHeight;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;if(!this.isSkyNavigation()&&!this.preview?.isActive)this.camera.fov=w<700?59:44;this.camera.updateProjectionMatrix();this.content?.traverse(o=>{if(o.material?.isLineMaterial)o.material.resolution.set(w,h);});if(this.focusedMoonSystem&&!this.preview?.isActive)this.focusMoonSystem(this.focusedMoonSystem);}
  updateLabels(){
    if(this.renderer.xr.isPresenting||this.preview?.isActive||this.immersive){this.labelContainer.style.visibility='hidden';return;}this.labelContainer.style.visibility='visible';if(!this.layers.labels)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,used=[];const center=new THREE.Vector3();
    const moonParent=this.selected?.parentId||this.selected?.id;
    const priority=label=>label.data.id===this.selected?.id?3:label.data.id==='earth-reference'||label.data.parentId===moonParent?2:label.data.id===this.selected?.parentId?1:0;
    const ordered=[...this.labels].sort((a,b)=>priority(b)-priority(a));
    for(const l of ordered){l.object.getWorldPosition(center);center.project(this.camera);const x=(center.x*.5+.5)*w+10,y=(-center.y*.5+.5)*h-10;const width=l.data.name.length*6.1+25;
      const inPanel=w>900&&(x<270||x+width>w-305);const relevantMoon=l.data.bodyKind!=='moon'||l.data.id==='moon'||l.data.parentId===moonParent;const visible=relevantMoon&&(!l.element.hidden)&&(this.index!==7||l.data.altitudeDeg>=0)&&used.length<(w>900?12:6)&&center.z<1&&center.z>-1&&x>8&&x+width<w-10&&y>190&&y<h-180&&!inPanel&&!used.some(r=>x<r.x+r.w&&x+width>r.x&&Math.abs(y-r.y)<25);
      l.element.style.display=visible?'block':'none';if(visible){l.element.style.transform=`translate(${x}px,${y}px)`;used.push({x,y,w:width});}
    }
  }
  animate(time){
    const frameDelta=Math.max(0,(time-this.lastTime)/1000);const dt=Math.min(frameDelta,.06);this.lastTime=time;this.elapsed+=frameDelta;
    if(this.preview?.isActive)this.preview.update(dt);else if(!this.renderer.xr.isPresenting){if(this.isSkyNavigation()){if(this.skyFlight){const f=this.skyFlight,t=THREE.MathUtils.clamp((this.elapsed-f.start)/1.2,0,1);this.skyYaw=THREE.MathUtils.lerp(f.fromYaw,f.toYaw,ease(t));this.skyPitch=THREE.MathUtils.lerp(f.fromPitch,f.toPitch,ease(t));if(t===1)this.skyFlight=null;}this.applySkyLook();}else{if(this.cameraFlight){const f=this.cameraFlight,t=THREE.MathUtils.clamp((this.elapsed-f.start)/f.duration,0,1);this.camera.position.lerpVectors(f.from,f.to,ease(t));this.controls.target.lerpVectors(f.targetFrom,f.targetTo,ease(t));if(t===1)this.cameraFlight=null;}this.controls.update(dt);}}
    this.xr.update(dt);
    this.gaiaSkyView?.update(dt,this.renderer.xr.isPresenting?this.renderer.xr.getCamera():this.camera,this.mapRoot);
    const spatial=Boolean(this.preview?.isActive||this.xr?.isPresenting);
    const comfortOpacity=this.renderer.xr.isPresenting?(this.xr.transitionOpacity??1):1;
    if(this.index===9 && this.combinedView){
      const epoch=this.selected?.positionEpoch;
      this.combinedView.update?.(dt,this.reducedMotion);
      if(this.selected?.catalogueAstrometry && this.selected.positionEpoch!==epoch){
        this.selectionRing?.position.fromArray(this.selected.position);
        this.onMotionUpdate?.(this.selected);
      }
    }
    if(this.desktopOpeningAge!=null)this.desktopOpeningAge+=dt;
    const opening=this.index===9&&!this.reducedMotion&&this.combinedView?.group.userData.opening&&(this.combinedView.loading||this.desktopOpeningAge<4.5);
    this.effects.setOpacity?.(spatial?1:opening?(this.combinedView.loading? .7:.7*(1-THREE.MathUtils.smoothstep(this.desktopOpeningAge,1.5,4.5))):0);
    this.effects.setActive(spatial||opening);this.effects.update(dt);this.updateImmersiveEnvironment(dt);
    if(this.pendingSpatialArrival&&spatial){const arrival=this.pendingSpatialArrival;arrival.age+=dt;if(arrival.age>=.55){this.effects.arrive?.({position:vec(arrival.object.position),radius:this.spatialExtent(arrival.object)});this.pendingSpatialArrival=null;}}
    if(spatial&&this.spatialRevealAge!==null)this.spatialRevealAge+=dt;
    const reveal=spatial&&this.layers.particles&&!this.reducedMotion&&this.spatialRevealAge!==null?.24+.76*ease(Math.min(1,this.spatialRevealAge/2.6)):1;
    const born=this.content.userData.born;const progress=this.reducedMotion?1:THREE.MathUtils.clamp((this.elapsed-born)/1.5,0,1);this.setOpacity(this.content,ease(progress)*reveal*comfortOpacity);this.content.scale.setScalar(this.isSkyNavigation()||this.preview?.isActive||this.renderer.xr.isPresenting?1:.92+.08*ease(progress));
    for(let i=this.retiring.length-1;i>=0;i--){const r=this.retiring[i],t=(this.elapsed-r.start)/.85;if(t>=1||this.reducedMotion){this.disposeGroup(r.group);this.retiring.splice(i,1);}else{this.setOpacity(r.group,(1-ease(t))*comfortOpacity);if(!spatial)r.group.scale.setScalar(1+t*.08);}}
    this.scene.traverse(o=>{if(o.userData.overviewOnly)o.visible=!this.preview?.isActive&&!this.renderer.xr.isPresenting;if(o.userData.animate)o.userData.animate(this.reducedMotion?0:this.elapsed);if(o.material?.uniforms?.uTime)o.material.uniforms.uTime.value=this.reducedMotion?0:this.elapsed;});
    if(this.selectionRing&&!this.reducedMotion)this.selectionRing.material.opacity=this.selectionRing.material.userData.baseOpacity*(this.content.userData.lastOpacity??1)*(.7+Math.sin(this.elapsed*2)*.3);
    this.updatePlanetMotion(Date.now());
    if (this.autoRotate && !this.reducedMotion) {
      const sunSurface=this.bodyVisuals.get('sun')?.userData.surface;
      if (sunSurface) sunSurface.rotation.y+=dt*2*Math.PI/(sunSurface.userData.rotationPeriodHours*3600);
    }
    this.updateBodyLighting();
    if(!this.lastLabelTime||this.elapsed-this.lastLabelTime>.05){this.updateLabels();this.lastLabelTime=this.elapsed;}
    // Map-relative tracers must not expose a relocation while the content fades.
    // Keep the separate room field, distant sky and MR passthrough untouched.
    this.hud?.update(dt,{reducedMotion:this.reducedMotion});
    const comfortEffects=(this.renderer.xr.isPresenting&&this.xr.isTransitioning||this.preview?.isActive&&this.preview.isTransitioning)?this.effects.group:null;
    const effectsVisible=comfortEffects?.visible;if(comfortEffects)comfortEffects.visible=false;
    try{this.renderer.render(this.scene,this.camera);}finally{if(comfortEffects)comfortEffects.visible=effectsVisible;}
  }
  dispose(){this.moonEphemeris?.dispose();this.gaiaSkyView?.dispose();this.disposed=true;this.viewRequest++;this.canvas.removeEventListener('pointermove',this.onSkyMove);this.canvas.removeEventListener('pointercancel',this.onSkyCancel);this.canvas.removeEventListener('wheel',this.onSkyWheel);this.renderer.setAnimationLoop(null);this.resizeObserver.disconnect();this.hud.dispose();this.preview.dispose();this.effects.dispose();this.environment.dispose();this.controls.dispose();this.xr.dispose?.();this.disposeGroup(this.mapRoot);this.disposeGroup(this.sky);this.glowTexture.dispose();disposePlanetTextures();this.renderer.dispose();this.canvas.removeEventListener('pointerdown',this.onPointerDown);this.canvas.removeEventListener('pointerup',this.onPointerUp);this.canvas.removeEventListener('webglcontextlost',this.onContextLost);this.labels.forEach(l=>l.element.remove());}
}
