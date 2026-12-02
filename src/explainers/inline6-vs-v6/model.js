import * as THREE from 'three';
import { materials, rod, disc } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// An INLINE-SIX and a 60° V6 side by side on the studio floor (no plinth —
// comparison layout), both built by ONE engine builder so they read as a pair.
//
// ONE SCALE: 1 unit = 250 mm.
//   Inline-six (BMW B58): bore 82 mm -> r 0.164, stroke 94.6 -> crank radius
//     0.189, bore pitch 91 -> 0.364. Cylinder row (bore edge to bore edge)
//     5 x 91 + 82 = 537 mm -> 2.15 units.
//   V6 (Toyota 2GR): bore 94 -> r 0.188, stroke 83 -> 0.166, pitch 105.5 ->
//     0.422, bank offset 36.6 -> 0.146. Row 2 x 105.5 + 36.6 + 94 = 342 mm
//     -> 1.37 units. So the V6's row is ~36% shorter.
//
// Both cranks run along each engine's local +X (the timing end, pulley at +X,
// flywheel at -X). The long sides face the camera; `yaw` turns both engines
// end-on (+X toward the camera) for the fold step.
//
// KINEMATICS (shared, from the v6-engine derivation). Cylinder n runs its own
// 720° four-stroke cycle offset by c_n (cyc = theta - c_n; 0 = TDC start of
// intake, 360 = TDC firing). Its bank tilts alpha_n about the crank axis. Its
// crankpin sits at psi_n = alpha_n - c_n in the crank's frame, so the piston
// reaches TDC exactly when its cycle says so. That one line derives both crank
// layouts:
//   inline-six: alpha 0, firing 1-5-3-6-2-4 -> c = 0/480/240/600/120/360,
//     pins 1&6 at 0°, 2&5 at 240°, 3&4 at 120° — three planes, mirror pairs.
//   V6: alpha -30/+30 by bank, c = -30 + 120(n-1) (fires 1-2-3-4-5-6),
//     pins split 60° within each pair.
// Both fire every 120°. Everything is periodic in 720° of crank (cams turn at
// half speed, the V6 rock rides the crank 1:1), so a 720°-multiple lap wraps.
//
// STATE (one pose fn, `set({...})`):
//   theta     crank angle, degrees (both engines share it)
//   reveal    0 sealed engines -> 1 castings hidden, mechanism + ghost bores
//   yaw       0 side view -> 1 both engines turned end-on
//   pairGlow  inline-six pistons tinted by mirror pair
//   rock      V6 rocking couple: exaggerated body pitch at crank speed (the
//             residual couple is mostly first-order); end arrows only at >0.5
// Cylinder 1 sits at the timing (+X, pulley) end, as on real engines.
//   dims      cylinder-row dimension bars

const deg = (d) => (d * Math.PI) / 180;
const mod720 = (c) => ((c % 720) + 720) % 720;

const CRANK_Y = 0.62;
const COMP_H = 0.12; // wrist pin -> crown
const ROD_L = 0.58;

const ACCENT = 0xff8a3d;
const PAIR_COLORS = [0x5fd0d8, 0xffc04d, 0xe86bd0]; // 1&6, 2&5, 3&4

const I6_X = -1.45;
const V6_X = 1.35;

function flashAt(cyc) {
  // power stroke: bright at TDC firing, gone by ~110° after
  const c = mod720(cyc);
  if (c < 360 || c > 470) return 0;
  const u = (c - 360) / 110;
  return Math.pow(1 - u, 1.4);
}

const UP = new THREE.Vector3(0, 1, 0);
const vDir = new THREE.Vector3();
const quat = new THREE.Quaternion();
function aim(mesh, a, b) {
  vDir.subVectors(b, a);
  const len = vDir.length();
  mesh.position.copy(a);
  quat.setFromUnitVectors(UP, vDir.normalize());
  mesh.quaternion.copy(quat);
  mesh.scale.set(1, len, 1);
}

function fadeGlow(color, intensity = 1.6) {
  const m = materials.glow(color, intensity);
  m.transparent = true;
  m.opacity = 0;
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  return m;
}

