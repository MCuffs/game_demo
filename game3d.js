/* ==================================================================
   Supercent Demo — 3D 게임 모듈 (Three.js)
   XP Hero: 탑다운 초원 · 거미 사냥 · 보스
   Bulldozer Master: 광석 블록 채굴 · 카고 판매
   HUD/이벤트/Engagement 로직은 index.html의 전역(TD/Engage/toast 등)을 사용
================================================================== */
import * as THREE from "three";

const W = 390, H = 844;
const _v = new THREE.Vector3();

/* 3D 좌표 → 화면 좌표 (데미지 플로터용) */
function project(cam, pos) {
  _v.copy(pos).project(cam);
  return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H };
}
function floatText(appEl, cam, pos, txt, cls) {
  const p = project(cam, pos);
  const d = document.createElement("div");
  d.className = "dmg " + (cls || "");
  d.textContent = txt;
  d.style.left = (p.x - 20) + "px";
  d.style.top = p.y + "px";
  appEl.appendChild(d);
  requestAnimationFrame(() => {
    d.style.transform = "translateY(-46px)";
    d.style.opacity = "0";
  });
  setTimeout(() => d.remove(), 950);
}

/* 공용 재질 헬퍼 */
const MAT = {};
function mat(color) {
  if (!MAT[color]) MAT[color] = new THREE.MeshLambertMaterial({ color });
  return MAT[color];
}
function box(w, h, d, color) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.castShadow = true;
  return m;
}
function sph(r, color, seg) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg || 14, seg || 12), mat(color));
  m.castShadow = true;
  return m;
}
function cyl(rt, rb, h, color, seg) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat(color));
  m.castShadow = true;
  return m;
}

function makeRenderer(cv) {
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  r.setSize(W, H, false);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}
function makeLights(scene, size) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x998866, 1.05));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(10, 22, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const s = size || 22;
  sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
  sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
  sun.shadow.camera.far = 60;
  scene.add(sun);
  return sun;
}
function checkerTexture(c1, c2, rep) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d");
  c.fillStyle = c1; c.fillRect(0, 0, 64, 64);
  c.fillStyle = c2; c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep * 2);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function groundRaycaster(cv, cam, onPoint) {
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const handle = e => {
    const r = cv.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, cam);
    if (ray.ray.intersectPlane(plane, hit)) onPoint(hit);
  };
  let drag = false;
  cv.addEventListener("pointerdown", e => { drag = true; handle(e); });
  cv.addEventListener("pointermove", e => { if (drag) handle(e); });
  window.addEventListener("pointerup", () => drag = false);
}

