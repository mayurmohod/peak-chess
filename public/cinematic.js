/* Ability Chess — procedural 3D capture cinematics.
   All fighters and the arena are built from Three.js geometry; no external models needed. */
(function () {
  'use strict';
  const PIECE_NAMES = { p: 'PAWN', n: 'KNIGHT', b: 'BISHOP', r: 'ROOK', q: 'QUEEN', k: 'KING' };
  const ABILITY_NAMES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const $ = id => document.getElementById(id);
  let active = null;

  function setText(id, value) { const el = $(id); if (el) el.textContent = value; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeOut(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2; }

  function fallback(attacker, victim, inherited, caption, resolve) {
    const root = $('captureCinema');
    if (!root) { resolve(); return; }
    const old = root.querySelector('.cinema-fallback-duel');
    if (old) old.remove();
    const duel = document.createElement('div');
    duel.className = 'cinema-fallback-duel';
    const a = document.createElement('span'), clash = document.createElement('b'), v = document.createElement('span');
    a.className = 'fallback-fighter fallback-attacker'; v.className = 'fallback-fighter fallback-victim'; clash.className = 'fallback-clash';
    const glyph = {p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
    a.textContent = glyph[attacker.type] || '♟'; v.textContent = glyph[victim.type] || '♟'; clash.textContent = '✦';
    duel.append(a, clash, v); root.append(duel); root.classList.remove('hidden');
    setText('cinemaTitle', 'THE FINAL STRIKE');
    setText('cinemaAttackerColor', attacker.color === 'w' ? 'WHITE' : 'BLACK');
    setText('cinemaVictimColor', victim.color === 'w' ? 'WHITE' : 'BLACK');
    setText('cinemaAttackerName', PIECE_NAMES[attacker.type] || 'WARRIOR');
    setText('cinemaVictimName', PIECE_NAMES[victim.type] || 'WARRIOR');
    setText('cinemaCaption', caption);
    const inh = $('cinemaInheritance');
    if (inh) { inh.innerHTML = '<span>NEW POWERS CLAIMED</span><strong>' + inherited.map(x => ABILITY_NAMES[x] || x).join('  ·  ') + '</strong>'; }
    root.classList.add('cinema-victory');
    let done = false;
    const finish = () => { if (done) return; done = true; root.classList.add('hidden'); root.classList.remove('cinema-victory'); duel.remove(); const skip = $('cinemaSkip'); if (skip) skip.removeEventListener('click', finish); if (active && active.finish === finish) active = null; resolve(); };
    const skip = $('cinemaSkip'); if (skip) skip.addEventListener('click', finish, { once: true });
    active = { finish };
    setTimeout(finish, 4300);
  }

  function play(attackerData, victimData) {
    const attacker = Object.assign({ type: 'p', color: 'w', abilities: ['p'] }, attackerData || {});
    const victim = Object.assign({ type: 'p', color: 'b', abilities: ['p'] }, victimData || {});
    attacker.type = String(attacker.type).toLowerCase(); victim.type = String(victim.type).toLowerCase();
    const inherited = [...new Set([...(attacker.abilities || [attacker.type]), ...(victim.abilities || [victim.type])].map(x => String(x).toLowerCase()))];
    const root = $('captureCinema'), canvas = $('captureCanvas');
    if (!root || !canvas || !window.THREE) return new Promise(resolve => fallback(attacker, victim, inherited, 'A warrior claims a new power!', resolve));
    if (active && active.finish) active.finish();

    return new Promise(resolve => {
      const T = window.THREE;
      let renderer, scene, camera, raf = 0, started = 0, finished = false, particles = [], embers = [], fighters = [];
      let resizeHandler;
      const duration = 5200;
      const finish = () => {
        if (finished) return; finished = true;
        if (raf) cancelAnimationFrame(raf);
        if (resizeHandler) window.removeEventListener('resize', resizeHandler);
        const skip = $('cinemaSkip'); if (skip) skip.removeEventListener('click', finish);
        if (renderer) { renderer.dispose(); } // Keep the shared canvas in the DOM so the next capture can reuse it.
        if (scene) scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.dispose && m.dispose()); } });
        root.classList.add('hidden'); root.classList.remove('cinema-victory', 'cinema-impact');
        if (active && active.finish === finish) active = null;
        resolve();
      };
      active = { finish };
      setText('cinemaTitle', 'THE FINAL STRIKE');
      setText('cinemaAttackerColor', attacker.color === 'w' ? 'WHITE' : 'BLACK');
      setText('cinemaVictimColor', victim.color === 'w' ? 'WHITE' : 'BLACK');
      setText('cinemaAttackerName', PIECE_NAMES[attacker.type] || 'WARRIOR');
      setText('cinemaVictimName', PIECE_NAMES[victim.type] || 'WARRIOR');
      setText('cinemaCaption', 'Two warriors meet on the field…');
      const inh = $('cinemaInheritance');
      if (inh) inh.innerHTML = '<span>NEW POWERS CLAIMED</span><strong>' + inherited.map(x => ABILITY_NAMES[x] || x).join('  ·  ') + '</strong>';
      root.classList.remove('hidden', 'cinema-victory', 'cinema-impact');
      const skip = $('cinemaSkip'); if (skip) skip.addEventListener('click', finish, { once: true });

      try {
        renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.18;
        scene = new T.Scene(); scene.fog = new T.FogExp2(0x080d09, .038);
        camera = new T.PerspectiveCamera(36, window.innerWidth / window.innerHeight, .1, 90);
        camera.position.set(0, 5.8, 13.8); camera.lookAt(0, 1.05, 0);

        const hemi = new T.HemisphereLight(0xbad8ff, 0x25160d, 1.25); scene.add(hemi);
        const key = new T.DirectionalLight(0xffe1b2, 3.0); key.position.set(-4, 9, 7); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left=-9; key.shadow.camera.right=9; key.shadow.camera.top=9; key.shadow.camera.bottom=-9; scene.add(key);
        const rim = new T.PointLight(0x75bfff, 75, 18, 2); rim.position.set(4, 4, -3); scene.add(rim);
        const warm = new T.PointLight(0xff883a, 58, 15, 2); warm.position.set(-5, 2.8, 1); scene.add(warm);

        const mat = (color, metalness=0, roughness=.55, emissive=0x000000, intensity=0) => new T.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: intensity });
        const floorMat = mat(0x141d17, .25, .76);
        const floor = new T.Mesh(new T.PlaneGeometry(80,80), floorMat); floor.rotation.x=-Math.PI/2; floor.position.y=-.18; floor.receiveShadow=true; scene.add(floor);
        const dais = new T.Group(); scene.add(dais);
        const base = new T.Mesh(new T.CylinderGeometry(5.8,6.2,.34,12,1), mat(0x1c2820,.5,.38)); base.position.y=0; base.receiveShadow=true; base.castShadow=true; dais.add(base);
        const top = new T.Mesh(new T.CylinderGeometry(5.25,5.8,.16,12,1), mat(0x394532,.36,.42)); top.position.y=.22; top.receiveShadow=true; top.castShadow=true; dais.add(top);
        const ringMat = mat(0xd6aa59,.78,.28,0x6d3a0d,.35);
        for(let r=0;r<2;r++){const ring=new T.Mesh(new T.TorusGeometry(r?5.42:4.95,.035,8,96),ringMat);ring.rotation.x=Math.PI/2;ring.position.y=.32+r*.012;dais.add(ring);}
        const gridMat = mat(0x6a8056,.38,.6);
        for(let i=-4;i<=4;i++){let line=new T.Mesh(new T.BoxGeometry(9.1,.012,.014),gridMat);line.position.set(0,.315,i);dais.add(line);let line2=new T.Mesh(new T.BoxGeometry(.014,.012,9.1),gridMat);line2.position.set(i,.315,0);dais.add(line2);}
        // Broken-column silhouettes and green fire bowls frame the battlefield.
        const pillarMat=mat(0x303a2e,.55,.42), flameMat=new T.MeshBasicMaterial({color:0xffa84d});
        for(let i=0;i<8;i++){const a=i*Math.PI/4, x=Math.cos(a)*7.5, z=Math.sin(a)*5.3;let h=rand(1.4,3.0);const p=new T.Mesh(new T.CylinderGeometry(.28,.38,h,7),pillarMat);p.position.set(x,h/2-.05,z);p.castShadow=true;scene.add(p);let cap=new T.Mesh(new T.SphereGeometry(.19,10,8),flameMat);cap.position.set(x,h+.04,z);scene.add(cap);const l=new T.PointLight(0xff9b45,8,5,2);l.position.set(x,h+.25,z);scene.add(l);embers.push({light:l,base:8,phase:Math.random()*6});}

        const metalWhite = mat(0xd9d5c9,.72,.25), metalBlack = mat(0x282d32,.82,.24), gold = mat(0xd7a84e,.78,.22), leather = mat(0x513322,.12,.8), glow = mat(0x9bd64c,.3,.28,0x68bb31,.75);
        function mesh(g,m,parent,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
        function limb(parent, a,b,r1,r2,material){const A=new T.Vector3(...a),B=new T.Vector3(...b),d=new T.Vector3().subVectors(B,A);const o=mesh(new T.CylinderGeometry(r2,r1,d.length(),9),material,parent);o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;}
        function makeWeapon(parent, kind, material){const w=new T.Group();parent.add(w);w.position.set(.08,1.25,.43);
          if(kind==='b'||kind==='q'||kind==='k'){mesh(new T.CylinderGeometry(.025,.04,.48,8),leather,w,0,-.15,0);mesh(new T.BoxGeometry(.075,.08,.46),material,w,0,.16,0);mesh(new T.ConeGeometry(.055,.34,6),metalWhite,w,0,.48,0);mesh(new T.BoxGeometry(.32,.055,.055),gold,w,0,-.02,0);}
          else if(kind==='r'){mesh(new T.CylinderGeometry(.07,.09,.62,8),leather,w,0,-.15,0);mesh(new T.BoxGeometry(.22,.5,.13),material,w,0,.27,0);mesh(new T.BoxGeometry(.34,.13,.17),gold,w,0,.56,0);}
          else if(kind==='n'){mesh(new T.CylinderGeometry(.035,.06,.48,8),leather,w,0,-.17,0);mesh(new T.ConeGeometry(.12,.62,5),metalWhite,w,0,.31,0);mesh(new T.BoxGeometry(.28,.06,.06),gold,w,0,-.05,0);}
          else {mesh(new T.CylinderGeometry(.045,.06,.42,8),leather,w,0,-.18,0);mesh(new T.BoxGeometry(.095,.57,.055),metalWhite,w,0,.25,0);mesh(new T.BoxGeometry(.3,.065,.08),gold,w,0,-.04,0);}
          return w;}
        function warrior(kind,color,x,dir){
          const group=new T.Group();group.position.set(x,.33,0);group.rotation.y=dir>0?Math.PI/2:-Math.PI/2;scene.add(group);
          const isWhite=color==='w', primary=isWhite?metalWhite:metalBlack, accent=isWhite?gold:mat(0x9c4540,.65,.3), capeMat=mat(isWhite?0x667e42:0x5a2525,.15,.7);
          const model=new T.Group();group.add(model);fighters.push({group,model,kind,color,dir,baseX:x,arms:[],weapon:null});
          // Legs, armored boots, torso, belt and shoulder plates.
          limb(model,[-.19,.3,0],[-.22,.68,0],.12,.095,primary);limb(model,[.19,.3,0],[.22,.68,0],.12,.095,primary);
          mesh(new T.BoxGeometry(.25,.13,.34),leather,model,-.22,.24,0);mesh(new T.BoxGeometry(.25,.13,.34),leather,model,.22,.24,0);
          const torso=mesh(new T.CylinderGeometry(.32,.42,.72,9),primary,model,0,1.0,0);torso.rotation.z=.04;
          mesh(new T.TorusGeometry(.33,.045,8,16),gold,model,0,.78,0).rotation.x=Math.PI/2;
          mesh(new T.BoxGeometry(.58,.13,.25),accent,model,0,1.28,0);
          mesh(new T.ConeGeometry(.43,.75,4),capeMat,model,0,.75,-.2);
          // Head and distinctive chess-piece crown/helmet silhouette.
          mesh(new T.SphereGeometry(.255,16,12),isWhite?mat(0xe0b994,.05,.75):mat(0x805b49,.04,.8),model,0,1.67,.01);
          if(kind==='n'){
            const horse=mesh(new T.ConeGeometry(.24,.72,5),primary,model,0,2.12,-.02);horse.rotation.x=-.22;
            mesh(new T.SphereGeometry(.14,10,8),accent,model,.12,1.94,.18);
            mesh(new T.ConeGeometry(.11,.38,5),primary,model,-.16,2.36,-.02).rotation.z=-.35;
          } else if(kind==='r'){
            mesh(new T.CylinderGeometry(.34,.4,.48,6),primary,model,0,2.0,0);
            for(let i=-1;i<=1;i++)mesh(new T.BoxGeometry(.15,.22,.15),gold,model,i*.2,2.32,0);
          } else if(kind==='b'){
            mesh(new T.ConeGeometry(.34,.68,7),primary,model,0,2.16,0);
            mesh(new T.SphereGeometry(.075,10,8),glow,model,0,2.23,.21);
          } else if(kind==='q'||kind==='k'){
            mesh(new T.CylinderGeometry(.27,.33,.16,8),gold,model,0,1.96,0);
            for(let i=0;i<5;i++){let a=i*Math.PI*2/5;mesh(new T.ConeGeometry(.075,.32,5),gold,model,Math.cos(a)*.22,2.2,Math.sin(a)*.22);}
            mesh(new T.SphereGeometry(.1,12,10),glow,model,0,2.39,0);
          } else {
            mesh(new T.CylinderGeometry(.27,.32,.24,8),gold,model,0,1.95,0);
            mesh(new T.SphereGeometry(.075,10,8),accent,model,0,2.12,0);
          }
          // Arms and articulated shoulders.
          limb(model,[-.34,1.27,0],[-.53,1.02,.12],.13,.1,accent);
          const arm=limb(model,[.34,1.27,0],[.52,1.07,.12],.13,.1,accent);fighters[fighters.length-1].arms.push(arm);
          mesh(new T.SphereGeometry(.14,10,8),primary,model,-.53,1.0,.12);mesh(new T.SphereGeometry(.14,10,8),primary,model,.52,1.05,.12);
          const wp=makeWeapon(model,kind,primary);fighters[fighters.length-1].weapon=wp;
          // Shield on the non-weapon arm.
          const shield=mesh(new T.CylinderGeometry(.28,.24,.09,6),accent,model,-.62,1.03,.22);shield.rotation.z=.18;shield.rotation.x=.16;
          mesh(new T.BoxGeometry(.08,.4,.03),gold,model,-.62,1.03,.28);
          return group;
        }
        warrior(attacker.type,attacker.color,-2.65,1);
        warrior(victim.type,victim.color,2.65,-1);

        // Cinematic dust and floating green-gold motes.
        const dustGeo=new T.BufferGeometry(), dustPos=[];
        for(let i=0;i<230;i++)dustPos.push(rand(-9,9),rand(.3,6),rand(-7,3));
        dustGeo.setAttribute('position',new T.Float32BufferAttribute(dustPos,3));
        const dust=new T.Points(dustGeo,new T.PointsMaterial({color:0xc8d9a2,size:.045,transparent:true,opacity:.45,depthWrite:false}));scene.add(dust);

        const sparkGroup=new T.Group();scene.add(sparkGroup);
        const sparkMat=mat(0xffd27a,.3,.25,0xff8a21,2.6);
        function burst(){
          for(let i=0;i<50;i++){const o=mesh(new T.OctahedronGeometry(rand(.025,.075),0),i%3?sparkMat:gold,sparkGroup,0,1.5,0);const v=new T.Vector3(rand(-1,1),rand(-.05,1.25),rand(-.6,.6)).normalize().multiplyScalar(rand(2.2,6.5));particles.push({o,v,life:rand(.5,1.25),age:0});}
          const flash=new T.PointLight(0xffbd59,95,8,2);flash.position.set(0,1.8,.1);scene.add(flash);particles.push({flash,age:0,life:.28});
        }
        const smoke=new T.Mesh(new T.SphereGeometry(.75,16,12),new T.MeshBasicMaterial({color:0xd5a969,transparent:true,opacity:0,depthWrite:false}));smoke.position.set(0,1.5,0);scene.add(smoke);
        const arenaGlow=new T.Mesh(new T.TorusGeometry(1.25,.045,8,48),new T.MeshBasicMaterial({color:0xb4e36e,transparent:true,opacity:.0}));arenaGlow.rotation.x=Math.PI/2;arenaGlow.position.y=.39;scene.add(arenaGlow);

        resizeHandler=()=>{if(!renderer)return;renderer.setSize(window.innerWidth,window.innerHeight,false);camera.aspect=window.innerWidth/window.innerHeight;camera.updateProjectionMatrix();};
        window.addEventListener('resize',resizeHandler);
        started=performance.now();
        function frame(now){
          if(finished)return;
          const t=(now-started)/1000, p=t/(duration/1000); const a=fighters[0], v=fighters[1];
          // Shot language: establish, charge, freeze-frame impact, defeat, hero reveal.
          if(t<.7){setText('cinemaCaption','A challenger steps forward…');}
          else if(t<1.45){setText('cinemaCaption','The attack begins!');}
          else if(t<2.4){setText('cinemaCaption','DIRECT HIT!');}
          else if(t<3.55){setText('cinemaCaption','The defeated warrior falls…');}
          else {setText('cinemaCaption','POWER CLAIMED — THE WARRIOR GROWS STRONGER');root.classList.add('cinema-victory');}

          const charge=easeInOut((t-.62)/.92);
          a.group.position.x=-2.65+3.45*charge;
          a.model.rotation.z=t<1.55?-.1*Math.sin(charge*Math.PI):0;
          if(t>=1.25&&t<1.58){a.model.rotation.z=-.55*easeOut((t-1.25)/.33);}
          if(t>=1.58&&t<2.25){v.group.rotation.z=-v.dir*.12-Math.sin((t-1.58)*Math.PI*1.5)*.08;}
          if(t>=2.1){const fall=easeInOut((t-2.1)/.72);v.model.rotation.z=-v.dir*fall*1.48;v.group.position.y=.33-fall*.32;v.group.position.x=2.65+fall*.34;}
          if(t>2.65){a.group.scale.setScalar(1+Math.sin((t-2.65)*4)*.018);a.model.rotation.z=Math.sin((t-2.65)*3)*.035;}
          if(t>1.55&&t<1.75){root.classList.add('cinema-impact');burst();}
          if(t>=1.58){smoke.material.opacity=Math.max(0,.22-(t-1.58)*.12);smoke.scale.setScalar(1+(t-1.58)*.7);arenaGlow.material.opacity=Math.max(0,.7-(t-1.58)*.33);}
          const shake=t>1.5&&t<1.95?(1-(t-1.5)/.45):0;
          camera.position.x=Math.sin(t*68)*.09*shake;
          camera.position.y=5.8+Math.sin(t*51)*.07*shake;
          camera.position.z=13.8-(t>1.2&&t<2.7?easeInOut((t-1.2)/1.5)*1.2:0);
          camera.lookAt(0,1.05,0);
          dais.rotation.y=Math.sin(t*.25)*.025;
          dust.rotation.y=t*.025;
          embers.forEach(e=>{e.light.intensity=e.base+Math.sin(t*7+e.phase)*2.2;});
          for(let i=particles.length-1;i>=0;i--){const q=particles[i]; if(q.flash){q.age+=.016;q.flash.intensity=Math.max(0,95*(1-q.age/q.life));if(q.age>=q.life){scene.remove(q.flash);particles.splice(i,1);}continue;}q.age+=.016;q.o.position.addScaledVector(q.v,.016);q.v.y-=.045;q.o.rotation.x+=.12;q.o.rotation.y+=.17;q.o.scale.setScalar(Math.max(.01,1-q.age/q.life));if(q.age>=q.life){sparkGroup.remove(q.o);particles.splice(i,1);}}
          if(t>duration/1000){finish();return;}
          renderer.render(scene,camera); raf=requestAnimationFrame(frame);
        }
        raf=requestAnimationFrame(frame);
      } catch (err) {
        if (renderer) { try { renderer.dispose(); } catch (_) {} }
        active = null; fallback(attacker, victim, inherited, 'A warrior claims a new power!', resolve);
      }
    });
  }

  window.AbilityCaptureCinema = { play, skip: () => active && active.finish && active.finish() };
  const skip = $('cinemaSkip'); if (skip) skip.addEventListener('click', () => { if (active && active.finish) active.finish(); });
})();
