/* ==================================================================
   Supercent Demo — 3D 게임 모듈 (Three.js)
   XP Hero: 탑다운 필드 · 무기 합성(3-merge) · 웨이브/보스 · 오프라인 보상
   Bulldozer Master: 광석 채굴 · 연료 · 일꾼 고용 · 카고 판매 · 업그레이드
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

/* 게임 내 메뉴 팝업 */
function gameMenu(appEl, title, bodyHTML) {
  const o = document.createElement("div");
  o.className = "ovl";
  o.innerHTML = '<div class="gmenu"><div class="mh">' + title +
    '<button class="mx">✕</button></div><div class="mbody">' + bodyHTML + '</div></div>';
  o.querySelector(".mx").onclick = () => o.remove();
  o.addEventListener("click", e => { if (e.target === o) o.remove(); });
  appEl.appendChild(o);
  return o;
}

/* 공용 재질/지오메트리 헬퍼 */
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
const TL = new THREE.TextureLoader();
const SPRTEX = {};
function spr(url, w, h) {
  if (!SPRTEX[url]) { const t = TL.load(url); t.colorSpace = THREE.SRGBColorSpace; SPRTEX[url] = t; }
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPRTEX[url], transparent: true }));
  m.scale.set(w, h || w, 1);
  return m;
}
function imgTexture(url, rx, ry) {
  const t = TL.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rx) t.repeat.set(rx, ry || rx);
  return t;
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

/* 파티클 버스트 (처치/파괴/판매 연출) */
function spawnBurst(host, scene, pos, color, n, spread) {
  for (let i = 0; i < (n || 6); i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat(color));
    m.position.copy(pos);
    m.userData.vel = new THREE.Vector3(
      (Math.random() - 0.5) * (spread || 4),
      2.5 + Math.random() * 2.5,
      (Math.random() - 0.5) * (spread || 4));
    m.userData.life = 0.65;
    scene.add(m);
    host.parts.push(m);
  }
}
function updateParts(host, scene, dt) {
  host.parts = host.parts.filter(m => {
    m.userData.life -= dt;
    if (m.userData.life <= 0) { scene.remove(m); return false; }
    m.userData.vel.y -= 10 * dt;
    m.position.addScaledVector(m.userData.vel, dt);
    m.rotation.x += dt * 6; m.rotation.z += dt * 5;
    m.scale.setScalar(Math.max(m.userData.life / 0.65, 0.05));
    return true;
  });
}

/* ==================================================================
   XP HERO (3D)
================================================================== */
/* 무기 품질: 같은 품질 3개 합성 → 상위 품질 1개 */
const QUAL = [null,
  ["노멀", 0x9aa0ad, "#9aa0ad", 4],
  ["파인", 0x6ec06e, "#6ec06e", 10],
  ["레어", 0x5a9df0, "#5a9df0", 24],
  ["에픽", 0x9a5fe0, "#9a5fe0", 55],
  ["레전더리", 0xf0a825, "#f0a825", 120],
  ["에인션트", 0xe0483c, "#e0483c", 260],
  ["미식", 0x4ae0e6, "#4ae0e6", 560]];