// counterweight: a thick half-disc opposite its pin (extruded in YZ via X)
function counterweightGeo(r, thick) {
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.absarc(0, 0, r, Math.PI, TAU, false); // lower half (opposite a pin at +Y)
  s.lineTo(-r, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 24 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(Math.PI / 2); // extrusion depth now along X; shape lies in the ZY plane
  return g;
}

export function buildEngineComparison({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  // --- materials ---------------------------------------------------------------
  // maps OFF on the big castings: the preset's roughness/normal maps read as a
  // blotchy camo pattern over a 2-unit block face; plain satin metal reads cast
  const blockMat = materials.aluminum(0xb2b7bd);
  blockMat.roughnessMap = null;
  blockMat.normalMap = null;
  blockMat.roughness = 0.62;
  const headMat = materials.aluminum(0xc6cacf);
  headMat.roughnessMap = null;
  headMat.normalMap = null;
  headMat.roughness = 0.55;
  const coverMat = materials.polymer(0x1d2024);
  coverMat.roughness = 0.42;
  const coverAccentMat = materials.paintedMetal(0x2a2e34);
  coverAccentMat.roughness = 0.5;
  const coilMat = materials.polymer(0x121417);
  const panMat = materials.paintedMetal(0x3b4048);
  panMat.roughness = 0.55;
  const exhaustMat = materials.steel(0x8e8378);
  exhaustMat.roughness = 0.65;
  const intakeMat = materials.polymer(0x2b2f35);
  const crankMat = materials.steel(0x9aa2ad);
  crankMat.metalness = 0.85;
  crankMat.roughness = 0.42;
  const rodMat = materials.steel(0x8d949c);
  rodMat.metalness = 0.8;
  rodMat.roughness = 0.45;
  const pistonBase = materials.aluminum(0xd5d8dc);
  pistonBase.roughnessMap = null;
  pistonBase.normalMap = null;
  pistonBase.roughness = 0.5;
  const ringMat = materials.steel(0x3a3f46);
  const camMat = materials.steel(0xa7adb4);
  camMat.metalness = 0.8;
  camMat.roughness = 0.4;
  const pulleyMat = materials.steel(0x2b2f35);
  pulleyMat.roughness = 0.5;
  const markMat = materials.glow(0xf2f2f2, 0.6);
  const boreMat = materials.glass(0xc9d6e2, 0.12);

  const labels = calloutSets(['exterior', 'inside', 'fold', 'balance', 'length']);
  const flashMats = [];

  // ============================================================================
  //  ONE ENGINE BUILDER
  // ============================================================================
  function buildEngine(cfg) {
    const { cyls, R, boreR, pitch, banks } = cfg;
    const DECK = R + ROD_L + COMP_H + 0.025; // crown sits just under the deck at TDC
    const g = new THREE.Group();
    g.position.x = cfg.x;
    group.add(g);
    // `body` carries everything (it is what the V6 rock pitches)
    const body = new THREE.Group();
    g.add(body);

    const shell = []; // castings, manifolds — hidden on reveal (metal can't ghost)
    const ghosts = []; // ghost bores — shown only on reveal

    const xs = cyls.map((c) => c.x);
    const xMin = Math.min(...xs) - boreR - 0.12;
    const xMax = Math.max(...xs) + boreR + 0.12;
    const len = xMax - xMin;
    const xMid = (xMin + xMax) / 2;

    // --- banks: frames tilted about the crank axis ---------------------------------
    const bankFrames = banks.map((b) => {
      const f = new THREE.Group();
      f.position.y = CRANK_Y;
      f.rotation.x = deg(b.alpha); // local +Y = cylinder axis
      body.add(f);
      return { ...b, frame: f };
    });
    const bankOf = (alpha) => bankFrames.find((b) => b.alpha === alpha);

    for (const b of bankFrames) {
      const bx = b.cyls.map((n) => cyls[n - 1].x);
      const b0 = Math.min(...bx) - boreR - 0.1;
      const b1 = Math.max(...bx) + boreR + 0.1;
      const bl = b1 - b0;
      const bm = (b0 + b1) / 2;
      const halfW = boreR + 0.1;
      // cylinder block (bank part) from the crankcase up to the deck
      const blk = beveledBox(bl, DECK - 0.3, halfW * 2, blockMat, 0.03);
      blk.position.set(bm, 0.3 + (DECK - 0.3) / 2, 0);
      b.frame.add(blk);
      shell.push(blk);
      // water-jacket ribs on the outboard face, so the casting isn't a slab
      for (let i = 0; i < b.cyls.length; i++) {
        const rib = beveledBox(0.05, DECK - 0.45, 0.03, blockMat, 0.01);
        rib.position.set(bx[i], 0.36 + (DECK - 0.45) / 2, halfW + 0.01);
        b.frame.add(rib);
        shell.push(rib);
        const rib2 = rib.clone();
        rib2.position.z = -halfW - 0.01;
        b.frame.add(rib2);
        shell.push(rib2);
      }
      // cylinder head + head gasket line
      const head = beveledBox(bl + 0.02, 0.27, halfW * 2 + 0.06, headMat, 0.03);
      head.position.set(bm, DECK + 0.135, 0);
      b.frame.add(head);
      shell.push(head);
      const gasket = beveledBox(bl + 0.03, 0.018, halfW * 2 + 0.07, coverAccentMat, 0.006);
      gasket.position.set(bm, DECK + 0.004, 0);
      b.frame.add(gasket);
      shell.push(gasket);
      // valve cover: two cam humps + a centre channel of coil packs
      for (const sz of [-1, 1]) {
        const hump = beveledBox(bl - 0.04, 0.13, halfW * 0.86, coverMat, 0.05);
        hump.position.set(bm, DECK + 0.33, sz * halfW * 0.5);
        b.frame.add(hump);
        shell.push(hump);
      }
      const channel = beveledBox(bl - 0.06, 0.06, halfW * 0.5, coverMat, 0.02);
      channel.position.set(bm, DECK + 0.3, 0);
      b.frame.add(channel);
      shell.push(channel);
      for (const x of bx) {
        const coil = beveledBox(0.11, 0.07, 0.12, coilMat, 0.018);
        coil.position.set(x, DECK + 0.355, 0);
        b.frame.add(coil);
        shell.push(coil);
        const plug = beveledBox(0.03, 0.03, 0.06, materials.polymer(0x5a5f66), 0.008);
        plug.position.set(x, DECK + 0.4, 0.05);
        b.frame.add(plug);
        shell.push(plug);
      }
      // ghost bores (reveal)
      for (const x of bx) {
        const liner = new THREE.Mesh(new THREE.CylinderGeometry(boreR, boreR, 0.62, 32, 1, true), boreMat);
        liner.position.set(x, DECK - 0.31, 0);
        liner.userData.noOcclude = true;
        b.frame.add(liner);
        ghosts.push(liner);
      }
      b.span = [b0, b1];
      b.DECK = DECK;
      b.halfW = halfW;
    }

    // --- crankcase + oil pan (unrotated, around the crank) ---------------------------
    const ccW = cfg.crankcaseW;
    const cc = beveledBox(len, 0.42, ccW, blockMat, 0.04);
    cc.position.set(xMid, CRANK_Y + 0.05, 0);
    body.add(cc);
    shell.push(cc);
    const pan = beveledBox(len - 0.12, CRANK_Y - 0.2, ccW * 0.82, panMat, 0.05);
    pan.position.set(xMid, (CRANK_Y - 0.2) / 2 + 0.005, 0);
    body.add(pan);
    shell.push(pan);
    for (let i = 0; i < 7; i++) {
      const bolt = beveledBox(0.03, 0.025, 0.03, ringMat, 0.006);
      bolt.position.set(xMin + 0.12 + (i / 6) * (len - 0.24), CRANK_Y - 0.17, ccW * 0.41 + 0.01);
      body.add(bolt);
      shell.push(bolt);
    }
    // timing cover at the +X end, up over every head
    const tcH = cfg.timingCoverH;
    const tc = beveledBox(0.06, tcH, cfg.timingCoverW, coverAccentMat, 0.03);
    tc.position.set(xMax + 0.03, CRANK_Y - 0.1 + tcH / 2, 0);
    body.add(tc);
    shell.push(tc);

    // --- crankshaft ---------------------------------------------------------------
    const crank = new THREE.Group();
    crank.position.y = CRANK_Y;
    body.add(crank);
    const webT = 0.045;
    const pinLen = cfg.pinLen;
    const mainR = 0.07;
    const pinR = 0.062;
    const cwGeo = counterweightGeo(R + 0.08, webT);
    cyls.forEach((c) => {
      const psi = deg(c.psi);
      const py = Math.cos(psi) * R;
      const pz = Math.sin(psi) * R;
      const pin = rod(pinR, pinLen, crankMat, 20);
      pin.rotation.z = -Math.PI / 2; // along +X
      pin.position.set(c.x - pinLen / 2, py, pz);
      crank.add(pin);
      // webs either side: from axis to pin, with a counterweight opposite
      for (const side of [-1, 1]) {
        const wx = c.x + side * (pinLen / 2 + webT / 2);
        const web = beveledBox(webT, R + 0.11, 0.15, crankMat, 0.015);
        web.position.set(wx, py / 2, pz / 2);
        web.rotation.x = psi;
        crank.add(web);
        const cw = new THREE.Mesh(cwGeo, crankMat);
        cw.castShadow = true;
        cw.position.set(wx, 0, 0);
        cw.rotation.x = psi;
        crank.add(cw);
      }
    });
    // main journals: the shaft through the whole crank
    const shaft = rod(mainR, len + 0.2, crankMat, 20);
    shaft.rotation.z = -Math.PI / 2;
    shaft.position.set(xMin - 0.1, 0, 0);
    crank.add(shaft);
    // pulley at +X (outside the timing cover) and flywheel at -X — always visible
    const pulley = disc(0.15, 0.07, pulleyMat, 40);
    pulley.rotation.z = Math.PI / 2;
    pulley.position.set(xMax + 0.14, 0, 0);
    crank.add(pulley);
    for (let i = 0; i < 3; i++) {
      const groove = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 40), ringMat);
      groove.rotation.y = Math.PI / 2;
      groove.position.set(xMax + 0.115 + i * 0.025, 0, 0);
      crank.add(groove);
    }
    const mark = beveledBox(0.012, 0.06, 0.015, markMat, 0.004);
    mark.position.set(xMax + 0.18, 0.11, 0);
    crank.add(mark);
    const fly = disc(0.32, 0.05, pulleyMat, 56);
    fly.rotation.z = Math.PI / 2;
    fly.position.set(xMin - 0.08, 0, 0);
    crank.add(fly);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 8, 72), ringMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(xMin - 0.08, 0, 0);
    crank.add(ring);
    const flyMark = beveledBox(0.012, 0.08, 0.02, markMat, 0.004);
    flyMark.position.set(xMin - 0.11, 0.24, 0);
    crank.add(flyMark);

    // --- pistons, rods, flashes (per cylinder, in its bank frame) ---------------------
    const parts = cyls.map((c) => {
      const b = bankOf(c.alpha);
      const pMat = pistonBase.clone();
      pMat.emissive = new THREE.Color(0x000000);
      const piston = new THREE.Group();
      b.frame.add(piston);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(boreR * 0.97, boreR * 0.97, 0.15, 32), pMat);
      crown.position.y = COMP_H - 0.075;
      crown.castShadow = true;
      piston.add(crown);
      for (let i = 0; i < 3; i++) {
        const rr = new THREE.Mesh(new THREE.TorusGeometry(boreR * 0.975, 0.006, 6, 32), ringMat);
        rr.rotation.x = Math.PI / 2;
        rr.position.y = COMP_H - 0.025 - i * 0.025;
        piston.add(rr);
      }
      const wrist = rod(0.025, boreR * 1.6, ringMat, 12);
      wrist.rotation.z = -Math.PI / 2;
      wrist.position.set(-boreR * 0.8, 0, 0);
      piston.add(wrist);
      const conrod = rod(0.028, 1, rodMat, 12);
      b.frame.add(conrod);
      const bigEnd = new THREE.Mesh(new THREE.TorusGeometry(pinR + 0.02, 0.022, 8, 24), rodMat);
      bigEnd.rotation.y = Math.PI / 2;
      b.frame.add(bigEnd);
      const fMat = fadeGlow(0xff9a3c, 2.4);
      flashMats.push(fMat);
      const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), fMat);
      flash.userData.noOcclude = true;
      b.frame.add(flash);
      return { ...c, b, piston, conrod, bigEnd, flash, fMat, pMat, DECK: b.DECK };
    });

    // --- camshafts (two per head, half crank speed) --------------------------------------
    const cams = [];
    for (const b of bankFrames) {
      for (const sz of [-1, 1]) {
        const cam = new THREE.Group();
        cam.position.set(0, b.DECK + 0.21, sz * b.halfW * 0.5);
        b.frame.add(cam);
        const cs = rod(0.025, b.span[1] - b.span[0], camMat, 12);
        cs.rotation.z = -Math.PI / 2;
        cs.position.x = b.span[0];
        cam.add(cs);
        for (const n of b.cyls) {
          const cy = cyls[n - 1];
          for (const dx of [-0.06, 0.06]) {
            const lobe = beveledBox(0.04, 0.1, 0.07, camMat, 0.02);
            lobe.position.set(cy.x + dx, 0, 0);
            // lobe points down at that cylinder's intake/exhaust peak
            const peak = sz > 0 ? 97 : 622; // half-cycle angles of the peaks
            lobe.rotation.x = deg((-cy.c + peak) / 2);
            lobe.geometry = lobe.geometry.clone();
            lobe.geometry.translate(0, 0.035, 0);
            cam.add(lobe);
          }
        }
        cams.push(cam);
      }
    }

    // --- manifolds (shell) ------------------------------------------------------------------
    cfg.manifolds({ body, bankFrames, shell, DECK: bankFrames[0].DECK });

    // ghost bores + cams start hidden (sealed)
    for (const m of ghosts) m.visible = false;
    for (const c of cams) c.visible = false;

    function pose(theta, revealed) {
      crank.rotation.x = deg(theta);
      for (const p of parts) {
        const cyc = theta - p.c;
        const rel = deg(cyc); // pin angle relative to the bank axis
        const s = R * Math.sin(rel);
        const d = R * Math.cos(rel) + Math.sqrt(ROD_L * ROD_L - s * s);
        p.piston.position.set(p.x, d, 0);
        const pinP = new THREE.Vector3(p.x, R * Math.cos(rel), R * Math.sin(rel));
        aim(p.conrod, pinP, new THREE.Vector3(p.x, d, 0));
        p.bigEnd.position.copy(pinP);
        const crownTop = d + COMP_H;
        const gap = Math.max(0.01, p.DECK - crownTop);
        p.flash.position.set(p.x, crownTop + gap / 2, 0);
        p.flash.scale.set(boreR * 0.92, Math.max(0.02, gap / 2), boreR * 0.92);
        const f = revealed ? flashAt(cyc) : 0;
        p.fMat.opacity = f * 0.9;
        p.flash.visible = f > 0.01;
      }
      for (const cam of cams) cam.rotation.x = deg(theta / 2);
    }

    function setRevealed(on) {
      for (const m of shell) m.visible = !on;
      for (const m of ghosts) m.visible = on;
      for (const c of cams) c.visible = on;
    }

    return { g, body, crank, parts, pose, setRevealed, xMin, xMax, xMid, len, bankFrames, DECK: bankFrames[0].DECK };
  }

  // ============================================================================
  //  INLINE-SIX (left)
  // ============================================================================
  const I6_PITCH = 0.364;
  const i6c = [0, 480, 240, 600, 120, 360]; // firing 1-5-3-6-2-4
  const i6 = buildEngine({
    x: I6_X,
    R: 0.189,
    boreR: 0.164,
    pitch: I6_PITCH,
    pinLen: 0.11,
    crankcaseW: 0.62,
    timingCoverH: 1.55,
    timingCoverW: 0.5,
    cyls: [1, 2, 3, 4, 5, 6].map((n) => ({
      n,
      x: (3.5 - n) * I6_PITCH,
      alpha: 0,
      c: i6c[n - 1],
      psi: mod720(-i6c[n - 1]) % 360,
      pair: Math.min(n, 7 - n) - 1, // 1&6 -> 0, 2&5 -> 1, 3&4 -> 2
    })),
    banks: [{ alpha: 0, cyls: [1, 2, 3, 4, 5, 6] }],
    manifolds({ body, shell, DECK }) {
      // exhaust on the camera side: six primaries into one collector
      const y = CRANK_Y + DECK + 0.1;
      for (let n = 1; n <= 6; n++) {
        const x = (n - 3.5) * I6_PITCH;
        const pipe = tubeAlong(
          [
            [x, y, 0.3],
            [x, y - 0.06, 0.42],
            [x * 0.75 - 0.05, y - 0.38, 0.47],
            [x * 0.35 - 0.12, y - 0.62, 0.46],
          ],
          0.034,
          exhaustMat,
          { tubularSegments: 28, radialSegments: 10 },
        );
        body.add(pipe);
        shell.push(pipe);
        const flange = beveledBox(0.12, 0.09, 0.03, exhaustMat, 0.01);
        flange.position.set(x, y, 0.3);
        body.add(flange);
        shell.push(flange);
      }
      const coll = tubeAlong(
        [
          [-0.75, CRANK_Y + DECK - 0.55, 0.46],
          [-1.1, CRANK_Y + DECK - 0.62, 0.42],
          [-1.25, CRANK_Y + DECK - 0.75, 0.3],
        ],
        0.055,
        exhaustMat,
        { tubularSegments: 20, radialSegments: 12 },
      );
      body.add(coll);
      shell.push(coll);
      // intake on the far side: plenum + six runners
      const plenum = beveledBox(1.9, 0.2, 0.2, intakeMat, 0.06);
      plenum.position.set(0, CRANK_Y + DECK - 0.15, -0.55);
      body.add(plenum);
      shell.push(plenum);
      for (let n = 1; n <= 6; n++) {
        const x = (n - 3.5) * I6_PITCH;
        const r = tubeAlong(
          [
            [x, CRANK_Y + DECK + 0.1, -0.3],
            [x, CRANK_Y + DECK + 0.08, -0.45],
            [x, CRANK_Y + DECK - 0.06, -0.52],
          ],
          0.04,
          intakeMat,
          { tubularSegments: 16, radialSegments: 10 },
        );
        body.add(r);
        shell.push(r);
      }
    },
  });

  // ============================================================================
  //  V6 (right)
  // ============================================================================
  const V6_PITCH = 0.422;
  const V6_OFF = 0.073;
  const v6 = buildEngine({
    x: V6_X,
    R: 0.166,
    boreR: 0.188,
    pitch: V6_PITCH,
    pinLen: 0.1,
    crankcaseW: 0.86,
    timingCoverH: 1.45,
    timingCoverW: 1.2,
    cyls: [1, 2, 3, 4, 5, 6].map((n) => {
      const odd = n % 2 === 1;
      const pair = Math.floor((n - 1) / 2);
      const alpha = odd ? -30 : 30;
      const c = -30 + 120 * (n - 1);
      return { n, x: V6_PITCH * (1 - pair) + (odd ? V6_OFF : -V6_OFF), alpha, c, psi: alpha - c, pair };
    }),
    banks: [
      { alpha: -30, cyls: [1, 3, 5] },
      { alpha: 30, cyls: [2, 4, 6] },
    ],
    manifolds({ body, bankFrames, shell, DECK }) {
      // exhaust on each bank's outboard side, three primaries per bank
      for (const b of bankFrames) {
        const out = b.alpha > 0 ? 1 : -1; // bank-local +Z points outboard on +30
        for (const n of b.cyls) {
          const x = V6_PITCH * (1 - Math.floor((n - 1) / 2)) + (n % 2 ? V6_OFF : -V6_OFF);
          const pipe = tubeAlong(
            [
              [x, DECK + 0.08, out * 0.28],
              [x, DECK - 0.05, out * 0.4],
              [x * 0.6, DECK - 0.3, out * 0.44],
            ],
            0.034,
            exhaustMat,
            { tubularSegments: 20, radialSegments: 10 },
          );
          b.frame.add(pipe);
          shell.push(pipe);
        }
      }
      // intake plenum riding the valley
      const plenum = beveledBox(1.2, 0.2, 0.42, intakeMat, 0.08);
      plenum.position.set(0, CRANK_Y + DECK * Math.cos(deg(30)) + 0.33, 0);
      body.add(plenum);
      shell.push(plenum);
      const throttle = disc(0.09, 0.12, intakeMat, 28);
      throttle.rotation.z = Math.PI / 2;
      throttle.position.set(0.68, CRANK_Y + DECK * Math.cos(deg(30)) + 0.33, 0);
      body.add(throttle);
      shell.push(throttle);
    },
  });

  // ============================================================================
  //  FOLD / BALANCE / LENGTH overlays
  // ============================================================================
  const overlayMats = { fold: [], rock: [], dims: [] };

  // 60° bank-angle arc on the V6 (in the YZ plane at its front end)
  {
    const r = 1.05;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const a = deg(-30 + (60 * i) / 24);
      pts.push([v6.xMax + 0.05, CRANK_Y + Math.cos(a) * r, Math.sin(a) * r]);
    }
    const m = fadeGlow(ACCENT, 1.8);
    overlayMats.fold.push(m);
    const arc = tubeAlong(pts, 0.012, m, { tubularSegments: 40, radialSegments: 6 });
    arc.userData.noOcclude = true;
    v6.body.add(arc);
    for (const a of [-30, 30]) {
      const ln = rod(0.01, r, m, 6);
      ln.position.set(v6.xMax + 0.05, CRANK_Y, 0);
      ln.rotation.x = deg(a);
      ln.userData.noOcclude = true;
      v6.body.add(ln);
    }
    // the inline's single axis, for contrast
    const m2 = fadeGlow(ACCENT, 1.8);
    overlayMats.fold.push(m2);
    const ln2 = rod(0.01, 1.2, m2, 6);
    ln2.position.set(i6.xMax + 0.05, CRANK_Y, 0);
    ln2.userData.noOcclude = true;
    i6.body.add(ln2);
  }

  // rocking-couple arrows at the V6's two ends (scaled by the 2x-crank couple)
  const rockArrows = [];
  for (const end of [-1, 1]) {
    const m = fadeGlow(0xff5a4a, 1.8);
    overlayMats.rock.push(m);
    const a = new THREE.Group();
    // origin at the arrow's middle so flipping it keeps it on the same spot
    const shaftM = rod(0.035, 0.34, m, 12);
    shaftM.position.y = -0.27;
    a.add(shaftM);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 16), m);
    head.position.y = 0.17;
    a.add(head);
    a.position.set(end > 0 ? v6.xMax + 0.3 : v6.xMin - 0.3, CRANK_Y + 1.05, 0.2);
    a.traverse((o) => (o.userData.noOcclude = true));
    v6.g.add(a);
    rockArrows.push({ a, end });
  }

  // dimension bars over each cylinder row
  function dimBar(eng, x0, x1, y) {
    const m = fadeGlow(0xf2f4f6, 1.2);
    overlayMats.dims.push(m);
    const bar = rod(0.012, x1 - x0, m, 8);
    bar.rotation.z = -Math.PI / 2;
    bar.position.set(x0, y, 0.0);
    eng.g.add(bar);
    for (const x of [x0, x1]) {
      const tick = rod(0.012, 0.16, m, 8);
      tick.position.set(x, y - 0.08, 0);
      eng.g.add(tick);
    }
    [bar].forEach((o) => (o.userData.noOcclude = true));
  }
  const i6Row = [-2.5 * I6_PITCH - 0.164, 2.5 * I6_PITCH + 0.164];
  const v6Row = [-V6_PITCH - V6_OFF - 0.188, V6_PITCH + V6_OFF + 0.188];
  const DIM_Y = 2.25;
  dimBar(i6, i6Row[0], i6Row[1], DIM_Y);
  dimBar(v6, v6Row[0], v6Row[1], DIM_Y);

  // ============================================================================
  //  CALLOUTS (parented inside each engine, so they follow the yaw)
  // ============================================================================
  const i6Top = CRANK_Y + i6.DECK + 0.4;
  const v6Deck = v6.DECK;
  labels.add('exterior', i6.body, 'One long head — six in a row', [0.5, i6Top, 0.05], 70, 70);
  labels.add('exterior', v6.bankFrames[1].frame, 'Two banks of three', [0.2, v6Deck + 0.4, 0.05], 60, 70);

  labels.add('inside', i6.body, 'Fires 1-5-3-6-2-4', [0.2, CRANK_Y + i6.DECK + 0.1, 0], 75, 80);
  labels.add('inside', v6.body, 'Fires 1-2-3-4-5-6', [0.0, CRANK_Y + v6Deck * 0.87 + 0.42, 0], 70, 60);
  labels.add('inside', i6.body, 'Crankshaft', [0.75, CRANK_Y, 0.05], -45, 60);

  labels.add('fold', i6.body, 'One straight column', [i6.xMax + 0.05, CRANK_Y + 1.1, 0], 80, 50);
  labels.add('fold', v6.body, '60° between the banks', [v6.xMax + 0.05, CRANK_Y + 1.05, 0], 60, 60);

  labels.add('balance', i6.body, 'Mirror pairs: 1-6 · 2-5 · 3-4', [0.2, CRANK_Y + i6.DECK - 0.05, 0.05], 80, 90);
  labels.add('balance', v6.g, 'Rocking couple (exaggerated)', [v6.xMax + 0.3, CRANK_Y + 1.3, 0.2], 70, 70);
  labels.add('balance', v6.body, 'Crank counterweights', [-0.3, CRANK_Y - 0.05, 0.12], -40, 70);

  labels.add('length', i6.g, '~54 cm cylinder row', [0, DIM_Y, 0], 70, 70);
  labels.add('length', v6.g, '~34 cm cylinder row', [0, DIM_Y, 0], 70, 70);

  // ============================================================================
  //  POSE
  // ============================================================================
  // overlay meshes collected ONCE (apply() runs every frame)
  const overlayMeshes = { fold: [], dims: [] };
  for (const root of [i6.g, v6.g]) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (overlayMats.fold.includes(o.material)) overlayMeshes.fold.push(o);
      if (overlayMats.dims.includes(o.material)) overlayMeshes.dims.push(o);
    });
  }

  const state = { theta: 0, reveal: 0, yaw: 0, pairGlow: 0, rock: 0, dims: 0 };
  const pairCol = PAIR_COLORS.map((c) => new THREE.Color(c));

  function apply() {
    const revealed = clamp01(state.reveal) > 0.5;
    i6.setRevealed(revealed);
    v6.setRevealed(revealed);
    i6.pose(state.theta, revealed);
    v6.pose(state.theta, revealed);

    const yaw = -clamp01(state.yaw) * (Math.PI / 2);
    i6.g.rotation.y = yaw;
    v6.g.rotation.y = yaw;

    // inline-six mirror pairs
    const pg = clamp01(state.pairGlow);
    for (const p of i6.parts) {
      p.pMat.emissive.copy(pairCol[p.pair]);
      p.pMat.emissiveIntensity = pg * 1.1;
      p.pMat.color.set(0xd5d8dc).lerp(pairCol[p.pair], pg * 0.6);
    }

    // V6 rocking couple — exaggerated pitch of the body, at crank speed
    const rk = clamp01(state.rock);
    const s = Math.sin(deg(state.theta));
    v6.body.rotation.z = rk * 0.05 * s;
    for (const ra of rockArrows) {
      const k = ra.end * s;
      ra.a.scale.set(1, Math.abs(k) < 0.05 ? 0.05 : Math.abs(k), 1);
      ra.a.rotation.z = k >= 0 ? 0 : Math.PI;
      ra.a.visible = rk > 0.5;
    }
    for (const m of overlayMats.rock) m.opacity = rk > 0.5 ? 0.95 : 0;

    for (const m of overlayMats.fold) m.opacity = clamp01(state.yaw) * 0.95;
    for (const m of overlayMats.dims) m.opacity = clamp01(state.dims) * 0.95;
    // hide faded overlays outright (GTAO draws opacity-0 meshes)
    for (const m of overlayMeshes.fold) m.visible = state.yaw > 0.01;
    for (const m of overlayMeshes.dims) m.visible = state.dims > 0.01;
  }
  apply();

  return {
    group,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: {
      i6: i6.g,
      v6: v6.g,
      i6Crank: i6.crank,
      v6Crank: v6.crank,
      i6Piston: i6.parts[0].piston,
      v6Piston: v6.parts[0].piston,
    },
  };
}
