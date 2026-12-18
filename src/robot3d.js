// Ruckus's 3D body. Replaces the flat face panel with the full-body robot: the face video and mouth line are painted onto his
// head screen, and the body follows Ruckus's own state (speaking, thinking, bored, sleepy, asleep, waking).
// If anything fails (no WebGL, parts missing), nothing changes: the old face panel stays.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/+esm';
import { ThreeMFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/loaders/3MFLoader.js/+esm';
import { state, faceVideo } from './state.js';
import { isSpeaking } from './speech.js';
import { getVoiceLevel } from './mouth.js';

// The 12 part files, a sibling of ./tools/ (no leading "./": that form is what works on Perchance).
const PARTS = 'src/parts/';
const SWAY = 2.5;   // "bigger sway"

export async function initRobot3D() {
  try {
    const mouthCanvas = document.getElementById('mouthCanvas');
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setClearColor(0x000000, 0);
    r.domElement.id = 'robot3d';
    r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:1';
    faceVideo.appendChild(r.domElement);

    // Camera: orthographic, feet near the bottom, antenna near the top, centred on the robot. Width follows the panel's shape.
    const ZTOP = 151, FH = 156, XC = 40.3;
    const cam = new THREE.OrthographicCamera(-40, 40, ZTOP, ZTOP - FH, 1, 2000);
    cam.up.set(0, 0, 1); cam.position.set(XC, -600, 0); cam.lookAt(XC, 0, 0);
    const size = () => {
      const w = faceVideo.clientWidth || 1, h = faceVideo.clientHeight || 1;
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(w, h, false);
      const half = FH * (w / h) / 2; cam.left = -half; cam.right = half; cam.updateProjectionMatrix();
    };
    size(); new ResizeObserver(size).observe(faceVideo);
    const S = new THREE.Scene();
    S.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(60, -120, 160); S.add(dl);

    // ---- head bulb: in Head.3mf the bulb is merged into the black "Group" mesh,
    // so split the triangles above the stalk neck (z > 142.5) into their own mesh
    // with a cloned material whose emissive we can flash for speech/events.
    let bulbMaterial = null;
    const BULB_SPEECH_COLOR = 0x2f7bff;
    const BULB_THINK_COLOR = 0xffd21f;
    const BULB_TOOL_COLOR = 0xff7a1a;
    const BULB_IDLE_COLOR = 0xffffff;
    const BULB_BORED_COLOR = 0x8a8f98;
    function splitBulbFromHead(headGroup) {
      let target = null;
      headGroup.traverse((o) => {
        if (!target && o.isMesh) {
          o.geometry.computeBoundingBox();
          if (o.geometry.boundingBox && o.geometry.boundingBox.max.z > 140) target = o;
        }
      });
      if (!target) return;
      const geo = target.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, idx = geo.index;
      const keep = { position: [], normal: [], uv: [] }, bulb = { position: [], normal: [], uv: [] };
      const push = (b, vi) => {
        b.position.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
        if (nor) b.normal.push(nor.getX(vi), nor.getY(vi), nor.getZ(vi));
        if (uv) b.uv.push(uv.getX(vi), uv.getY(vi));
      };
      const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
      for (let i = 0; i < triCount; i++) {
        let cz = 0; const vis = [];
        for (let k = 0; k < 3; k++) { const vi = idx ? idx.getX(i * 3 + k) : i * 3 + k; vis.push(vi); cz += pos.getZ(vi); }
        const b = cz / 3 > 142.5 ? bulb : keep;
        vis.forEach((vi) => push(b, vi));
      }
      if (!bulb.position.length) return;
      const build = (b) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
        if (b.normal.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
        if (b.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        return g;
      };
      target.geometry = build(keep);
      const baseMat = Array.isArray(target.material) ? target.material[0] : target.material;
      if (Array.isArray(target.material)) target.material = baseMat;
      bulbMaterial = baseMat.clone();
      bulbMaterial.emissive = new THREE.Color(BULB_SPEECH_COLOR);
      bulbMaterial.emissiveIntensity = 0;
      const bulbMesh = new THREE.Mesh(build(bulb), bulbMaterial);
      bulbMesh.name = 'bulb';
      bulbMesh.position.copy(target.position);
      bulbMesh.rotation.copy(target.rotation);
      bulbMesh.scale.copy(target.scale);
      target.parent.add(bulbMesh);
      console.log('Robot bulb split off:', bulb.position.length / 9, 'triangles');
    }

    // ---- parts. Each file was exported at its own position; these offsets put every piece back where the whole-robot model has it.
    const L = new ThreeMFLoader();
    const load = (f) => new Promise((ok, no) => L.load(PARTS + f + '.3mf', ok, undefined, () => no(new Error('could not load ' + PARTS + f + '.3mf'))));
    const offs = { 'Head': [-12, 12, 0], 'Torso': [-12, 12, 0], 'Hand-Left': [-4.4, 7.4, 0], 'Hand-Right': [-6.4, 6.4, 0],
      'Lower-Arm-Left': [-3.8, 6.8, 0], 'Loer-Arm-Right': [-5.8, 5.8, 0], 'Lower-Leg-Left': [-12, 12, 0], 'Lower-Leg-Right': [-12, 12, 0],
      'Upper-Arm-Right': [-5.8, 5.8, 0], 'Upper-Arm-Left': [42.3, 5.8, 0], 'Upper-Leg-Left': [-5, 5, 0], 'Upper-Leg-Right': [-5, 5, 0] };
    const P = {};
    const loaded = await Promise.all(Object.keys(offs).map(async (n) => [n, await load(n)]));
    for (const [n, g0] of loaded) {
      let g = g0; g.position.set(...offs[n]);
      if (n === 'Upper-Arm-Left') {   // the left upper arm is a copy of the right one, turned 180 degrees about the vertical
        const cc = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
        g.position.sub(cc); const w = new THREE.Group(); w.position.copy(cc); w.rotation.z = Math.PI; w.add(g); g = w;
      }
      S.add(g); P[n] = g;
    }
    splitBulbFromHead(P['Head']);
    S.updateMatrixWorld(true);
    const bb = (n) => new THREE.Box3().setFromObject(P[n]);
    const sh = (s) => { const b = bb('Upper-Arm-' + s), c = b.getCenter(new THREE.Vector3()); return [c.x, c.y, b.max.z - 3]; };
    const wr = (s) => { const b = bb('Hand-' + s), c = b.getCenter(new THREE.Vector3()); return [c.x, c.y, b.max.z - 2]; };
    // pivots sit at the centers of the ball joints (mm, in the whole-robot frame)
    const pos = { neck: [40.3, 10.75, 100.7], shL: sh('Left'), shR: sh('Right'), elL: [66.4, 11.75, 72.2], elR: [15.1, 10.75, 72.2], wrL: wr('Left'), wrR: wr('Right'),
      hipL: [52.6, 10.63, 64.9], hipR: [27.5, 10.63, 64.9], knL: [52.5, 10.13, 41.4], knR: [27.8, 10.13, 41.4], feet: [40.3, 10.5, 0], spine: [40.3, 10.7, 66] };
    const mkP = (name, parent) => { const g = new THREE.Group(); g.position.set(...pos[name]); S.add(g); g.updateMatrixWorld(true); parent.attach(g); return g; };
    const root = mkP('feet', S);
    const upper = mkP('feet', root);   // drops when he crouches or slumps (sleepy, sleeping)
    const spine = mkP('spine', upper); // leans the chest, neck and arms forward from the hips
    spine.attach(P['Torso']);
    const neck = mkP('neck', spine); neck.attach(P['Head']);
    const J = {};
    for (const s of ['L', 'R']) {
      const N = s === 'L' ? 'Left' : 'Right';
      const sho = mkP('sh' + s, spine); sho.attach(P['Upper-Arm-' + N]);
      const elb = mkP('el' + s, sho); elb.attach(P[s === 'L' ? 'Lower-Arm-Left' : 'Loer-Arm-Right']);
      const wri = mkP('wr' + s, elb); wri.attach(P['Hand-' + N]);
      const hip = mkP('hip' + s, upper); hip.attach(P['Upper-Leg-' + N]);
      const kn = mkP('kn' + s, hip); kn.attach(P['Lower-Leg-' + N]);
      J[s] = { sho, elb, wri, hip, kn };
    }

    // ---- drag-to-rotate: dragging left/right on the robot area yaws the whole
    // robot (added to the body's own sway yaw in tick), clamped to ±15 degrees.
    // The angle persists after the drag ends until the next one.
    let dragYawDeg = 15, dragPtrId = null, dragLastX = 0;   // starts 15° facing inward (toward the chat panel)
    const DRAG_YAW_MAX = 15, DRAG_YAW_PER_PX = 0.12;   // full 15° per ~125px of horizontal drag
    faceVideo.addEventListener('pointerdown', (e) => {
      dragPtrId = e.pointerId; dragLastX = e.clientX;
      try { faceVideo.setPointerCapture(e.pointerId); } catch (_) {}
    });
    faceVideo.addEventListener('pointermove', (e) => {
      if (e.pointerId !== dragPtrId) return;
      const dx = e.clientX - dragLastX; dragLastX = e.clientX;
      dragYawDeg = Math.max(-DRAG_YAW_MAX, Math.min(DRAG_YAW_MAX, dragYawDeg + dx * DRAG_YAW_PER_PX));
    });
    const endDrag = (e) => { if (e.pointerId === dragPtrId) dragPtrId = null; };
    faceVideo.addEventListener('pointerup', endDrag);
    faceVideo.addEventListener('pointercancel', endDrag);

    // ---- the face: Ruckus's own video (whatever clip face.js is playing) plus the mouth line, painted onto the head's black screen
    const FC = document.createElement('canvas'); FC.width = 512; FC.height = 408; const fg = FC.getContext('2d');
    const faceTex = new THREE.CanvasTexture(FC); faceTex.colorSpace = THREE.SRGBColorSpace;
    const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(34.6, 27.6), new THREE.MeshBasicMaterial({ map: faceTex, toneMapped: false }));
    faceMesh.scale.set(0.96, 0.96, 1); faceMesh.rotation.x = Math.PI / 2; faceMesh.position.set(40.5, 2.32, 117.8);
    S.add(faceMesh); S.updateMatrixWorld(true); neck.attach(faceMesh);
    const paintFace = () => {
      fg.fillStyle = '#000'; fg.fillRect(0, 0, FC.width, FC.height);
      const v = faceVideo.querySelector('video');
      if (v && v.readyState >= 2 && v.videoWidth) {   // "contain": the whole clip, centred
        const k = Math.min(FC.width / v.videoWidth, FC.height / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
        fg.drawImage(v, (FC.width - w) / 2, (FC.height - h) / 2, w, h);
      }
      // the mouth line: mouth.js draws it (and clears it in bored, sleepy, sleep and wake-up), so just copy it over
      if (mouthCanvas && mouthCanvas.width && mouthCanvas.height) fg.drawImage(mouthCanvas, 0, FC.height * 0.8 - FC.height * 0.05, FC.width, FC.height * 0.1);
      faceTex.needsUpdate = true;
    };

    // ---- motion: damped springs with speed caps, a slow wander, gestures that follow the voice
    class Sp { constructor() { this.x = 0; this.v = 0; } step(t, k, z, vmax, dt) { const a = k * (t - this.x) - 2 * z * Math.sqrt(k) * this.v; this.v += a * dt; this.v = Math.max(-vmax, Math.min(vmax, this.v)); this.x += this.v * dt; return this.x; } }
    const D = Math.PI / 180;
    const sp = {}; for (const k of ['bodyRoll', 'bodyYaw', 'neckRoll', 'neckNod', 'neckYaw', 'shLx', 'shLy', 'shRx', 'shRy', 'elL', 'elR', 'wrL', 'wrR', 'hipL', 'hipR', 'knL', 'knR', 'lean', 'crouch']) sp[k] = new Sp();
    const nz = (t, s) => (Math.sin(t * .9 + s) + Math.sin(t * .53 + s * 1.7) * .8 + Math.sin(t * .31 + s * 2.3) * .6) / 2.4;
    let pulse = 0, nextSyl = 0, gapUntil = 0, phraseEnd = 0;
    const fakeLevel = (t, dt, speaking) => {   // used only when there is no audio to measure
      if (!speaking) { pulse *= .8; return pulse * .2; }
      if (t > phraseEnd) { phraseEnd = t + 2.5 + Math.random() * 3; gapUntil = t + .5 + Math.random() * .7; }
      if (t < gapUntil) { pulse *= .85; return pulse; }
      if (t > nextSyl) { pulse = .35 + Math.random() * .65; nextSyl = t + .11 + Math.random() * .16; if (Math.random() < .14) gapUntil = t + .25 + Math.random() * .3; }
      pulse *= Math.pow(.02, dt); return pulse;
    };
    const G = [   // shoulder forward (negative = forward), shoulder out, elbow bend (negative = forearm forward), wrist
      { L: [0, 0, 0, 0], R: [0, 0, 0, 0] }, { L: [0, 0, 0, 0], R: [-38, 6, -62, -10] }, { L: [-38, 6, -62, -10], R: [0, 0, 0, 0] },
      { L: [-22, 16, -40, 0], R: [-22, 16, -40, 0] }, { L: [-14, 4, -28, 0], R: [-6, 2, -10, 0] }, { L: [0, 0, 0, 0], R: [-55, 10, -25, 8] }];
    let gi = 0, gUntil = 0, prev = 0, beat = 0, lvl = 0, T = 0, last = performance.now(), frame = 0;
    const SUBS = ['fidget', 'lookSide', 'scratchHead', 'scratchSide', 'rock'], Z0 = [0, 0, 0, 0];
    let bSub = '', bUntil = 0, bLast = '', bT0 = 0, slPhase = 'awake', slUntil = 0, slT0 = 0, lastBs = '', wakeT0 = -99, wasWaking = false;

    const tick = () => {
      requestAnimationFrame(tick);
      const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now; T += dt; frame++;
      // ---- which body state? Ruckus's own state decides.
      const speakingNow = isSpeaking();
      const mood = state.currentInactivityMode;   // 'bored' | 'sleepy' | 'sleep' | null
      if (state.isWakingUp && !wasWaking) wakeT0 = T;
      wasWaking = !!state.isWakingUp;
      let bs = mood === 'sleep' ? 'sleeping' : mood || (speakingNow ? 'speak' : state.isWaitingForResponse ? 'think' : 'idle');
      if (!mood && state.isWakingUp) bs = 'waking';
      if (bs !== lastBs) { bUntil = 0; if (bs === 'sleepy') { slPhase = 'awake'; slUntil = 0; } lastBs = bs; }
      const speaking = bs === 'speak', thinking = bs === 'think';
      const ext = speaking ? getVoiceLevel() : -1;
      const raw = ext >= 0 ? ext : fakeLevel(T, dt, speaking);
      lvl += (raw - lvl) * Math.min(1, dt * 14);
      const onset = Math.max(0, raw - prev); prev = raw;
      if (onset > .25 && speaking) beat = Math.min(1, beat + onset); beat *= Math.pow(.05, dt);
      if (bulbMaterial) {   // bulb: slow-pulse orange while a tool loop works; steady bright yellow while thinking; slow-pulse white when idle; dim grey breathing when bored; flashes blue in rhythm with the voice/mouth level while speaking
        let target = 0;
        if (speaking) {
          bulbMaterial.emissive.setHex(BULB_SPEECH_COLOR);
          target = Math.min(1, lvl * 1.15 + beat * 0.55) * 3.2;
        } else if (state.isToolLoopActive) {
          bulbMaterial.emissive.setHex(BULB_TOOL_COLOR);
          target = 1.75 + 1.05 * Math.sin(T * 2.6);
        } else if (thinking) {
          bulbMaterial.emissive.setHex(BULB_THINK_COLOR);
          target = 2.8;
        } else if (bs === 'idle') {
          bulbMaterial.emissive.setHex(BULB_IDLE_COLOR);
          const pulsePhase = 0.5 + 0.5 * Math.sin(T * (Math.PI * 2 / 3) - Math.PI / 2);   // 0..1 sine, 3 s cycle
          target = 1.15 * Math.pow(pulsePhase, 2.2);   // gamma-shaped: perceived brightness tracks the sine instead of clipping to flat white most of the cycle
        } else if (bs === 'bored') {
          bulbMaterial.emissive.setHex(BULB_BORED_COLOR);
          const breathePhase = 0.5 + 0.5 * Math.sin(T * (Math.PI * 2 / 4.5) - Math.PI / 2);   // 0..1 sine, slow 4.5 s breath
          target = 0.04 + 0.58 * breathePhase;   // dim grey breathing: 0.04..0.62, never bright like idle/thinking
        } else {
          bulbMaterial.emissive.setHex(BULB_SPEECH_COLOR);
        }
        bulbMaterial.emissiveIntensity += (target - bulbMaterial.emissiveIntensity) * Math.min(1, dt * 22);
      }
      const M = SWAY;
      let roll = nz(T * .7, 3) * 2.2 * D, nod = nz(T * .6, 5) * 1.2 * D, yaw = nz(T * .45, 7) * 2 * D;
      let hm = M, swayK = M, crouch = 0, lean = 0, armL = null, armR = null, nk = [50, .9, 3];
      const osc = { elL: [0, 0], elR: [0, 0], wrL: [0, 0], wrR: [0, 0] };
      if (speaking) { roll = nz(T * 1.1, 3) * (2.5 + 3 * lvl) * D; nod = (nz(T * .9, 5) * 1.5 - beat * 3.5) * D; yaw = nz(T * .8, 7) * 8 * D; }
      if (thinking) { roll = -5 * D + nz(T * .4, 3) * 1.5 * D; nod = -3 * D; yaw = 4 * D + nz(T * .35, 7) * 2 * D; }
      if (bs === 'waking') {   // waking from sleep: a quick pop upright, then a look around
        const tt = T - wakeT0; hm = 1; armL = [-10, 3, -16, 0]; armR = [-10, 3, -16, 0];
        if (tt < .6) { nod = -7 * D; roll = 0; lean = -3; nk = [300, .55, 16]; } else { nod = 0; roll = 2 * D; yaw = nz(T * .9, 2) * 6 * D; nk = [40, .9, 3]; }
      }
      if (bs === 'bored') {
        if (T > bUntil) { let n; do { n = SUBS[Math.floor(Math.random() * SUBS.length)]; } while (n === bLast); bSub = n; bLast = n; bUntil = T + 4 + Math.random() * 3; bT0 = T; }
        const t = T - bT0; hm = 1; roll = nz(T * .5, 3) * 3 * D; nod = 0; yaw = 0; swayK = M * 1.8; armL = Z0; armR = Z0;
        if (bSub === 'fidget') { nod = (24 + nz(T * .7, 5) * 4) * D; yaw = Math.sin(T * .8) * 10 * D; crouch = .1; armL = [-22, 2, -88, 0]; armR = [-22, 2, -88, 0]; osc.wrL = [2.3, 14]; osc.wrR = [2.3, -14]; osc.elL = [1.3, 7]; osc.elR = [1.3, -7]; }
        if (bSub === 'lookSide') { yaw = Math.sin(t * .95) * 30 * D; nod = -3 * D; roll = Math.sin(t * .95) * 5 * D; swayK = M * 2.2; }
        if (bSub === 'scratchHead') { nod = (-32 + Math.sin(t * 3.1) * 2) * D; yaw = -8 * D; roll = 6 * D; armR = [-100, -22, -120, 0]; osc.elR = [3.1, 9]; osc.wrR = [3.1, 10]; }
        if (bSub === 'scratchSide') { nod = 14 * D; yaw = -14 * D; armL = [-12, -6, -95, 0]; osc.wrL = [3, 11]; }
        if (bSub === 'rock') { swayK = M * 3.2; nod = 8 * D; yaw = Math.sin(t * .5) * 12 * D; }
      }
      if (bs === 'sleepy') {
        hm = 1; armL = [-3, 2, -8, 0]; armR = [-3, 2, -8, 0];
        if (T > slUntil) { if (slPhase === 'droop') { slPhase = 'pop'; slUntil = T + .55; } else if (slPhase === 'pop') { slPhase = 'awake'; slUntil = T + 1.4 + Math.random() * 1.2; } else { slPhase = 'droop'; slUntil = T + 3 + Math.random() * 2; slT0 = T; } }
        const tt = Math.min(1, (T - slT0) / Math.max(.1, slUntil - slT0));
        if (slPhase === 'droop') { nod = (4 + 24 * tt * tt) * D; roll = (2 + 6 * tt) * D; lean = 2 + 6 * tt; crouch = .1 + .2 * tt; yaw = -4 * D * tt; nk = [7, 1, .55]; }
        if (slPhase === 'pop') { nod = -7 * D; roll = 0; lean = -3; crouch = 0; yaw = 0; nk = [300, .55, 16]; armL = [-14, 4, -20, 0]; armR = [-14, 4, -20, 0]; }
        if (slPhase === 'awake') { nod = 0; roll = 2 * D; lean = 0; crouch = 0; yaw = nz(T * .9, 2) * 6 * D; nk = [40, .9, 3]; }
      }
      if (bs === 'sleeping') {
        hm = 1; const br = Math.sin(T * 1.5); nod = (28 + 1.3 * br) * D; roll = (8 + nz(T * .2, 4) * 1.5) * D; yaw = -7 * D; lean = 16 + .6 * br; crouch = 1; swayK = M * .15; nk = [8, 1, .7]; armL = [-5, 3, -14, 0]; armR = [-5, 3, -14, 0];
      }
      // body: sway from the feet; hips and knees flex (more when slumped); the chest leans from the hips
      const sw = (nz(T * .55, 1) * 1.1 + Math.sin(T * .8) * .5) * D * swayK;
      const bodyRoll = sp.bodyRoll.step(sw, 12, 1, .5 * swayK, dt), bodyYaw = sp.bodyYaw.step(nz(T * .4, 9) * .8 * D * swayK, 10, 1, .3, dt);
      root.rotation.set(0, bodyRoll, bodyYaw + dragYawDeg * D);
      const cr = sp.crouch.step(crouch, bs === 'sleeping' ? 5 : 10, 1, 2, dt);
      const a1 = -35 * cr * D, a2 = Math.asin(-0.568 * Math.sin(a1)), thk = a2 - a1;   // feet stay under him: thighs forward, knees bent back
      upper.position.z = -(23.5 * (1 - Math.cos(a1)) + 41.4 * (1 - Math.cos(a2)));
      const flexL = Math.max(0, -bodyRoll) * 1.6, flexR = Math.max(0, bodyRoll) * 1.6;
      J.L.kn.rotation.x = sp.knL.step(thk + flexL, 40, 1, 2, dt); J.R.kn.rotation.x = sp.knR.step(thk + flexR, 40, 1, 2, dt);
      J.L.hip.rotation.x = sp.hipL.step(a1 - flexL * .5, 40, 1, 2, dt); J.R.hip.rotation.x = sp.hipR.step(a1 - flexR * .5, 40, 1, 2, dt);
      spine.rotation.x = sp.lean.step(lean * D, bs === 'sleeping' ? 5 : 14, 1, 1.2, dt);
      neck.rotation.set(sp.neckNod.step(nod * hm, nk[0], nk[1], nk[2], dt), sp.neckRoll.step(roll * hm, Math.min(nk[0], 50), nk[1], nk[2], dt), sp.neckYaw.step(yaw * hm, Math.min(nk[0], 50), nk[1], nk[2], dt));
      // arms
      // Arm activity follows EMOTION, not volume: the higher the emotion level, the bigger, quicker and more frequent the gestures (and the fewer rests).
      const emo = state.emotionLevel ?? 0.5;
      if (speaking && T > gUntil) { let n; do { n = 1 + Math.floor(Math.random() * (G.length - 1)); } while (n === gi); if (Math.random() < (1 - emo) * .45) n = 0; gi = n; gUntil = T + 1 + (1 - emo) * 1.6 + Math.random() * (.6 + (1 - emo) * 1.2); }
      if (!speaking) { gi = thinking ? 4 : 0; gUntil = T + 1; }
      const g = G[gi], amp = speaking ? (.25 + .75 * emo) : 1, idle = nz(T * .5, 11) * 2 * D;
      for (const s of ['L', 'R']) {
        const gp = (s === 'L' ? armL : armR) || g[s], j = J[s], out = s === 'L' ? -1 : 1, wob = (s === 'L' ? 1 : -1) * idle * .6, eo = osc['el' + s], wo = osc['wr' + s];
        j.sho.rotation.x = sp['sh' + s + 'x'].step(gp[0] * D * amp + wob + (speaking ? -beat * 3 * D * emo : 0), 22, .8, 3.2, dt);
        j.sho.rotation.y = sp['sh' + s + 'y'].step(out * (gp[1] * D * amp + 1.5 * D * nz(T * .6, 13 + (s === 'L' ? 0 : 5))), 22, .8, 3, dt);
        j.elb.rotation.x = sp['el' + s].step(gp[2] * D * amp + (speaking ? -beat * 10 * D * emo : 0) + eo[1] * D * Math.sin(T * 6.2832 * eo[0]), 26, .8, 4, dt);
        j.wri.rotation.x = sp['wr' + s].step(gp[3] * D * amp + nz(T * 1.3, 17) * (speaking ? 6 : 2) * D + wo[1] * D * Math.sin(T * 6.2832 * wo[0]), 30, .8, 5, dt);
      }
      if (frame % 2 === 0) paintFace();
      r.render(S, cam);
    };
    paintFace();
    document.body.classList.add('has3d');   // switches the panel to the tall layout and hides the flat video (see style.css)
    size();
    tick();
  } catch (e) {
    document.body.classList.add('flatFaceFallback');   // reveal the flat face panel instead of a blank area
    console.warn('3D body failed, keeping the flat face panel:', e);
    const c = document.getElementById('robot3d'); if (c) c.remove();
  }
}