window.XP = {
  run: false, three: null, parts: [],
  st: null,
  mobs: [], coins: [], boss: null, kills: 0, questN: 15,
  target: new THREE.Vector3(0, 0, 6), _acc: 0, _t: 0,

  load() {
    const d = { stage: 1, lv: 1, xp: 0, gold: 375, gem: 55, upBonus: 0, upCost: 100,
      weapons: [1, 1], cleared: {}, bag: 0, lastSeen: 0 };
    const s = JSON.parse(localStorage.getItem("xp_state") || "null") || {};
    if (s.atk && !s.weapons) { s.upBonus = Math.max(s.atk - 12, 0); s.weapons = [1, 1]; delete s.atk; }
    this.st = Object.assign(d, s);
  },
  save() { localStorage.setItem("xp_state", JSON.stringify(this.st)); },
  getAtk() {
    return 6 + this.st.lv * 3 + this.st.upBonus +
      this.st.weapons.reduce((a, t) => a + QUAL[t][3], 0);
  },

  enter() {
    if (!this.st) this.load();
    if (!this.three) this.init3d();
    TD.track("app_open", { game: "xp_hero" });
    this.splash();
    this.buildOrbit();
    this.ensureMobs();
    this.heroMax = 100 + this.st.lv * 10;
    this.heroHp = this.heroMax;
    this.adRevives = 3;
    this.dead = false;
    this.invulnT = 0;
    this.coinAdT = 20; this.coinAdShow = 0;
    this.fxs = this.fxs || [];
    this.run = true;
    this._prev = performance.now();
    this.loop();
    this.hud();
    setTimeout(() => { this.offlineCheck(); this.stageTitle(); }, 2000);
  },
  leave() {
    this.run = false;
    this.st.lastSeen = Date.now();
    TD.track("session_end", { game: "xp_hero" });
    this.save();
  },

  /* ---------- 씬 구성 ---------- */
  themes: [
    ["assets/ui/tile_grass.png", 0x8fd06a],   // 초원
    ["assets/ui/tile_desert.png", 0xe8cc9a],  // 사막
    ["assets/ui/tile_snow.png", 0xdfe8f0]],   // 설원
  _themeTex: {},
  applyTheme() {
    const idx = (this.st.stage - 1) % 3;
    const t = this.themes[idx];
    if (!this._themeTex[idx]) this._themeTex[idx] = imgTexture(t[0], 6, 12);
    this.three.ground.material.map = this._themeTex[idx];
    this.three.ground.material.needsUpdate = true;
    this.three.scene.background = new THREE.Color(t[1]);
    this.three.scene.fog.color.set(t[1]);
  },

  init3d() {
    const cv = $("cv-xp");
    const renderer = makeRenderer(cv);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8fd06a);
    scene.fog = new THREE.Fog(0x8fd06a, 30, 60);
    const cam = new THREE.PerspectiveCamera(48, W / H, 0.1, 120);
    makeLights(scene, 24);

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

    // 데코: 나무·바위·상자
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

    // 캠프파이어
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
    // 꽃 + 표지판
    [[-3.4, 10.5], [3.8, 15], [-5, 15.5]].forEach(f => {
      const stem = cyl(0.04, 0.04, 0.4, 0x3f9d3f, 6); stem.position.set(f[0], 0.2, f[1]);
      const bloom = sph(0.16, 0xf07fb0, 8); bloom.position.set(f[0], 0.45, f[1]);
      scene.add(stem, bloom);
    });
    const signPost = cyl(0.09, 0.09, 1.1, 0x8a5a2a); signPost.position.set(4.6, 0.55, 11);
    const signBoard = box(1.3, 0.7, 0.12, 0xa8743a); signBoard.position.set(4.6, 1.25, 11); signBoard.rotation.y = -0.4;
    scene.add(signPost, signBoard);
    // NPC·대장간·데코 (디테일 시트 빌보드)
    const addSpr = (url, x, z, w, h, y) => {
      const sp = spr("assets/ui/" + url + ".png", w, h || w);
      sp.position.set(x, y !== undefined ? y : (h || w) / 2, z);
      scene.add(sp); return sp;
    };
    addSpr("sp_wizard", 3.4, 12.6, 2.2, 2.5);
    addSpr("sp_smith", -4.8, 10.8, 2.3, 2.0);
    addSpr("sp_furnace", -6.4, 9.6, 2.4, 3.0);
    addSpr("sp_anvil", -3.2, 12.3, 1.8, 1.6);
    addSpr("sp_chest", 5.4, 10.4, 2.2, 2.0);
    addSpr("sp_stump", -7.6, 5, 2.0, 1.7);
    addSpr("sp_crystal", 8.6, -3, 1.8, 2.0);
    addSpr("sp_barrel", 6.5, 13.2, 1.2, 1.3);
    addSpr("sp_lantern", -1.8, 9.4, 1.0, 1.8);
    addSpr("sp_fence", 1.8, 16.8, 2.5, 1.5);
    addSpr("sp_pine", -9.5, -7, 2.2, 2.8);
    addSpr("sp_pine", 10.5, 13, 1.9, 2.4);
    addSpr("sp_skull", 7.8, -14, 1.4, 1.2);
    addSpr("sp_mushdeco", -6.8, -9, 1.5, 1.4);

    // 히어로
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
    const swords = new THREE.Group();     // 궤도 무기 (인벤토리 반영)
    swords.position.y = 1.1;
    hero.add(swords);

    const mobGroup = new THREE.Group(); scene.add(mobGroup);
    const coinGroup = new THREE.Group(); scene.add(coinGroup);

    groundRaycaster(cv, cam, p => {
      this.target.set(THREE.MathUtils.clamp(p.x, -10, 10), 0, THREE.MathUtils.clamp(p.z, -18, 18));
    });

    this.three = { renderer, scene, cam, hero, swords, mobGroup, coinGroup, ground, flame, flame2, fireLight };
    this.applyTheme();
  },

  /* ---------- 궤도 무기 (인벤토리 → 3D) ---------- */
  makeOrbitSword(tier) {
    const g = new THREE.Group();
    const c = QUAL[tier][1];
    const blade = box(0.12, 0.05, 0.85, c); blade.position.z = -0.6;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), mat(c));
    tip.castShadow = true; tip.rotation.x = -Math.PI / 2; tip.position.z = -1.12;
    const guard = box(0.4, 0.07, 0.1, 0xd8a832); guard.position.z = -0.14;
    const grip = box(0.1, 0.07, 0.3, 0x6b4a2a);
    g.add(blade, tip, guard, grip);
    return g;
  },
  buildOrbit() {
    const S = this.three.swords;
    while (S.children.length) S.remove(S.children[0]);
    const ws = this.st.weapons.slice(0, 6);
    ws.forEach((tier, i) => {
      const sw = this.makeOrbitSword(tier);
      const a = i / ws.length * Math.PI * 2;
      sw.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7);
      sw.rotation.y = -a + Math.PI / 2;
      S.add(sw);
    });
  },

  /* ---------- 무기 인벤토리 / 3개 합성 ---------- */
  weaponMenu() {
    const o = gameMenu($("app-xp"), "⚔️ 무기 (3개 합성 → 상위 품질)", "");
    const body = o.querySelector(".mbody");
    const render = () => {
      let slots = "";
      for (let i = 0; i < 6; i++) {
        const t = this.st.weapons[i];
        slots += t
          ? '<div class="wslot" style="border-color:' + QUAL[t][2] + '"><img src="assets/ui/w' + t + '.png"><small style="color:' + QUAL[t][2] + '">' + QUAL[t][0] + '</small></div>'
          : '<div class="wslot empty">비어 있음</div>';
      }
      const canMerge = this.canMerge();
      body.innerHTML = '<div class="wgrid">' + slots + '</div>' +
        '<div class="mrow"><div class="mi">⚔️</div><div class="mt"><b>총 공격력 ' + this.getAtk() + '</b><small>무기 ' + this.st.weapons.length + '/6 · 같은 품질 3개 = 상위 1개</small></div>' +
        '<button id="wmerge" ' + (canMerge ? "" : "disabled") + '>합성</button></div>';
      body.querySelector("#wmerge").onclick = () => { this.mergeAll(); render(); };
    };
    render();
  },
  canMerge() {
    const cnt = {};
    this.st.weapons.forEach(t => cnt[t] = (cnt[t] || 0) + 1);
    return Object.values(cnt).some(c => c >= 3);
  },
  mergeAll() {
    let merged = 0;
    for (let tier = 1; tier < QUAL.length - 1; tier++) {
      for (;;) {
        const idx = this.st.weapons.map((t, i) => t === tier ? i : -1).filter(i => i >= 0);
        if (idx.length < 3) break;
        idx.slice(0, 3).reverse().forEach(i => this.st.weapons.splice(i, 1));
        this.st.weapons.push(tier + 1);
        merged++;
        TD.track("weapon_merge", { from_tier: QUAL[tier][0], to_tier: QUAL[tier + 1][0] });
      }
    }
    if (merged) {
      this.st.weapons.sort((a, b) => b - a);
      if (!this.q2Done) {
        this.q2Done = true; this.st.gem += 10;
        TD.track("quest_complete", { quest: "무기 합성 1회", reward: "gem10" });
        toast("✅ 퀘스트 완료! 💎10 지급");
      }
      this.buildOrbit(); this.save(); this.hud();
      toast("✨ 합성 완료! " + merged + "회");
    } else toast("같은 품질 3개가 필요합니다");
  },
  summon() {
    if (this.st.gem < 5) { toast("젬이 부족합니다"); return; }
    if (this.st.weapons.length >= 6) { toast("무기 슬롯이 가득! 합성으로 정리하세요"); this.weaponMenu(); return; }
    this.st.gem -= 5;
    const r = Math.random();
    const tier = r < 0.7 ? 1 : r < 0.95 ? 2 : 3;
    this.st.weapons.push(tier);
    this.st.weapons.sort((a, b) => b - a);
    TD.track("weapon_summon", { tier: QUAL[tier][0] });
    this.buildOrbit(); this.save(); this.hud();
    toast("⚒️ " + QUAL[tier][0] + " 무기 획득!");
  },

  themeNames: ["푸른 초원", "타오르는 사막", "얼어붙은 설원"],
  stageTitle() {
    const el = $("xp-stagetitle");
    el.querySelector("b").textContent = "스테이지 " + this.st.stage;
    el.querySelector("span").textContent = this.themeNames[(this.st.stage - 1) % 3];
    el.style.opacity = 1;
    setTimeout(() => el.style.opacity = 0, 1700);
  },
  spawnFx(url, pos, size, life) {
    const f = spr("assets/ui/" + url + ".png", size, size);
    f.position.copy(pos);
    this.three.scene.add(f);
    this.fxs.push({ s: f, life, max: life });
  },
  coinAdClick() {
    if (!this.coinAdShow) return;
    this._pendingCoinAd = this.coinAdAmt;
    this.coinAdShow = 0;
    $("xp-coinad").style.display = "none";
    Engage.playRewardAd("xp", "골드 " + fmt(this.coinAdAmt));
  },
  craftMenu() {
    const o = gameMenu($("app-xp"), "⚒️ 무기 제작",
      '<div style="text-align:center;padding:6px 0;">' +
      '<img src="assets/ui/sp_anvil.png" style="width:120px">' +
      '<div style="font-size:12px;color:#8a7454;margin:4px 0 12px;">젬 5로 무작위 품질 무기를 제작합니다 (노멀 70% · 파인 25% · 레어 5%)</div>' +
      '<div id="craftbtn" style="position:relative;display:inline-block;cursor:pointer;"><img src="assets/ui/btn_gem.png" style="width:150px;display:block;"><span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:20px;text-shadow:0 1px 3px #0007;">5</span></div></div>');
    o.querySelector("#craftbtn").onclick = () => { o.remove(); this.summon(); };
  },
  die() {
    if (this.dead) return;
    this.dead = true;
    TD.track("hero_death", { stage: this.st.stage, level: this.st.lv });
    const o = document.createElement("div");
    o.className = "defeat";
    o.innerHTML = '<img class="sw" src="assets/ui/ui_sword_stone.png">' +
      '<div class="ttl">패배</div><div class="ask">부활하시겠습니까?</div>' +
      '<div class="ring"><b id="xp-revcnt">10</b></div>' +
      '<div class="warn">포기하면 가방 아이템의 절반을 잃게 됩니다!</div>' +
      '<div class="btns">' +
      '<div class="b" id="xp-revad"><img src="assets/ui/btn_video.png"><span class="lb">무료 ' + this.adRevives + '/3</span></div>' +
      '<div class="b" id="xp-revgem"><img src="assets/ui/btn_gem.png"><span class="lb" style="color:#fff;text-shadow:0 1px 3px #0007;">30</span></div></div>' +
      '<div class="giveup">포기하기...</div>';
    $("app-xp").appendChild(o);
    let cnt = 10;
    const ring = o.querySelector(".ring");
    const tm = setInterval(() => {
      cnt--;
      o.querySelector("#xp-revcnt").textContent = Math.max(cnt, 0);
      ring.style.setProperty("--pct", (cnt * 10) + "%");
      if (cnt <= 0) { clearInterval(tm); this.giveUp(o); }
    }, 1000);
    o.querySelector("#xp-revad").onclick = () => {
      if (this.adRevives <= 0) { toast("무료 부활을 모두 사용했습니다"); return; }
      clearInterval(tm); this.adRevives--;
      this._pendingRevive = o;
      Engage.playRewardAd("xp", "부활");
    };
    o.querySelector("#xp-revgem").onclick = () => {
      if (this.st.gem < 30) { toast("젬이 부족합니다"); return; }
      clearInterval(tm); this.st.gem -= 30;
      this.revive("gem", o);
    };
    o.querySelector(".giveup").onclick = () => { clearInterval(tm); this.giveUp(o); };
  },
  revive(method, overlay) {
    TD.track("revive", { method, stage: this.st.stage });
    if (overlay) overlay.remove();
    this.heroHp = this.heroMax;
    this.dead = false;
    this.invulnT = 2.5;
    this.save(); this.hud();
    toast("✨ 부활! 2.5초 무적");
  },
  giveUp(overlay) {
    TD.track("give_up", { stage: this.st.stage, bag_lost: Math.ceil(this.st.bag / 2) });
    if (overlay) overlay.remove();
    this.st.bag = Math.floor(this.st.bag / 2);
    this.heroHp = this.heroMax;
    this.dead = false;
    this.invulnT = 2;
    this.three.hero.position.set(0, 0, 11);
    this.target.set(0, 0, 11);
    this.save(); this.hud();
    toast("🏕️ 캠프에서 재정비합니다");
  },

  /* ---------- 오프라인 보상 ---------- */
  offlineCheck() {
    if (!this.run || this._offlineDone) return;
    this._offlineDone = true;
    const gap = this.st.lastSeen ? (Date.now() - this.st.lastSeen) / 1000 : 0;
    if (gap < 60) return;
    const mins = Math.floor(Math.min(gap, 7200) / 60);
    const gold = mins * (10 + this.st.stage * 5);
    TD.track("offline_reward", { minutes: mins, gold });
    const o = gameMenu($("app-xp"), "💤 오프라인 보상",
      '<div style="text-align:center;padding:6px 0 12px;font-size:14px;">자리를 비운 <b>' + mins + '분</b> 동안<br>영웅이 몬스터를 사냥했습니다!<div style="font-size:30px;margin:10px 0;">🪙 ' + fmt(gold) + '</div></div>' +
      '<div class="mrow"><div class="mi">🎁</div><div class="mt"><b>보상 받기</b></div><button id="ofg">받기</button></div>' +
      '<div class="mrow"><div class="mi">📺</div><div class="mt"><b>광고 보고 2배 받기</b></div><button id="ofa">2배</button></div>');
    o.querySelector("#ofg").onclick = () => { this.st.gold += gold; this.save(); this.hud(); o.remove(); toast("🪙 +" + fmt(gold)); };
    o.querySelector("#ofa").onclick = () => {
      o.remove();
      this._pendingOffline = gold;
      Engage.playRewardAd("xp", "오프라인 보상 2배");
    };
  },

  /* ---------- 몬스터 ---------- */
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
    g.userData.color = 0x7a4fd0;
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
    g.userData.color = capColor;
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
    g.userData.color = 0x8a5fe0;
    g.userData.anim = (t, m) => {
      wingL.rotation.z = Math.sin(t * 16) * 0.55;
      wingR.rotation.z = -Math.sin(t * 16) * 0.55;
      g.position.y = Math.sin(t * 4 + (m ? m.wob : 0)) * 0.18;
    };
    return g;
  },
  makeMob() {
    const r = Math.random();
    let g;
    if (r < 0.5) g = this.makeBeetle();
    else if (r < 0.8) g = this.makeMush(Math.random() < 0.5 ? 0xf07fb0 : 0x5a9df0);
    else g = this.makeBat();
    const hbg = box(1.1, 0.12, 0.06, 0x1c1c24); hbg.castShadow = false; hbg.position.set(0, 1.95, 0);
    const hfill = box(1.04, 0.1, 0.08, 0xe0341f); hfill.castShadow = false; hfill.position.set(0, 1.95, 0);
    g.add(hbg, hfill);
    g.userData.hpFill = hfill;
    return g;
  },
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
    g.userData.color = 0xd8a832;
    g.userData.anim = t => {
      staff.position.y = Math.sin(t * 3) * 0.1;
      g.rotation.z = Math.sin(t * 2) * 0.02;
    };
    return g;
  },

  splash() {
    const el = document.createElement("div"); el.className = "xsplash";
    el.innerHTML = '<img src="assets/ui/logo_xphero.png" style="width:230px;margin-bottom:36px"><div class="xload"><i></i><span>100%</span></div>';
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
    $("xp-bossfill").style.width = "100%";
    TD.track("quest_complete", { stage: this.st.stage, quest: "몬스터 처치" });
    toast("👑 가디언 보스 출현!");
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
    this.st.stage++; this.kills = 0; this.save();
    this.applyTheme();
    this.stageTitle();
    this.ensureMobs(); this.hud();
  },
  mobDown(m) {
    m.alive = false; m.dieT = 0; this.kills++;
    spawnBurst(this, this.three.scene, m.mesh.position.clone().setY(0.7), m.mesh.userData.color, 7);
    const nCoin = 3 + (Math.random() < 0.25 ? 2 : 0);
    for (let i = 0; i < nCoin; i++) {
      const c = cyl(0.28, 0.28, 0.1, 0xf0a825, 12);
      c.rotation.x = Math.PI / 2;
      c.position.copy(m.mesh.position).setY(0.5);
      this.three.coinGroup.add(c);
      this.coins.push({ mesh: c, vx: (Math.random() - 0.5) * 0.25, vz: (Math.random() - 0.5) * 0.25, t: 0 });
    }
    this.gainXp(6 + this.st.stage * 2);
    if (this.kills >= this.questN && !this.boss) this.spawnBoss();
    setTimeout(() => { if (this.run) this.ensureMobs(); }, 2500);
    this.hud();
  },
  gainXp(x) {
    this.st.xp += x;
    const need = this.st.lv * 40;
    if (this.st.xp >= need) {
      this.st.xp -= need; this.st.lv++;
      this.heroMax = 100 + this.st.lv * 10;
      this.heroHp = this.heroMax;
      TD.track("level_up", { level: this.st.lv });
      if (this.three) this.spawnFx("fx_lvlup", this.three.hero.position.clone().setY(2.6), 2.4, 0.9);
      toast("⬆️ 레벨 업! Lv." + this.st.lv);
    }
    this.hud();
  },
  upgrade() {
    if (this.st.gold < this.st.upCost) { toast("골드가 부족합니다"); return; }
    this.st.gold -= this.st.upCost; this.st.upBonus += 6;
    TD.track("weapon_upgrade", { atk: this.getAtk(), cost: this.st.upCost });
    this.st.upCost = Math.floor(this.st.upCost * 1.5); this.save(); this.hud();
    toast("⚔️ 공격력 +6 (현재 " + this.getAtk() + ")");
  },
  showPack() { Engage.showOffer("special_package", "sunpack", "초특가 패키지", 3.99, "🔫", "-", { img: "assets/ui/xp_gun_art.png", lines: "태양권총 EX 즉시 지급!" }); },
  adReward() {
    if (this._pendingRevive) { const o = this._pendingRevive; this._pendingRevive = null; this.revive("ad", o); return; }
    if (this._pendingCoinAd) { this.st.gold += this._pendingCoinAd; toast("🪙 +" + fmt(this._pendingCoinAd)); this._pendingCoinAd = 0; }
    else if (this._pendingOffline) {
      const g = this._pendingOffline * 2; this._pendingOffline = 0;
      this.st.gold += g; toast("🪙 오프라인 보상 2배! +" + fmt(g));
    } else this.st.gold += 300;
    this.save(); this.hud();
  },
  grant(sku) { this.st.gold += 500; this.st.gem += 20; this.st.upBonus += 10; this.save(); this.hud(); },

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
    $("xp-q2fill").style.width = (this.q2Done ? 100 : 0) + "%";
    $("xp-q2txt").textContent = (this.q2Done ? 1 : 0) + "/1";
    $("xp-mbub").style.display = this.canMerge() ? "block" : "none";
  },

  loop() {
    if (!this.run) return;
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min((now - this._prev) / 1000, 0.05);
    this._prev = now; this._t += dt;
    const T = this.three, hero = T.hero, hp = hero.position;

    if (this.invulnT > 0) this.invulnT -= dt;
    if (!this.dead) this.heroHp = Math.min(this.heroMax, this.heroHp + dt * (hp.z > 9 ? 16 : 3));
    // 이펙트 스프라이트
    this.fxs = this.fxs.filter(f => {
      f.life -= dt;
      if (f.life <= 0) { T.scene.remove(f.s); return false; }
      f.s.material.opacity = f.life / f.max;
      f.s.scale.multiplyScalar(1 + dt * 1.2);
      return true;
    });
    // 히어로 라벨 (Lv + HP)
    const lbl = $("xp-herolabel");
    const pr = project(T.cam, _v.set(hp.x, 3.1, hp.z));
    lbl.style.left = pr.x + "px"; lbl.style.top = (pr.y - 20) + "px";
    lbl.querySelector("b").textContent = "Lv." + this.st.lv;
    lbl.querySelector(".hb i").style.width = (this.heroHp / this.heroMax * 100) + "%";
    // 코인더미 광고 오퍼 (주기 등장)
    if (this.coinAdShow > 0) {
      this.coinAdShow -= dt;
      $("xp-coinad-bar").style.width = (this.coinAdShow / 15 * 100) + "%";
      if (this.coinAdShow <= 0) $("xp-coinad").style.display = "none";
    } else {
      this.coinAdT -= dt;
      if (this.coinAdT <= 0) {
        this.coinAdT = 40; this.coinAdShow = 15;
        this.coinAdAmt = 200 + this.st.stage * 150 + this.st.lv * 20;
        $("xp-coinad-amt").textContent = fmt(this.coinAdAmt);
        $("xp-coinad").style.display = "block";
      }
    }
    if (this.dead) { T.renderer.render(T.scene, T.cam); return; }

    const d = _v.set(this.target.x - hp.x, 0, this.target.z - hp.z);
    const dist = d.length();
    if (dist > 0.25) {
      d.normalize();
      hp.x += d.x * 5.2 * dt; hp.z += d.z * 5.2 * dt;
      hero.rotation.y = Math.atan2(d.x, d.z) + Math.PI;
    }
    hero.position.y = Math.abs(Math.sin(this._t * 8)) * 0.08;
    T.swords.rotation.y = this._t * 3.4;
    if (T.flame) {
      const fs = 1 + Math.sin(this._t * 14) * 0.12;
      T.flame.scale.set(fs, 1 + Math.sin(this._t * 17) * 0.18, fs);
      T.fireLight.intensity = 4 + Math.sin(this._t * 23) * 1.5;
    }

    this.mobs = this.mobs.filter(m => {
      if (!m.alive) {
        m.dieT += dt;
        m.mesh.scale.setScalar(Math.max(1 - m.dieT * 4, 0.01));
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

    this._acc += dt;
    if (this._acc >= 0.4) {
      this._acc = 0;
      const atk = this.getAtk();
      let touching = 0;
      this.mobs.forEach(m => {
        if (!m.alive) return;
        const d2 = m.mesh.position.distanceTo(hp);
        if (d2 < 1.5) touching++;
        if (d2 < 3.4) {
          const crit = Math.random() < 0.2;
          const dmg = crit ? Math.round(atk * 2) : atk;
          m.hp -= dmg;
          const ratio = Math.max(m.hp / m.maxHp, 0);
          if (m.mesh.userData.hpFill) {
            m.mesh.userData.hpFill.scale.x = Math.max(ratio, 0.02);
            m.mesh.userData.hpFill.position.x = -(1 - ratio) * 0.52;
          }
          this.spawnFx("fx_slash", m.mesh.position.clone().setY(1.0), 1.6, 0.28);
          floatText($("app-xp"), T.cam, m.mesh.position.clone().setY(1.5), dmg, crit ? "crit" : "");
          if (m.hp <= 0) this.mobDown(m);
        }
      });
      if (this.boss && this.boss.alive && this.boss.mesh.position.distanceTo(hp) < 3.2) touching += 3;
      if (!this.dead && this.invulnT <= 0 && touching > 0) {
        this.heroHp -= 3 * touching;
        if (this.heroHp <= 0) { this.heroHp = 0; this.die(); }
      }
      if (this.boss && this.boss.alive && this.boss.mesh.position.distanceTo(hp) < 4.6) {
        this.boss.hp -= atk;
        floatText($("app-xp"), T.cam, this.boss.mesh.position.clone().setY(3), atk, "big");
        $("xp-bossfill").style.width = Math.max(this.boss.hp / this.boss.maxHp * 100, 0) + "%";
        if (this.boss.hp <= 0) {
          this.boss.alive = false;
          spawnBurst(this, T.scene, this.boss.mesh.position.clone().setY(2), 0xd8a832, 16, 6);
          T.mobGroup.remove(this.boss.mesh);
          this.boss = null;
          this.bossDown();
        }
      }
    }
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

    updateParts(this, T.scene, dt);
    T.cam.position.lerp(_v.set(hp.x * 0.6, 15.2, hp.z + 10.6), 0.08);
    T.cam.lookAt(hp.x * 0.6, 0, hp.z - 1.5);
    T.renderer.render(T.scene, T.cam);
  }
};

/* ==================================================================
   BULLDOZER MASTER (3D)
================================================================== */
window.BD = {
  run: false, three: null, parts: [],
  st: null,
  blocks: [], cargo: [], boost: 0, _grid: 0, _t: 0, _acc: 0,
  workerObjs: [],
  target: new THREE.Vector3(0, 0, 8),
  // [이름, 색, 판매가, 기본HP, 확률, 너깃색(없으면 null)]
  TYPES: [
    ["흙", 0xc9a86a, 5, 10, 0.30, null],
    ["돌", 0x9aa86a, 12, 16, 0.28, null],
    ["은", 0xc9ccd4, 20, 22, 0.20, 0xffffff],
    ["금", 0xe8c04a, 60, 30, 0.15, 0xfff2b0],
    ["에메랄드", 0x4ad08a, 120, 40, 0.07, 0xb0ffd8]
  ],
  load() {
    const d = { stage: 1, cash: 0, totalCash: 0, gear: 300, gem: 31, power: 2, cap: 31,
      upCost: 50, capCost: 120, spd: 1, spdCost: 80, fuelMax: 100, fuel: 100, fuelCost: 100,
      workers: 1, workerCost: 150, compUp: 0, questDone: false };
    this.st = Object.assign(d, JSON.parse(localStorage.getItem("bd_state") || "null") || {});
  },
  save() { localStorage.setItem("bd_state", JSON.stringify(this.st)); },

  enter() {
    if (!this.st) this.load();
    if (!this.three) this.init3d();
    TD.track("app_open", { game: "bulldozer" });
    this.splash();
    if (this._grid !== this.st.stage) this.genGrid();
    this.ensureWorkers();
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
    const sign = new THREE.Group();
    const pole = cyl(0.09, 0.09, 2.4, 0x6b4a2a); pole.position.y = 1.2;
    const bb = box(2.6, 1.2, 0.14, 0xf0ecdf); bb.position.y = 2.7;
    sign.add(pole, bb);
    sign.position.set(1.5, 0, 12.4);
    scene.add(sign);
    // 주유소 (OIL 펌프 + 충전 패드)
    const pump = new THREE.Group();
    const pbody = box(1.1, 2.1, 0.8, 0xb8bcc4); pbody.position.y = 1.05;
    const pface = box(0.8, 0.8, 0.1, 0x2c2e33); pface.position.set(0, 1.35, -0.42);
    const phose = cyl(0.06, 0.06, 1.2, 0x2c2e33, 8); phose.rotation.z = 0.7; phose.position.set(0.7, 1.0, 0);
    pump.add(pbody, pface, phose);
    pump.position.set(8.5, 0, 12.6);
    scene.add(pump);
    const fuelPad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.07, 22),
      new THREE.MeshLambertMaterial({ color: 0xf0a825, transparent: true, opacity: 0.35 }));
    fuelPad.position.set(8.5, 0.04, 12.6);
    scene.add(fuelPad);
    for (let i = 0; i < 4; i++) {
      const can = box(0.45, 0.6, 0.45, 0xc05a2a);
      can.position.set(6.9 + (i % 2) * 0.6, 0.3, 13.6 + Math.floor(i / 2) * 0.6);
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

    const blockGroup = new THREE.Group(); scene.add(blockGroup);
    const workerGroup = new THREE.Group(); scene.add(workerGroup);

    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), mat(0xffffff));
    arrow.rotation.x = Math.PI;
    arrow.visible = false;
    scene.add(arrow);

    groundRaycaster(cv, cam, p => {
      this.target.set(THREE.MathUtils.clamp(p.x, -11, 11), 0, THREE.MathUtils.clamp(p.z, -18, 17));
    });

    this.three = { renderer, scene, cam, dozer, blade, cargoStack, truck, pump, blockGroup, workerGroup, arrow };
  },

  makeWorker() {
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
    return worker;
  },
  ensureWorkers() {
    while (this.workerObjs.length < this.st.workers) {
      const g = this.makeWorker();
      g.position.set(-5 + this.workerObjs.length * 3, 0, -3 + this.workerObjs.length * 2);
      this.three.workerGroup.add(g);
      this.workerObjs.push({ mesh: g, target: null, wacc: 0 });
    }
  },

  ORE_TEX: { "흙": "ore_dirt", "돌": "ore_stone", "은": "ore_silver", "금": "ore_gold", "에메랄드": "ore_emerald" },
  _oreMats: {},
  oreMats(t) {
    if (!this._oreMats[t[0]]) {
      const top = new THREE.MeshLambertMaterial({ map: imgTexture("assets/ui/" + this.ORE_TEX[t[0]] + ".png") });
      const side = mat(t[1]);
      this._oreMats[t[0]] = [side, side, top, side, side, side];
    }
    return this._oreMats[t[0]];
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
      const cube = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.5, 1.95), this.oreMats(t));
      cube.castShadow = true;
      cube.position.y = 0.75;
      g.add(cube);
      g.position.set(-5.5 + c * 2.2, 0, -16 + r * 2.2);
      G.add(g);
      this.blocks.push({ mesh: g, cube, t, hp, maxHp: hp, alive: true });
    }
  },

  /* ---------- 업그레이드 메뉴 (경장비 / 회사) ---------- */
  equipMenu() {
    const o = gameMenu($("app-bd"), "🔩 경장비", "");
    const body = o.querySelector(".mbody");
    const render = () => {
      body.innerHTML =
        '<div class="mrow"><div class="mi"><img src="assets/ui/icon_drill.png"></div><div class="mt"><b>드릴 파워 Lv.' + this.st.power + '</b><small>블록 파괴 속도 증가</small></div><button id="m1">$' + fmt(this.st.upCost) + '</button></div>' +
        '<div class="mrow"><div class="mi"><img src="assets/ui/icon_speed.png"></div><div class="mt"><b>이동 속도 Lv.' + this.st.spd + '</b><small>불도저 이동 속도 +15%</small></div><button id="m2" ' + (this.st.spd >= 5 ? "disabled" : "") + '>$' + fmt(this.st.spdCost) + '</button></div>' +
        '<div class="mrow"><div class="mi"><img src="assets/ui/icon_fuel.png"></div><div class="mt"><b>연료통 ' + this.st.fuelMax + 'L</b><small>+25L, 구매 시 가득 충전</small></div><button id="m3">$' + fmt(this.st.fuelCost) + '</button></div>';
      body.querySelector("#m1").onclick = () => {
        if (this.st.cash < this.st.upCost) { toast("현금이 부족합니다"); return; }
        this.st.cash -= this.st.upCost; this.st.power += 1;
        TD.track("upgrade", { kind: "power", power: this.st.power, cost: this.st.upCost });
        this.st.upCost = Math.floor(this.st.upCost * 1.6);
        this.save(); this.hud(); render(); toast("🔩 드릴 파워 " + this.st.power);
      };
      body.querySelector("#m2").onclick = () => {
        if (this.st.cash < this.st.spdCost) { toast("현금이 부족합니다"); return; }
        this.st.cash -= this.st.spdCost; this.st.spd += 1;
        TD.track("upgrade", { kind: "speed", speed: this.st.spd, cost: this.st.spdCost });
        this.st.spdCost = Math.floor(this.st.spdCost * 1.7);
        this.save(); this.hud(); render(); toast("⚡ 이동 속도 Lv." + this.st.spd);
      };
      body.querySelector("#m3").onclick = () => {
        if (this.st.cash < this.st.fuelCost) { toast("현금이 부족합니다"); return; }
        this.st.cash -= this.st.fuelCost; this.st.fuelMax += 25; this.st.fuel = this.st.fuelMax;
        TD.track("upgrade", { kind: "fuel_tank", fuel_max: this.st.fuelMax, cost: this.st.fuelCost });
        this.st.fuelCost = Math.floor(this.st.fuelCost * 1.8);
        this.save(); this.hud(); render(); toast("⛽ 연료통 " + this.st.fuelMax + "L");
      };
    };
    render();
  },
  companyMenu() {
    const o = gameMenu($("app-bd"), "🏢 회사", "");
    const body = o.querySelector(".mbody");
    const render = () => {
      body.innerHTML =
        '<div class="mrow"><div class="mi"><img src="assets/ui/icon_cart.png"></div><div class="mt"><b>적재량 ' + this.st.cap + '</b><small>카고 용량 +6</small></div><button id="c1">$' + fmt(this.st.capCost) + '</button></div>' +
        '<div class="mrow"><div class="mi"><img src="assets/ui/icon_worker.png"></div><div class="mt"><b>일꾼 ' + this.st.workers + '/3</b><small>자동으로 채굴하는 일꾼 고용</small></div><button id="c2" ' + (this.st.workers >= 3 ? "disabled" : "") + '>$' + fmt(this.st.workerCost) + '</button></div>' +
        '<div style="text-align:center;font-size:11.5px;color:#8a7454;margin-top:2px;">회사 업그레이드 2회 달성 시 퀘스트 보상 💵75</div>';
      body.querySelector("#c1").onclick = () => {
        if (this.st.cash < this.st.capCost) { toast("현금이 부족합니다"); return; }
        this.st.cash -= this.st.capCost; this.st.cap += 6;
        TD.track("upgrade", { kind: "capacity", capacity: this.st.cap, cost: this.st.capCost });
        this.st.capCost = Math.floor(this.st.capCost * 1.7);
        this.questProgress(); this.save(); this.hud(); render();
      };
      body.querySelector("#c2").onclick = () => {
        if (this.st.cash < this.st.workerCost) { toast("현금이 부족합니다"); return; }
        this.st.cash -= this.st.workerCost; this.st.workers += 1;
        TD.track("worker_hire", { workers: this.st.workers, cost: this.st.workerCost });
        this.st.workerCost = Math.floor(this.st.workerCost * 1.8);
        this.ensureWorkers();
        this.questProgress(); this.save(); this.hud(); render(); toast("👷 일꾼 고용! (" + this.st.workers + "/3)");
      };
    };
    render();
  },
  questProgress() {
    this.st.compUp++;
    if (this.st.compUp >= 2 && !this.st.questDone) {
      this.st.questDone = true; this.st.cash += 75;
      TD.track("quest_complete", { quest: "회사에서 업그레이드하기" });
      toast("✅ 퀘스트 완료! 💵75 지급");
    }
  },
  upPower() { this.equipMenu(); },
  upCompany() { this.companyMenu(); },
  showPack() {
    Engage.showOffer("founder_package", "founderpack", "창업주 패키지", 11.99, "🚜", Engage.segment() || "-",
      { burst: "50%<br>OFF!", oldWon: 30000, lines: "강제 광고 없음!<br>광고 스킵 티켓 20장<br>영구 소장 하이브리드 도저!", img: "assets/ui/bd_pack_art2.png" });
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
    if (b.hp <= 0 && b.alive) {
      b.alive = false;
      spawnBurst(this, this.three.scene, b.mesh.position.clone().setY(1), b.t[1], 9, 5);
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
    $("bd-fuel").style.width = Math.max(this.st.fuel / this.st.fuelMax * 100, 0) + "%";
  },

  loop() {
    if (!this.run) return;
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min((now - this._prev) / 1000, 0.05);
    this._prev = now; this._t += dt;
    const T = this.three, dz = T.dozer, dp = dz.position;

    // 이동 (연료 소모 · 속도 업그레이드 · 연료 부족 페널티)
    const d = _v.set(this.target.x - dp.x, 0, this.target.z - dp.z);
    const dist = d.length();
    if (dist > 0.3) {
      d.normalize();
      const spd = (5.5 + (this.st.spd - 1) * 0.8) * (this.st.fuel <= 0 ? 0.35 : 1);
      dp.x += d.x * spd * dt; dp.z += d.z * spd * dt;
      const want = Math.atan2(d.x, d.z);
      let diff = want - dz.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      dz.rotation.y += diff * Math.min(dt * 8, 1);
      const pf = this.st.fuel;
      this.st.fuel = Math.max(this.st.fuel - dt * 2.2, 0);
      if (pf > 0 && this.st.fuel <= 0) toast("⛽ 연료 부족! 주유소로 이동하세요");
      $("bd-fuel").style.width = this.st.fuel / this.st.fuelMax * 100 + "%";
    }
    // 주유소 충전
    if (dp.distanceTo(T.pump.position) < 3 && this.st.fuel < this.st.fuelMax) {
      const was = this.st.fuel;
      this.st.fuel = Math.min(this.st.fuel + dt * 45, this.st.fuelMax);
      $("bd-fuel").style.width = this.st.fuel / this.st.fuelMax * 100 + "%";
      if (was < this.st.fuelMax && this.st.fuel >= this.st.fuelMax) {
        TD.track("fuel_refill", { fuel_max: this.st.fuelMax });
        toast("⛽ 연료 충전 완료!");
      }
    }

    // 채굴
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

    // 일꾼들
    this.workerObjs.forEach(w => {
      if (!w.target || !w.target.alive) {
        const alive = this.blocks.filter(b => b.alive);
        w.target = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
      }
      if (w.target) {
        const wt = w.target.mesh.position;
        const wd = _v.set(wt.x - w.mesh.position.x, 0, wt.z - w.mesh.position.z);
        const wl = wd.length();
        if (wl > 1.9) {
          wd.normalize();
          w.mesh.position.x += wd.x * 1.4 * dt;
          w.mesh.position.z += wd.z * 1.4 * dt;
          w.mesh.rotation.y = Math.atan2(wd.x, wd.z);
          w.mesh.userData.pick.rotation.z = 0;
        } else {
          w.mesh.userData.pick.rotation.z = Math.sin(this._t * 8) * 0.9 - 0.4;
          w.wacc += dt;
          if (w.wacc >= 0.5) { w.wacc = 0; this.crush(w.target, 2, true); }
        }
      }
    });

    // 판매
    if (dp.distanceTo(T.truck.position) < 4.2 && this.cargo.length > 0) {
      const multi = this.boost > 0 ? 2 : 1;
      const amount = this.cargo.reduce((a, b) => a + b.v, 0) * multi;
      this.st.cash += amount; this.st.totalCash += amount;
      TD.track("sell", { amount, count: this.cargo.length, boost: multi > 1, total_cash: this.st.totalCash });
      toast("💵 +$" + fmt(amount) + (multi > 1 ? " (2배!)" : ""));
      floatText($("app-bd"), T.cam, T.truck.position.clone().setY(3), "+$" + amount, "big");
      spawnBurst(this, T.scene, T.truck.position.clone().setY(2), 0x7ee081, 10, 5);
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

    updateParts(this, T.scene, dt);
    T.cam.position.lerp(_v.set(dp.x * 0.5, 14.5, dp.z + 10), 0.08);
    T.cam.lookAt(dp.x * 0.5, 0, dp.z - 1);
    T.renderer.render(T.scene, T.cam);
  }
};