/* ==================================================================
   XP HERO (3D)
================================================================== */
window.XP = {
  run: false, three: null,
  st: JSON.parse(localStorage.getItem("xp_state") || "null") ||
    { stage: 1, lv: 1, xp: 0, gold: 375, gem: 55, atk: 12, upCost: 100, cleared: {}, bag: 0 },
  mobs: [], coins: [], boss: null, kills: 0, questN: 15,
  target: new THREE.Vector3(0, 0, 6), _acc: 0, _t: 0,
  save() { localStorage.setItem("xp_state", JSON.stringify(this.st)); },

  enter() {
    if (!this.three) this.init3d();
    TD.track("app_open", { game: "xp_hero" });
    this.splash();
    this.ensureMobs();
    this.run = true;
    this._prev = performance.now();
    this.loop();
    this.hud();
  },
  leave() { this.run = false; TD.track("session_end", { game: "xp_hero" }); this.save(); },

  init3d() {
    const cv = $("cv-xp");
    const renderer = makeRenderer(cv);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8fd06a);
    scene.fog = new THREE.Fog(0x8fd06a, 30, 60);
    const cam = new THREE.PerspectiveCamera(48, W / H, 0.1, 120);
    makeLights(scene, 24);

    // 지형: 체커 초원 + 흙길 + 캠프
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 68),
      new THREE.MeshLambertMaterial({ map: checkerTexture("#7ec850", "#74bd49", 9) }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const path = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.06, 68), mat(0xe0c084));
    path.position.y = 0.03; path.receiveShadow = true;
    scene.add(path);
    const camp = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.08, 28), mat(0xd4b070));
    camp.position.set(0, 0.04, 13); camp.receiveShadow = true;
    scene.add(camp);

    // 데코: 나무·바위·상자·꽃
    const addTree = (x, z, s) => {
      const g = new THREE.Group();
      const trunk = cyl(0.22 * s, 0.3 * s, 1.1 * s, 0x8a5a2a); trunk.position.y = 0.55 * s;
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05 * s, 0), mat(0x3f9d3f));
      leaf.position.y = 1.7 * s; leaf.castShadow = true;
      g.add(trunk, leaf); g.position.set(x, 0, z); scene.add(g);
    };
    [[-11, -12, 1], [12, -8, 1.3], [-12, 2, 0.9], [12.5, 8, 1.1], [-11, 16, 1.2], [11, 18, 0.8]]
      .forEach(a => addTree(a[0], a[1], a[2]));
    const addRock = (x, z, s) => {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x9a9daa));
      r.position.set(x, s * 0.5, z); r.castShadow = true; scene.add(r);
    };
    addRock(-8, -4, 0.7); addRock(9, 4, 0.5); addRock(-9, 10, 0.45);
    const chest = new THREE.Group();
    const cb = box(1.3, 0.8, 0.9, 0x8a5a2a); cb.position.y = 0.4;
    const cl = box(1.34, 0.3, 0.94, 0xa8743a); cl.position.y = 0.9; cl.rotation.x = -0.4;
    const cg = box(0.3, 0.85, 0.94, 0xe8c04a); cg.position.y = 0.42;
    chest.add(cb, cl, cg); chest.position.set(8, 0, -10); scene.add(chest);

    // 캠프파이어 (돌 링 + 장작 + 불꽃 + 포인트 라이트)
    const fire = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mat(0x8a8d94));
      st.castShadow = true;
      st.position.set(Math.cos(i / 8 * Math.PI * 2) * 1.05, 0.2, Math.sin(i / 8 * Math.PI * 2) * 1.05);
      fire.add(st);
    }
    const log1 = cyl(0.12, 0.12, 1.1, 0x6b4a2a); log1.rotation.z = Math.PI / 2; log1.position.y = 0.15;
    const log2 = log1.clone(); log2.rotation.y = Math.PI / 2;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 8), new THREE.MeshBasicMaterial({ color: 0xff8c2a }));
    flame.position.y = 0.75;
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 8), new THREE.MeshBasicMaterial({ color: 0xffd94d }));
    flame2.position.y = 0.85;
    const fireLight = new THREE.PointLight(0xff9040, 5, 10, 1);
    fireLight.position.y = 1.2;
    fire.add(log1, log2, flame, flame2, fireLight);
    fire.position.set(0, 0, 12.5);
    scene.add(fire);
    // 꽃 + 나무 표지판
    [[-3.4, 10.5], [3.8, 15], [-5, 15.5]].forEach(f => {
      const stem = cyl(0.04, 0.04, 0.4, 0x3f9d3f, 6); stem.position.set(f[0], 0.2, f[1]);
      const bloom = sph(0.16, 0xf07fb0, 8); bloom.position.set(f[0], 0.45, f[1]);
      scene.add(stem, bloom);
    });
    const signPost = cyl(0.09, 0.09, 1.1, 0x8a5a2a); signPost.position.set(4.6, 0.55, 11);
    const signBoard = box(1.3, 0.7, 0.12, 0xa8743a); signBoard.position.set(4.6, 1.25, 11); signBoard.rotation.y = -0.4;
    scene.add(signPost, signBoard);

    // 히어로 (라운드 옐로 바디 + 빨간 스카프 + 파란 검 + 궤도 수리검)
    const hero = new THREE.Group();
    const legL = cyl(0.2, 0.24, 0.55, 0xffc93c); legL.position.set(-0.28, 0.28, 0);
    const legR = legL.clone(); legR.position.x = 0.28;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.55, 6, 14), mat(0xffc93c));
    body.castShadow = true; body.position.y = 1.05;
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), mat(0xffc93c));
    armL.castShadow = true; armL.position.set(-0.74, 1.1, 0); armL.rotation.z = 0.25;
    const armR = armL.clone(); armR.position.x = 0.74; armR.rotation.z = -0.25;
    const head = sph(0.6, 0xffc93c); head.position.y = 2.12;
    const scarf = cyl(0.42, 0.46, 0.26, 0xe23b3b, 14); scarf.position.y = 1.62;
    const scarfTail = box(0.3, 0.8, 0.07, 0xe23b3b); scarfTail.position.set(0.1, 1.25, 0.5); scarfTail.rotation.x = 0.35;
    const sword = new THREE.Group();
    const blade = box(0.13, 1.05, 0.06, 0x6ab8f5); blade.position.y = 0.75;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 4), mat(0x6ab8f5));
    tip.castShadow = true; tip.position.y = 1.42;
    const guard = box(0.44, 0.09, 0.14, 0xd8a832); guard.position.y = 0.2;
    const grip = box(0.11, 0.34, 0.11, 0x6b4a2a);
    sword.add(blade, tip, guard, grip);
    sword.position.set(0.95, 1.25, 0.05); sword.rotation.z = -0.4;
    hero.add(legL, legR, body, armL, armR, head, scarf, scarfTail, sword);
    hero.position.set(0, 0, 6);
    scene.add(hero);
    const swords = new THREE.Group();          // 궤도 수리검 2개
    for (let k = 0; k < 2; k++) {
      const sh = new THREE.Group();
      const hub = cyl(0.13, 0.13, 0.08, 0x2a2140, 10);
      sh.add(hub);
      for (let b = 0; b < 4; b++) {
        const bl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 4), mat(0x8a5fe0));
        bl.castShadow = true;
        const a = b * Math.PI / 2;
        bl.position.set(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32);
        bl.rotation.z = -Math.PI / 2;
        bl.rotation.y = -a;
        sh.add(bl);
      }
      sh.position.set(Math.cos(k * Math.PI) * 1.6, 0, Math.sin(k * Math.PI) * 1.6);
      swords.add(sh);
    }
    swords.position.y = 1.1;
    hero.add(swords);

    const mobGroup = new THREE.Group(); scene.add(mobGroup);
    const coinGroup = new THREE.Group(); scene.add(coinGroup);

    groundRaycaster(cv, cam, p => {
      this.target.set(THREE.MathUtils.clamp(p.x, -10, 10), 0, THREE.MathUtils.clamp(p.z, -18, 18));
    });

    this.three = { renderer, scene, cam, hero, swords, mobGroup, coinGroup, flame, flame2, fireLight };
  },

  /* 몬스터: 보라 딱정벌레 / 버섯돌이(분홍·파랑) / 박쥐 */
  makeBeetle() {
    const g = new THREE.Group();
    const shell = sph(0.62, 0x7a4fd0); shell.position.set(0, 0.55, 0.15); shell.scale.set(1, 0.8, 1.15);
    const s1 = box(1.02, 0.07, 0.16, 0x4a2f8a); s1.position.set(0, 0.98, 0.05);
    const s2 = s1.clone(); s2.position.z = 0.42;
    const hd = sph(0.34, 0x5a3aa8); hd.position.set(0, 0.42, -0.55);
    const eyeL = sph(0.09, 0xffffff, 6); eyeL.position.set(-0.13, 0.52, -0.8);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.13;
    g.add(shell, s1, s2, hd, eyeL, eyeR);
    const legs = [];
    for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 3; i++) {
      const leg = cyl(0.05, 0.05, 0.6, 0x2a1a45, 6);
      leg.position.set(s * 0.58, 0.3, -0.3 + i * 0.35);
      leg.rotation.z = s * 1.1;
      g.add(leg); legs.push(leg);
    }
    g.userData.anim = (t, m) => legs.forEach((leg, i) =>
      leg.rotation.x = Math.sin(t * 10 + (m ? m.wob : 0) + i) * 0.3);
    return g;
  },
  makeMush(capColor) {
    const g = new THREE.Group();
    const bd = cyl(0.34, 0.42, 0.55, 0xf5e3c8, 14); bd.position.y = 0.32;
    const cap = sph(0.62, capColor); cap.position.y = 0.85; cap.scale.set(1, 0.62, 1);
    const spots = [];
    [[0.3, 1.02, 0.3], [-0.35, 0.98, 0.1], [0.05, 1.06, -0.35]].forEach(p => {
      const sp = sph(0.1, 0xffffff, 6); sp.position.set(p[0], p[1], p[2]); spots.push(sp);
    });
    const eyeL = box(0.09, 0.16, 0.03, 0x3a2a20); eyeL.position.set(-0.14, 0.42, -0.4); eyeL.rotation.z = 0.3;
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14; eyeR.rotation.z = -0.3;
    g.add(bd, cap, eyeL, eyeR, ...spots);
    g.userData.anim = (t, m) => { g.scale.y = 1 + Math.sin(t * 6 + (m ? m.wob : 0)) * 0.07; };
    return g;
  },
  makeBat() {
    const g = new THREE.Group();
    const bd = sph(0.4, 0x2a3560); bd.position.y = 1.3;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 6), mat(0x2a3560));
    earL.castShadow = true; earL.position.set(-0.18, 1.72, 0);
    const earR = earL.clone(); earR.position.x = 0.18;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0x4ae0e6 }));
    eyeL.position.set(-0.14, 1.35, -0.34);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14;
    const wingL = box(0.78, 0.05, 0.44, 0x8a5fe0);
    wingL.geometry.translate(-0.42, 0, 0); wingL.position.set(-0.3, 1.35, 0);
    const wingR = box(0.78, 0.05, 0.44, 0x8a5fe0);
    wingR.geometry.translate(0.42, 0, 0); wingR.position.set(0.3, 1.35, 0);
    g.add(bd, earL, earR, eyeL, eyeR, wingL, wingR);
    g.userData.anim = (t, m) => {
      wingL.rotation.z = Math.sin(t * 16) * 0.55;
      wingR.rotation.z = -Math.sin(t * 16) * 0.55;
      g.position.y = Math.sin(t * 4 + (m ? m.wob : 0)) * 0.18;
    };
    return g;
  },
  makeMob() {
    const r = Math.random();
    if (r < 0.5) return this.makeBeetle();
    if (r < 0.8) return this.makeMush(Math.random() < 0.5 ? 0xf07fb0 : 0x5a9df0);
    return this.makeBat();
  },
  /* 보스: 아누비스풍 골드-블랙 가디언 */
  makeBoss() {
    const g = new THREE.Group();
    const skirt = cyl(0.7, 1.05, 1.3, 0x26262e); skirt.position.y = 0.65;
    const trim = cyl(1.06, 1.08, 0.18, 0xd8a832); trim.position.y = 0.12;
    const torso = box(1.5, 1.5, 0.85, 0x26262e); torso.position.y = 1.9;
    const chest = box(1.54, 0.4, 0.9, 0xd8a832); chest.position.y = 2.35;
    const belt = box(1.54, 0.22, 0.9, 0xd8a832); belt.position.y = 1.25;
    const shL = box(0.6, 0.35, 0.9, 0xd8a832); shL.position.set(-0.95, 2.55, 0);
    const shR = shL.clone(); shR.position.x = 0.95;
    const armL = box(0.34, 1.2, 0.34, 0x26262e); armL.position.set(-1.0, 1.75, 0);
    const armR = armL.clone(); armR.position.x = 1.0;
    const head = box(0.85, 0.9, 0.85, 0x1c1c24); head.position.y = 3.2;
    const snout = box(0.34, 0.3, 0.5, 0x1c1c24); snout.position.set(0, 3.05, -0.6);
    const earL2 = box(0.22, 1.0, 0.14, 0xd8a832); earL2.position.set(-0.3, 4.0, 0); earL2.rotation.z = 0.15;
    const earR2 = earL2.clone(); earR2.position.x = 0.3; earR2.rotation.z = -0.15;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x4ae0e6 });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.03), eyeMat);
    eyeL.position.set(-0.2, 3.3, -0.44);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.2;
    const staff = new THREE.Group();
    const pole = cyl(0.07, 0.07, 3.6, 0xd8a832); pole.position.y = 1.8;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.07, 8, 16), mat(0xd8a832));
    ring.castShadow = true; ring.position.y = 3.7;
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), eyeMat);
    gem.position.y = 3.7;
    staff.add(pole, ring, gem);
    staff.position.set(1.35, 0, 0);
    g.add(skirt, trim, torso, chest, belt, shL, shR, armL, armR, head, snout, earL2, earR2, eyeL, eyeR, staff);
    g.scale.setScalar(1.15);
    g.userData.anim = t => {
      staff.position.y = Math.sin(t * 3) * 0.1;
      g.rotation.z = Math.sin(t * 2) * 0.02;
    };
    return g;
  },

  splash() {
    const el = document.createElement("div"); el.className = "xsplash";
    el.innerHTML = '<div class="xlogo"><b>XP</b><i>HERO</i></div><div class="xload"><i></i><span>100%</span></div>';
    $("app-xp").appendChild(el);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => { el.remove(); this.notice(); }, 420); }, 1300);
  },
  notice() {
    if (this._noticed) return; this._noticed = true;
    const o = document.createElement("div"); o.className = "ovl";
    o.innerHTML = '<div class="xnotice"><div class="nh">◆ 공지사항 ◆<button class="nx">✕</button></div><img class="nimg" src="assets/ui/xp_banner.png" alt="새로운 영웅의 등장"><div class="nbody"><b>정기 업데이트 안내</b><br>1. 버전 : 25.2.0 (데모)</div></div>';
    o.querySelector(".nx").onclick = () => o.remove();
    $("app-xp").appendChild(o);
  },

  ensureMobs() {
    const n = 6 + Math.min(this.st.stage, 4);
    while (this.mobs.filter(m => m.alive).length < n) {
      const hp = 20 + this.st.stage * 8;
      const mesh = this.makeMob();
      const x = (Math.random() - 0.5) * 18;
      const z = Math.random() < 0.5 ? -14 + Math.random() * 8 : 8 + Math.random() * 8;
      mesh.position.set(x, 0, z);
      this.three.mobGroup.add(mesh);
      this.mobs.push({ mesh, hp, maxHp: hp, alive: true, wob: Math.random() * 7 });
    }
  },
  spawnBoss() {
    const hp = 150 + this.st.stage * 80;
    const mesh = this.makeBoss();
    mesh.position.set(0, 0, -12);
    this.three.mobGroup.add(mesh);
    this.boss = { mesh, hp, maxHp: hp, alive: true };
    $("xp-bossbar").style.display = "block";
    TD.track("quest_complete", { stage: this.st.stage, quest: "거미 처치" });
    toast("👑 보스 거미 출현!");
  },
  bossDown() {
    const first = !this.st.cleared[this.st.stage];
    TD.track("boss_kill", { action: first ? "first_win" : "win", type: this.st.stage, stage: this.st.stage });
    if (first) this.st.cleared[this.st.stage] = 1;
    TD.track("stage_clear", { stage: this.st.stage });
    this.st.gold += 60 + this.st.stage * 20; this.st.gem += 8;
    this.gainXp(40 + this.st.stage * 10);
    toast("🏆 Stage " + this.st.stage + " 클리어!");
    $("xp-bossbar").style.display = "none";
    this.st.stage++; this.kills = 0; this.save(); this.ensureMobs(); this.hud();
  },
  mobDown(m) {
    m.alive = false; m.dieT = 0; this.kills++;
    for (let i = 0; i < 4; i++) {
      const c = cyl(0.28, 0.28, 0.1, 0xf0a825, 12);
      c.rotation.x = Math.PI / 2;
      c.position.copy(m.mesh.position).setY(0.5);
      this.three.coinGroup.add(c);
      this.coins.push({ mesh: c, vx: (Math.random() - 0.5) * 0.25, vz: (Math.random() - 0.5) * 0.25, t: 0 });
    }
    this.gainXp(6 + this.st.stage * 2);
    if (this.kills >= this.questN && !this.boss) this.spawnBoss();
    this.hud();
  },
  gainXp(x) {
    this.st.xp += x;
    const need = this.st.lv * 40;
    if (this.st.xp >= need) {
      this.st.xp -= need; this.st.lv++; this.st.atk += 3;
      TD.track("level_up", { level: this.st.lv });
      toast("⬆️ 레벨 업! Lv." + this.st.lv);
    }
    this.hud();
  },
  upgrade() {
    if (this.st.gold < this.st.upCost) { toast("골드가 부족합니다"); return; }
    this.st.gold -= this.st.upCost; this.st.atk += 6;
    TD.track("weapon_upgrade", { atk: this.st.atk, cost: this.st.upCost });
    this.st.upCost = Math.floor(this.st.upCost * 1.5); this.save(); this.hud();
    toast("⚔️ 공격력 +6 (현재 " + this.st.atk + ")");
  },
  summon() {
    if (this.st.gem < 5) { toast("젬이 부족합니다"); return; }
    this.st.gem -= 5; const add = 3 + Math.floor(Math.random() * 10); this.st.atk += add;
    TD.track("weapon_summon", { atk_gain: add });
    this.save(); this.hud(); toast("⚒️ 무기 소환! 공격력 +" + add);
  },
  info() { toast("🗡️ 현재 공격력: " + this.st.atk + " · 스테이지 " + this.st.stage); },
  showPack() { Engage.showOffer("special_package", "sunpack", "초특가 패키지", 3.99, "🔫", "-", { img: "assets/ui/xp_gun_art.png", lines: "태양권총 EX 즉시 지급!" }); },
  adReward() { this.st.gold += 300; this.save(); this.hud(); },
  grant(sku) { this.st.gold += 500; this.st.gem += 20; this.st.atk += 10; this.save(); this.hud(); },

  hud() {
    $("xp-lv").textContent = this.st.lv;
    const need = this.st.lv * 40;
    $("xp-xpfill").style.width = Math.min(this.st.xp / need * 100, 100) + "%";
    $("xp-xptxt").textContent = fmt(this.st.xp) + "/" + fmt(need);
    $("xp-gold").textContent = fmt(this.st.gold);
    $("xp-gem").textContent = fmt(this.st.gem);
    const k = Math.min(this.kills, this.questN);
    $("xp-qfill").style.width = k / this.questN * 100 + "%";
    $("xp-qtxt").textContent = k + "/" + this.questN;
    $("xp-bag").textContent = "가방 (" + this.st.bag + "/980)";
    $("xp-upc").textContent = fmt(this.st.upCost);
  },

  loop() {
    if (!this.run) return;
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min((now - this._prev) / 1000, 0.05);
    this._prev = now; this._t += dt;
    const T = this.three, hero = T.hero, hp = hero.position;

    // 이동
    const d = _v.set(this.target.x - hp.x, 0, this.target.z - hp.z);
    const dist = d.length();
    if (dist > 0.25) {
      d.normalize();
      hp.x += d.x * 5.2 * dt; hp.z += d.z * 5.2 * dt;
      hero.rotation.y = Math.atan2(d.x, d.z) + Math.PI;
    }
    hero.position.y = Math.abs(Math.sin(this._t * 8)) * 0.08;
    T.swords.rotation.y = this._t * 3.4;
    T.swords.children.forEach(c => c.rotation.y = this._t * 10);
    if (T.flame) {
      const fs = 1 + Math.sin(this._t * 14) * 0.12;
      T.flame.scale.set(fs, 1 + Math.sin(this._t * 17) * 0.18, fs);
      T.fireLight.intensity = 4 + Math.sin(this._t * 23) * 1.5;
    }

    // 몹
    this.mobs = this.mobs.filter(m => {
      if (!m.alive) {
        m.dieT += dt;
        m.mesh.scale.setScalar(Math.max(1 - m.dieT * 4, 0.01) * (m.baseScale || 1));
        if (m.dieT > 0.3) { T.mobGroup.remove(m.mesh); return false; }
        return true;
      }
      const md = _v.set(hp.x - m.mesh.position.x, 0, hp.z - m.mesh.position.z);
      const mdist = md.length();
      if (mdist > 1.6) {
        md.normalize();
        m.mesh.position.x += md.x * 1.1 * dt;
        m.mesh.position.z += md.z * 1.1 * dt;
        m.mesh.rotation.y = Math.atan2(md.x, md.z);
      }
      if (m.mesh.userData.anim) m.mesh.userData.anim(this._t, m);
      return true;
    });

    // 자동 공격 틱 (0.4초)
    this._acc += dt;
    if (this._acc >= 0.4) {
      this._acc = 0;
      this.mobs.forEach(m => {
        if (m.alive && m.mesh.position.distanceTo(hp) < 3.4) {
          m.hp -= this.st.atk;
          floatText($("app-xp"), T.cam, m.mesh.position.clone().setY(1.4), this.st.atk, "");
          if (m.hp <= 0) this.mobDown(m);
        }
      });
      if (this.boss && this.boss.alive && this.boss.mesh.position.distanceTo(hp) < 4.6) {
        this.boss.hp -= this.st.atk;
        floatText($("app-xp"), T.cam, this.boss.mesh.position.clone().setY(3), this.st.atk, "big");
        $("xp-bossfill").style.width = Math.max(this.boss.hp / this.boss.maxHp * 100, 0) + "%";
        if (this.boss.hp <= 0) {
          this.boss.alive = false;
          T.mobGroup.remove(this.boss.mesh);
          this.boss = null;
          this.bossDown();
        }
      }
    }
    // 보스 이동
    if (this.boss && this.boss.alive) {
      const b = this.boss.mesh.position;
      const bd = _v.set(hp.x - b.x, 0, hp.z - b.z);
      const bdist = bd.length();
      if (bdist > 3) {
        bd.normalize();
        b.x += bd.x * 0.9 * dt; b.z += bd.z * 0.9 * dt;
        this.boss.mesh.rotation.y = Math.atan2(bd.x, bd.z);
      }
      if (this.boss.mesh.userData.anim) this.boss.mesh.userData.anim(this._t);
    }

    // 코인
    this.coins = this.coins.filter(cn => {
      cn.t += dt;
      const cp = cn.mesh.position;
      cn.mesh.rotation.z += dt * 6;
      if (cn.t < 0.3) { cp.x += cn.vx; cp.z += cn.vz; }
      else {
        const cd = _v.set(hp.x - cp.x, 1 - cp.y, hp.z - cp.z);
        const l = cd.length();
        if (l < 0.6) {
          T.coinGroup.remove(cn.mesh);
          this.st.gold += 2;
          this.st.bag = Math.min(this.st.bag + 1, 980);
          this.hud();
          return false;
        }
        cd.normalize();
        cp.x += cd.x * 10 * dt; cp.y += cd.y * 10 * dt; cp.z += cd.z * 10 * dt;
      }
      return true;
    });

    // 카메라 팔로우
    T.cam.position.lerp(_v.set(hp.x * 0.6, 15.2, hp.z + 10.6), 0.08);
    T.cam.lookAt(hp.x * 0.6, 0, hp.z - 1.5);
    T.renderer.render(T.scene, T.cam);
  }
};

/* ==================================================================
   BULLDOZER MASTER (3D)
================================================================== */
window.BD = {
  run: false, three: null,
  st: JSON.parse(localStorage.getItem("bd_state") || "null") ||
    { stage: 1, cash: 0, totalCash: 0, gear: 300, gem: 31, power: 2, cap: 31, upCost: 50, capCost: 120, compUp: 0, questDone: false },
  blocks: [], cargo: [], boost: 0, _grid: 0, _t: 0, _acc: 0, _wacc: 0,
  target: new THREE.Vector3(0, 0, 8),
  // [이름, 색, 판매가, 기본HP, 확률, 너깃색(없으면 null)]
  TYPES: [
    ["흙", 0xc9a86a, 5, 10, 0.30, null],
    ["돌", 0x9aa86a, 12, 16, 0.28, null],
    ["은", 0xc9ccd4, 20, 22, 0.20, 0xffffff],
    ["금", 0xe8c04a, 60, 30, 0.15, 0xfff2b0],
    ["에메랄드", 0x4ad08a, 120, 40, 0.07, 0xb0ffd8]
  ],
  save() { localStorage.setItem("bd_state", JSON.stringify(this.st)); },

  enter() {
    if (!this.three) this.init3d();
    TD.track("app_open", { game: "bulldozer" });
    this.splash();
    if (this._grid !== this.st.stage) this.genGrid();
    this.run = true;
    this._prev = performance.now();
    this.loop();
    this.hud();
  },
  leave() { this.run = false; TD.track("session_end", { game: "bulldozer" }); this.save(); },

  splash() {
    const el = document.createElement("div"); el.className = "bsplash";
    el.innerHTML = '<div class="sclogo">SUPERCENT</div>';
    $("app-bd").appendChild(el);
    setTimeout(() => { el.innerHTML = '<div class="sctip"><p>절대로 포기하지 말아요!</p><div class="tbar"><i></i></div></div>'; }, 900);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 420); }, 1900);
  },

  init3d() {
    const cv = $("cv-bd");
    const renderer = makeRenderer(cv);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9a7754);
    scene.fog = new THREE.Fog(0x9a7754, 34, 62);
    const cam = new THREE.PerspectiveCamera(48, W / H, 0.1, 120);
    makeLights(scene, 26);

    // 지형: 흙 + 도로
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 80),
      new THREE.MeshLambertMaterial({ map: checkerTexture("#8a6b48", "#846542", 10) }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const road = new THREE.Mesh(new THREE.BoxGeometry(40, 0.06, 7), mat(0x6a6d72));
    road.position.set(0, 0.03, 15); road.receiveShadow = true;
    scene.add(road);
    for (let i = 0; i < 8; i++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.07, 0.3), mat(0xf0e8d0));
      dash.position.set(-15 + i * 4.4, 0.05, 15);
      scene.add(dash);
    }

    // 트럭 (판매존)
    const truck = new THREE.Group();
    const cab = box(2.2, 2.0, 2.4, 0x3a5ac0); cab.position.set(-2.6, 1.1, 0);
    const win = box(2.24, 0.7, 1.6, 0xa8d8f0); win.position.set(-2.6, 1.75, 0);
    const bed = box(4.4, 0.5, 2.6, 0x8a8d94); bed.position.set(0.9, 0.75, 0);
    const railL = box(4.4, 0.7, 0.14, 0x74777e); railL.position.set(0.9, 1.3, 1.25);
    const railR = railL.clone(); railR.position.z = -1.25;
    truck.add(cab, win, bed, railL, railR);
    [[-2.6, 1.1], [-0.2, 1.1], [2.4, 1.1], [-2.6, -1.1], [-0.2, -1.1], [2.4, -1.1]].forEach(p => {
      const wh = cyl(0.55, 0.55, 0.4, 0x2c2e33, 14);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(p[0], 0.55, p[1]);
      truck.add(wh);
    });
    truck.position.set(-4, 0, 15);
    scene.add(truck);
    // 판매 간판
    const sign = new THREE.Group();
    const pole = cyl(0.09, 0.09, 2.4, 0x6b4a2a); pole.position.y = 1.2;
    const bb = box(2.6, 1.2, 0.14, 0xf0ecdf); bb.position.y = 2.7;
    sign.add(pole, bb);
    sign.position.set(1.5, 0, 12.4);
    scene.add(sign);
    // 주유기 + 기름통 데코
    const pump = box(0.9, 1.9, 0.7, 0xb8bcc4); pump.position.set(8.5, 0.95, 12.6);
    scene.add(pump);
    for (let i = 0; i < 4; i++) {
      const can = box(0.45, 0.6, 0.45, 0xc05a2a);
      can.position.set(7.4 + (i % 2) * 0.6, 0.3, 13.6 + Math.floor(i / 2) * 0.6);
      scene.add(can);
    }

    // 불도저
    const dozer = new THREE.Group();
    const chassis = box(2.0, 0.7, 2.7, 0xe0862c); chassis.position.y = 0.8;
    const hood = box(1.7, 0.55, 1.1, 0xf0a825); hood.position.set(0, 1.35, -0.55);
    const cabb = box(1.5, 1.1, 1.2, 0xe0862c); cabb.position.set(0, 1.75, 0.55);
    const glass = box(1.3, 0.7, 1.0, 0xa8d8f0); glass.position.set(0, 1.85, 0.55);
    const pipe = cyl(0.09, 0.09, 0.7, 0x4a4a4a); pipe.position.set(0.6, 1.9, -0.7);
    dozer.add(chassis, hood, cabb, glass, pipe);
    // 블레이드
    const blade = new THREE.Group();
    const shovel = box(2.9, 1.0, 0.28, 0xd0d3da); shovel.position.set(0, 0.62, 0); shovel.rotation.x = -0.22;
    const teeth = box(2.9, 0.18, 0.34, 0x8a8d94); teeth.position.set(0, 0.14, 0.04);
    blade.add(shovel, teeth);
    blade.position.set(0, 0, -1.85);
    dozer.add(blade);
    [[-1.05, -0.85], [-1.05, 0.85], [1.05, -0.85], [1.05, 0.85]].forEach(p => {
      const wh = cyl(0.5, 0.5, 0.5, 0x33353a, 14);
      wh.rotation.z = Math.PI / 2;
      wh.position.set(p[0], 0.5, p[1]);
      dozer.add(wh);
    });
    const cargoStack = new THREE.Group();
    cargoStack.position.set(0, 1.15, -1.7);
    dozer.add(cargoStack);
    dozer.position.set(0, 0, 8);
    scene.add(dozer);

    // 일꾼
    const worker = new THREE.Group();
    const wb = box(0.7, 0.9, 0.45, 0x4a5aa8); wb.position.y = 0.75;
    const wh2 = sph(0.34, 0xe8b88a); wh2.position.y = 1.5;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf0c040));
    helmet.position.y = 1.58; helmet.castShadow = true;
    const pick = new THREE.Group();
    const ph = cyl(0.05, 0.05, 1.1, 0x8a5a2a); ph.rotation.z = Math.PI / 2; ph.position.x = 0.55;
    const pb = box(0.5, 0.12, 0.12, 0x6a6d72); pb.position.x = 1.1;
    pick.add(ph, pb);
    pick.position.set(0.35, 1.15, 0);
    worker.add(wb, wh2, helmet, pick);
    worker.userData.pick = pick;
    worker.position.set(-5, 0, -3);
    scene.add(worker);

    const blockGroup = new THREE.Group(); scene.add(blockGroup);

    // 판매존 화살표
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), mat(0xffffff));
    arrow.rotation.x = Math.PI;
    arrow.visible = false;
    scene.add(arrow);

    groundRaycaster(cv, cam, p => {
      this.target.set(THREE.MathUtils.clamp(p.x, -11, 11), 0, THREE.MathUtils.clamp(p.z, -18, 17));
    });

    this.three = { renderer, scene, cam, dozer, blade, cargoStack, truck, worker, blockGroup, arrow, workerTarget: null };
  },

  pickType() {
    let r = Math.random(), acc = 0;
    for (const t of this.TYPES) { acc += t[4]; if (r <= acc) return t; }
    return this.TYPES[0];
  },
  genGrid() {
    this._grid = this.st.stage;
    const G = this.three.blockGroup;
    while (G.children.length) G.remove(G.children[0]);
    this.blocks = [];
    const mult = 1 + (this.st.stage - 1) * 0.3;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) {
      const t = this.pickType();
      const hp = Math.round(t[3] * mult);
      const g = new THREE.Group();
      const cube = box(1.95, 1.5, 1.95, t[1]);
      cube.position.y = 0.75;
      g.add(cube);
      if (t[5]) for (let i = 0; i < 3; i++) {
        const n = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), mat(t[5]));
        n.position.set((Math.random() - 0.5) * 1.3, 1.55, (Math.random() - 0.5) * 1.3);
        n.castShadow = true;
        g.add(n);
      }
      g.position.set(-5.5 + c * 2.2, 0, -16 + r * 2.2);
      G.add(g);
      this.blocks.push({ mesh: g, cube, t, hp, maxHp: hp, alive: true });
    }
  },

  upPower() {
    if (this.st.cash < this.st.upCost) { toast("현금이 부족합니다"); return; }
    this.st.cash -= this.st.upCost; this.st.power += 1;
    TD.track("upgrade", { kind: "power", power: this.st.power, cost: this.st.upCost });
    this.st.upCost = Math.floor(this.st.upCost * 1.6); this.save(); this.hud();
    toast("🔩 채굴 파워 " + this.st.power);
  },
  upCompany() {
    if (this.st.cash < this.st.capCost) { toast("현금이 부족합니다 (필요: " + fmt(this.st.capCost) + ")"); return; }
    this.st.cash -= this.st.capCost; this.st.cap += 6; this.st.compUp++;
    TD.track("upgrade", { kind: "company", capacity: this.st.cap, cost: this.st.capCost });
    this.st.capCost = Math.floor(this.st.capCost * 1.7);
    if (this.st.compUp >= 2 && !this.st.questDone) {
      this.st.questDone = true; this.st.cash += 75;
      TD.track("quest_complete", { quest: "회사에서 업그레이드하기" });
      toast("✅ 퀘스트 완료! 💵75 지급");
    } else toast("🏢 회사 업그레이드 — 적재량 " + this.st.cap);
    this.save(); this.hud();
  },
  showPack() {
    Engage.showOffer("founder_package", "founderpack", "창업주 패키지", 11.99, "🚜", Engage.segment() || "-",
      { burst: "50%<br>OFF!", oldWon: 30000, lines: "강제 광고 없음!<br>광고 스킵 티켓 20장<br>영구 소장 하이브리드 도저!", img: "assets/ui/bd_pack_art.png" });
  },
  adReward() { this.boost = 30; toast("🔥 30초간 판매가 2배!"); },
  grant(sku) { this.st.cash += 500; this.st.gem += 20; this.save(); this.hud(); },

  stageClear() {
    TD.track("stage_clear", { game: "bulldozer", stage: this.st.stage });
    this.st.stage++; this.st.gear += 50; this.st.gem += 5;
    if (this.st.stage === 2) TD.track("zone_unlock", { zone: 2 });
    toast("⛰️ 스테이지 " + (this.st.stage - 1) + " 완료! 다음 광산으로");
    this.save(); this.genGrid(); this.hud();
  },
  crush(b, dmg, byWorker) {
    b.hp -= dmg;
    const ratio = Math.max(b.hp / b.maxHp, 0.15);
    b.mesh.scale.setScalar(0.55 + ratio * 0.45);
    b.cube.material = mat(b.t[1]);
    if (b.hp <= 0 && b.alive) {
      b.alive = false;
      this.three.blockGroup.remove(b.mesh);
      if (this.cargo.length < this.st.cap) {
        this.cargo.push({ v: b.t[2], color: b.t[1] });
        this.renderCargo();
        TD.track("ore_crush", { type: b.t[0], value: b.t[2], by: byWorker ? "worker" : "player" });
      }
      this.hud();
      if (this.blocks.every(x => !x.alive)) this.stageClear();
    }
  },
  renderCargo() {
    const S = this.three.cargoStack;
    while (S.children.length) S.remove(S.children[0]);
    this.cargo.slice(-9).forEach((it, i) => {
      const c = box(0.42, 0.42, 0.42, it.color);
      c.position.set((i % 3 - 1) * 0.5, Math.floor(i / 3) * 0.46, 0);
      S.add(c);
    });
  },

  hud() {
    $("bd-stage").textContent = this.st.stage;
    const total = this.blocks.length || 1, done = this.blocks.filter(b => !b.alive).length;
    const pct = Math.round(done / total * 100);
    $("bd-sfill").style.width = pct + "%"; $("bd-spct").textContent = pct + "%";
    $("bd-cash").textContent = fmt(this.st.cash);
    $("bd-gear").textContent = fmt(this.st.gear);
    $("bd-gem").textContent = fmt(this.st.gem);
    const q = Math.min(this.st.compUp, 2);
    $("bd-qfill").style.width = q / 2 * 100 + "%"; $("bd-qtxt").textContent = q + "/2";
    $("bd-cargopill").textContent = "카고 (" + this.cargo.length + "/" + this.st.cap + ")";
  },

  loop() {
    if (!this.run) return;
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min((now - this._prev) / 1000, 0.05);
    this._prev = now; this._t += dt;
    const T = this.three, dz = T.dozer, dp = dz.position;

    // 이동
    const d = _v.set(this.target.x - dp.x, 0, this.target.z - dp.z);
    const dist = d.length();
    if (dist > 0.3) {
      d.normalize();
      dp.x += d.x * 5.5 * dt; dp.z += d.z * 5.5 * dt;
      const want = Math.atan2(d.x, d.z);
      let diff = want - dz.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      dz.rotation.y += diff * Math.min(dt * 8, 1);
    }

    // 채굴 (블레이드 근접)
    this._acc += dt;
    if (this._acc >= 0.12) {
      this._acc = 0;
      this.blocks.forEach(b => {
        if (b.alive && this.cargo.length < this.st.cap &&
          b.mesh.position.distanceTo(dp) < 2.4) {
          this.crush(b, this.st.power, false);
        }
      });
    }

    // 일꾼
    const wk = T.worker;
    if (!T.workerTarget || !T.workerTarget.alive) {
      const alive = this.blocks.filter(b => b.alive);
      T.workerTarget = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
    }
    if (T.workerTarget) {
      const wt = T.workerTarget.mesh.position;
      const wd = _v.set(wt.x - wk.position.x, 0, wt.z - wk.position.z);
      const wl = wd.length();
      if (wl > 1.9) {
        wd.normalize();
        wk.position.x += wd.x * 1.4 * dt;
        wk.position.z += wd.z * 1.4 * dt;
        wk.rotation.y = Math.atan2(wd.x, wd.z);
        wk.userData.pick.rotation.z = 0;
      } else {
        wk.userData.pick.rotation.z = Math.sin(this._t * 8) * 0.9 - 0.4;
        this._wacc += dt;
        if (this._wacc >= 0.5) { this._wacc = 0; this.crush(T.workerTarget, 2, true); }
      }
    }

    // 판매
    if (dp.distanceTo(T.truck.position) < 4.2 && this.cargo.length > 0) {
      const multi = this.boost > 0 ? 2 : 1;
      const amount = this.cargo.reduce((a, b) => a + b.v, 0) * multi;
      this.st.cash += amount; this.st.totalCash += amount;
      TD.track("sell", { amount, count: this.cargo.length, boost: multi > 1, total_cash: this.st.totalCash });
      toast("💵 +$" + fmt(amount) + (multi > 1 ? " (2배!)" : ""));
      floatText($("app-bd"), T.cam, T.truck.position.clone().setY(3), "+$" + amount, "big");
      this.cargo = []; this.renderCargo(); this.save(); this.hud();
    }
    if (this.boost > 0) this.boost -= dt;

    // 판매존 안내 화살표
    if (this.cargo.length > 0 && dp.distanceTo(T.truck.position) > 8) {
      T.arrow.visible = true;
      const dir = _v.copy(T.truck.position).sub(dp).normalize();
      T.arrow.position.set(dp.x + dir.x * 3.4, 1.6 + Math.sin(this._t * 5) * 0.2, dp.z + dir.z * 3.4);
      T.arrow.lookAt(T.truck.position.x, 0, T.truck.position.z);
      T.arrow.rotateX(-Math.PI / 2);
    } else T.arrow.visible = false;

    // 카메라 팔로우
    T.cam.position.lerp(_v.set(dp.x * 0.5, 14.5, dp.z + 10), 0.08);
    T.cam.lookAt(dp.x * 0.5, 0, dp.z - 1);
    T.renderer.render(T.scene, T.cam);
  }
};
