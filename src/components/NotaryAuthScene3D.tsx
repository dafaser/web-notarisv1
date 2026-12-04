import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createGuillocheSealTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep emerald radial gradient base
  const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, size * 0.49);
  grad.addColorStop(0, '#1a7f70');
  grad.addColorStop(0.58, '#0f4c45');
  grad.addColorStop(1, '#082529');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric notary guilloche rings
  ctx.strokeStyle = 'rgba(232, 199, 123, 0.55)';
  [215, 198, 162, 124].forEach((r, idx) => {
    ctx.lineWidth = idx === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Fine radial rosette wave
  ctx.strokeStyle = 'rgba(245, 217, 146, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i <= 360; i += 1) {
    const rad = (i * Math.PI) / 180;
    const wave = 143 + Math.sin(rad * 24) * 10;
    const x = cx + Math.cos(rad) * wave;
    const y = cy + Math.sin(rad) * wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // Radial precision ticks
  ctx.strokeStyle = 'rgba(245, 217, 146, 0.48)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 48; i += 1) {
    const angle = (i / 48) * Math.PI * 2;
    const r0 = i % 4 === 0 ? 174 : 182;
    const r1 = 194;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
    ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.stroke();
  }

  // Stylized centered scales silhouette emblem in brushed gold
  ctx.strokeStyle = '#f2d388';
  ctx.fillStyle = '#f2d388';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  // Pillar
  ctx.beginPath();
  ctx.moveTo(cx, cy - 58);
  ctx.lineTo(cx, cy + 54);
  ctx.stroke();
  // Base arc
  ctx.beginPath();
  ctx.moveTo(cx - 32, cy + 54);
  ctx.lineTo(cx + 32, cy + 54);
  ctx.stroke();
  // Crossbar
  ctx.beginPath();
  ctx.moveTo(cx - 56, cy - 30);
  ctx.lineTo(cx + 56, cy - 30);
  ctx.stroke();
  // Left & right pans
  [-56, 56].forEach((dx) => {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 30);
    ctx.lineTo(cx + dx - 18, cy + 12);
    ctx.moveTo(cx + dx, cy - 30);
    ctx.lineTo(cx + dx + 18, cy + 12);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + dx, cy + 12, 19, 0, Math.PI, false);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFolioTexture(maxAnisotropy: number, accentHex: string): THREE.CanvasTexture {
  const w = 256;
  const h = 340;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Soft frosted ivory-slate surface
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#f4f8f9');
  bg.addColorStop(1, '#dce9ec');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Thin crisp border frame
  ctx.strokeStyle = 'rgba(18, 105, 94, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Abstract formal letterhead emblem bars
  ctx.fillStyle = '#172A3A';
  ctx.fillRect(68, 36, 120, 8);
  ctx.fillStyle = 'rgba(23, 42, 58, 0.35)';
  ctx.fillRect(88, 52, 80, 4);

  // Accent rule
  ctx.fillStyle = accentHex;
  ctx.fillRect(32, 70, w - 64, 3);

  // Abstract document lines
  ctx.fillStyle = 'rgba(23, 42, 58, 0.22)';
  [96, 114, 132, 162, 180, 198, 216].forEach((y, idx) => {
    const lineW = idx === 2 || idx === 6 ? 120 : w - 72;
    ctx.fillRect(36, y, lineW, 5);
  });

  // Abstract seal stamp circle at bottom-right
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w - 64, h - 62, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - 64, h - 62, 14, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(3, 12, 18, 0.72)');
  grad.addColorStop(0.55, 'rgba(6, 20, 28, 0.28)');
  grad.addColorStop(1, 'rgba(6, 20, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function NotaryAuthScene3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let disposed = false;
    let frameId = 0;

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(resource: T): T => {
      disposables.push(resource);
      return resource;
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1f2a);
    scene.fog = new THREE.FogExp2(0x0b1f2a, 0.045);

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 260);
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 8.2);
    camera.lookAt(0, 0.05, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Procedural Studio Environment Map for rich brushed metal reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    track(envTarget);
    pmremGenerator.dispose();

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // 3-Point Studio Lighting Rig (warm golden key + cool teal hemisphere + emerald rim)
    const hemiLight = new THREE.HemisphereLight(0x8de0d6, 0x091620, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(5.5, 6.5, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x28c7b0, 14, 18, 2);
    rimLight.position.set(-4.5, 2.2, -3.2);
    scene.add(rimLight);

    const warmFillLight = new THREE.PointLight(0xe8b95a, 7, 16, 2);
    warmFillLight.position.set(4.2, -2.5, 2.5);
    scene.add(warmFillLight);

    // =========================================================================
    // PBR MATERIALS LIBRARY (varied roughness >= 0.25 across adjacent parts)
    // =========================================================================
    const brushedGoldMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6bf67,
        metalness: 0.92,
        roughness: 0.18,
        clearcoat: 0.45,
        clearcoatRoughness: 0.14,
      }),
    );

    const darkBronzeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x6f552b,
        metalness: 0.78,
        roughness: 0.46,
      }),
    );

    const satinTealMetalMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x167c6f,
        metalness: 0.72,
        roughness: 0.28,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2,
      }),
    );

    const pearlPlatinumMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd6e6ea,
        metalness: 0.85,
        roughness: 0.22,
      }),
    );

    const obsidianPedestalMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0d2633,
        metalness: 0.35,
        roughness: 0.58,
      }),
    );

    const sealTexture = track(createGuillocheSealTexture(maxAnisotropy));
    const sealFaceMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sealTexture,
        metalness: 0.32,
        roughness: 0.36,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      }),
    );

    const folioTexGold = track(createFolioTexture(maxAnisotropy, '#c89b3c'));
    const folioTexTeal = track(createFolioTexture(maxAnisotropy, '#12695E'));

    // =========================================================================
    // HERO COMPOSITE 3D NOTARY SCULPTURE (12+ PROCEDURAL PARTS)
    // =========================================================================
    const heroRoot = new THREE.Group();
    heroRoot.position.set(0, 0.15, 0);
    scene.add(heroRoot);

    // 1. Central LatheGeometry Stepped Medallion Body
    const medallionProfile = [
      new THREE.Vector2(0.0, -0.22),
      new THREE.Vector2(1.02, -0.22),
      new THREE.Vector2(1.16, -0.14),
      new THREE.Vector2(1.22, -0.04),
      new THREE.Vector2(1.22, 0.04),
      new THREE.Vector2(1.16, 0.14),
      new THREE.Vector2(1.02, 0.22),
      new THREE.Vector2(0.0, 0.22),
    ];
    const medallionGeo = track(new THREE.LatheGeometry(medallionProfile, 48));
    medallionGeo.rotateX(Math.PI / 2);
    const medallionBody = new THREE.Mesh(medallionGeo, brushedGoldMat);
    medallionBody.castShadow = !isSoftwareGl;
    medallionBody.receiveShadow = !isSoftwareGl;

    const coreGroup = new THREE.Group();
    coreGroup.add(medallionBody);

    // Front & back engraved guilloché seal faces (offset slightly to prevent Z-fighting)
    const faceGeo = track(new THREE.CircleGeometry(0.98, 48));
    const frontFace = new THREE.Mesh(faceGeo, sealFaceMat);
    frontFace.position.z = 0.232;
    coreGroup.add(frontFace);

    const backFace = new THREE.Mesh(faceGeo, sealFaceMat);
    backFace.rotation.y = Math.PI;
    backFace.position.z = -0.232;
    coreGroup.add(backFace);

    // Chamfered bronze inner collar rings on both sides
    const collarGeo = track(new THREE.TorusGeometry(1.01, 0.055, 16, 48));
    const frontCollar = new THREE.Mesh(collarGeo, darkBronzeMat);
    frontCollar.position.z = 0.21;
    coreGroup.add(frontCollar);

    const backCollar = new THREE.Mesh(collarGeo, darkBronzeMat);
    backCollar.position.z = -0.21;
    coreGroup.add(backCollar);

    // 12 radial notched teeth accents around the medallion rim
    const notchGeo = track(new THREE.BoxGeometry(0.09, 0.14, 0.22));
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const notch = new THREE.Mesh(notchGeo, brushedGoldMat);
      notch.position.set(Math.cos(angle) * 1.21, Math.sin(angle) * 1.21, 0);
      notch.rotation.z = angle + Math.PI / 2;
      coreGroup.add(notch);
    }

    heroRoot.add(coreGroup);

    // 2. Three Interlocking Gyroscopic Orbital Rings with Satellite Nodes
    const ringGroupOuter = new THREE.Group();
    const outerRingGeo = track(new THREE.TorusGeometry(1.92, 0.036, 18, 96));
    const outerRingMesh = new THREE.Mesh(outerRingGeo, brushedGoldMat);
    ringGroupOuter.add(outerRingMesh);

    const nodeGeo = track(new THREE.SphereGeometry(0.085, 18, 18));
    [0, Math.PI].forEach((a) => {
      const node = new THREE.Mesh(nodeGeo, pearlPlatinumMat);
      node.position.set(Math.cos(a) * 1.92, Math.sin(a) * 1.92, 0);
      ringGroupOuter.add(node);
    });
    heroRoot.add(ringGroupOuter);

    const ringGroupMid = new THREE.Group();
    const midRingGeo = track(new THREE.TorusGeometry(1.62, 0.044, 18, 84));
    const midRingMesh = new THREE.Mesh(midRingGeo, satinTealMetalMat);
    ringGroupMid.add(midRingMesh);

    const midNodeGeo = track(new THREE.OctahedronGeometry(0.095, 0));
    [Math.PI / 2, (3 * Math.PI) / 2].forEach((a) => {
      const node = new THREE.Mesh(midNodeGeo, brushedGoldMat);
      node.position.set(Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0);
      ringGroupMid.add(node);
    });
    heroRoot.add(ringGroupMid);

    const ringGroupInner = new THREE.Group();
    const innerRingGeo = track(new THREE.TorusGeometry(2.26, 0.018, 12, 96));
    const innerRingMesh = new THREE.Mesh(innerRingGeo, pearlPlatinumMat);
    ringGroupInner.add(innerRingMesh);
    heroRoot.add(ringGroupInner);

    // 3. Sculpted Golden Scales Finial Floating Gracefully Above Core
    const scalesCrown = new THREE.Group();
    scalesCrown.position.set(0, 1.56, 0);

    const spireGeo = track(new THREE.CylinderGeometry(0.028, 0.052, 0.56, 16));
    const spire = new THREE.Mesh(spireGeo, brushedGoldMat);
    scalesCrown.add(spire);

    const finialTipGeo = track(new THREE.OctahedronGeometry(0.075, 0));
    const finialTip = new THREE.Mesh(finialTipGeo, pearlPlatinumMat);
    finialTip.position.y = 0.34;
    scalesCrown.add(finialTip);

    const beamPivot = new THREE.Group();
    beamPivot.position.y = 0.2;
    const beamGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 1.12, 14));
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, brushedGoldMat);
    beamPivot.add(beam);

    // Hanging left & right sculpted scale pans (LatheGeometry bowls)
    const panProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.12, 0.01),
      new THREE.Vector2(0.2, 0.055),
      new THREE.Vector2(0.22, 0.075),
      new THREE.Vector2(0.18, 0.075),
      new THREE.Vector2(0.1, 0.03),
      new THREE.Vector2(0.0, 0.025),
    ];
    const panGeo = track(new THREE.LatheGeometry(panProfile, 24));
    const cordGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 8));

    const leftPanGroup = new THREE.Group();
    leftPanGroup.position.set(-0.52, 0, 0);
    const leftCord = new THREE.Mesh(cordGeo, pearlPlatinumMat);
    leftCord.position.y = -0.18;
    leftPanGroup.add(leftCord);
    const leftPan = new THREE.Mesh(panGeo, satinTealMetalMat);
    leftPan.position.y = -0.39;
    leftPanGroup.add(leftPan);
    beamPivot.add(leftPanGroup);

    const rightPanGroup = new THREE.Group();
    rightPanGroup.position.set(0.52, 0, 0);
    const rightCord = new THREE.Mesh(cordGeo, pearlPlatinumMat);
    rightCord.position.y = -0.18;
    rightPanGroup.add(rightCord);
    const rightPan = new THREE.Mesh(panGeo, satinTealMetalMat);
    rightPan.position.y = -0.39;
    rightPanGroup.add(rightPan);
    beamPivot.add(rightPanGroup);

    scalesCrown.add(beamPivot);
    heroRoot.add(scalesCrown);

    // 4. Three Orbiting Glossy 3D Document Folios
    const folioGeo = track(new THREE.BoxGeometry(0.76, 1.02, 0.028));
    const folioEdgeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe6bf67,
        metalness: 0.88,
        roughness: 0.25,
      }),
    );

    const folioConfigs = [
      { radius: 2.72, yBase: 0.58, yTilt: 0.72, speed: 0.34, phase: 0.65, tex: folioTexGold },
      { radius: 2.88, yBase: -0.52, yTilt: -0.68, speed: 0.28, phase: 2.75, tex: folioTexTeal },
      { radius: 2.64, yBase: 0.16, yTilt: 0.88, speed: 0.31, phase: 4.85, tex: folioTexGold },
    ];

    const folios: Array<{
      mesh: THREE.Mesh;
      radius: number;
      yBase: number;
      yTilt: number;
      speed: number;
      phase: number;
    }> = [];

    for (const cfg of folioConfigs) {
      const faceMat = track(
        new THREE.MeshPhysicalMaterial({
          map: cfg.tex,
          metalness: 0.08,
          roughness: 0.24,
          clearcoat: 0.75,
          clearcoatRoughness: 0.15,
        }),
      );
      const mesh = new THREE.Mesh(folioGeo, [
        folioEdgeMat,
        folioEdgeMat,
        folioEdgeMat,
        folioEdgeMat,
        faceMat,
        faceMat,
      ]);
      mesh.castShadow = !isSoftwareGl;
      scene.add(mesh);
      folios.push({ mesh, ...cfg });
    }

    // 5. Grounded Pedestal Reflection Base + Soft Radial Contact Shadow
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -2.55, 0);

    const shadowTex = track(createContactShadowTexture());
    const shadowPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(4.8, 4.8)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.78,
        }),
      ),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    pedestalGroup.add(shadowPlane);

    const pedestalDisc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.75, 1.92, 0.12, 48)),
      obsidianPedestalMat,
    );
    pedestalDisc.position.y = -0.06;
    pedestalDisc.receiveShadow = !isSoftwareGl;
    pedestalGroup.add(pedestalDisc);

    const pedestalRim = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.76, 0.022, 12, 64)),
      brushedGoldMat,
    );
    pedestalRim.rotation.x = Math.PI / 2;
    pedestalRim.position.y = 0.0;
    pedestalGroup.add(pedestalRim);

    scene.add(pedestalGroup);

    // 6. Instanced Ambient Golden & Mint Dust Motes (48 instances)
    const PARTICLE_COUNT = 48;
    const moteGeo = track(new THREE.OctahedronGeometry(0.036, 0));
    const moteMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x359f90,
        emissiveIntensity: 0.45,
        metalness: 0.8,
        roughness: 0.25,
      }),
    );
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, PARTICLE_COUNT);
    motes.frustumCulled = false;

    const moteSeeds = Array.from({ length: PARTICLE_COUNT }, (_, idx) => {
      const t = (idx / PARTICLE_COUNT) * Math.PI * 2;
      const radius = 1.9 + ((idx * 37) % 100) / 42;
      const yOffset = -2.2 + ((idx * 53) % 100) / 22;
      const speed = 0.18 + ((idx * 19) % 100) / 380;
      const scale = 0.65 + ((idx * 29) % 100) / 140;
      const isGold = idx % 2 === 0;
      _color.setHex(isGold ? 0xf2cf78 : 0x62e1cc);
      motes.setColorAt(idx, _color);
      return { angle: t, radius, yOffset, speed, scale };
    });
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    scene.add(motes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Responsive camera framing so mobile brand header never overlaps the sculpture
    let viewportHeight = height;
    const getCameraFraming = (h: number) => {
      const isCompact = h < 420;
      return {
        camZ: isCompact ? 9.8 : 7.8,
        camBaseY: isCompact ? 0.65 : 0.35,
        lookAtY: isCompact ? 0.52 : -0.1,
      };
    };

    const initialFraming = getCameraFraming(viewportHeight);
    camera.position.set(0, initialFraming.camBaseY, initialFraming.camZ);
    camera.lookAt(0, initialFraming.lookAtY, 0);

    // Interactive pointer parallax state (smoothly damped inside render loop)
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };

    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointerTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTarget.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.max(Math.floor(entry.contentRect.width), 1);
        const nextH = Math.max(Math.floor(entry.contentRect.height), 1);
        viewportHeight = nextH;
        const framing = getCameraFraming(nextH);
        camera.aspect = nextW / nextH;
        camera.position.z = framing.camZ;
        camera.lookAt(0, framing.lookAtY, 0);
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH, false);
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    const startTime = performance.now();
    let lastTime = startTime;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;
      const t = (now - startTime) / 1000;

      // Silky exponential damping toward pointer
      pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 4.2, dt);
      pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 4.2, dt);

      // Weightless breathing & floating hero sculpture
      heroRoot.position.y = 0.16 + Math.sin(t * 1.15) * 0.16;
      heroRoot.rotation.y = pointerCurrent.x * 0.36 + Math.sin(t * 0.42) * 0.14;
      heroRoot.rotation.x = pointerCurrent.y * 0.22 + Math.cos(t * 0.5) * 0.06;

      // Central medallion slow dignified swivel
      coreGroup.rotation.y = Math.sin(t * 0.65) * 0.55 + t * 0.22;
      coreGroup.rotation.z = Math.sin(t * 0.55) * 0.06;

      // Fluid multi-axis gyroscopic ring orbits (never stiff!)
      ringGroupOuter.rotation.x = 0.68 + Math.sin(t * 0.58) * 0.35;
      ringGroupOuter.rotation.y = t * 0.44;
      ringGroupOuter.rotation.z = Math.cos(t * 0.41) * 0.25;

      ringGroupMid.rotation.x = -0.75 + Math.cos(t * 0.64) * 0.32;
      ringGroupMid.rotation.y = -t * 0.58;
      ringGroupMid.rotation.z = Math.sin(t * 0.52) * 0.3;

      ringGroupInner.rotation.x = 1.15 + Math.sin(t * 0.38) * 0.22;
      ringGroupInner.rotation.y = t * 0.24;

      // Gentle living pendulum sway on the golden scales finial
      const sway = Math.sin(t * 1.25) * 0.11;
      beamPivot.rotation.z = sway;
      leftPanGroup.rotation.z = -sway;
      rightPanGroup.rotation.z = -sway;
      scalesCrown.rotation.y = -heroRoot.rotation.y * 0.45 + Math.sin(t * 0.4) * 0.22;

      // Orbiting 3D document folios in tilted elliptical arcs that frame the seal cleanly
      for (let i = 0; i < folios.length; i += 1) {
        const f = folios[i];
        const angle = t * f.speed + f.phase;
        f.mesh.position.set(
          Math.cos(angle) * f.radius,
          f.yBase + Math.sin(angle) * f.yTilt + Math.sin(t * 1.05 + f.phase) * 0.16,
          Math.sin(angle) * (f.radius * 0.56) - 0.55,
        );
        f.mesh.rotation.y = -angle + Math.PI / 2 + Math.sin(t * 0.7 + i) * 0.2;
        f.mesh.rotation.x = Math.sin(t * 0.8 + f.phase) * 0.16;
        f.mesh.rotation.z = Math.cos(t * 0.65 + f.phase) * 0.12;
      }

      // Helical drifting ambient motes
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const s = moteSeeds[i];
        const a = s.angle + t * s.speed;
        const y = ((s.yOffset + t * 0.24 + 2.6) % 5.2) - 2.6;
        const pulse = s.scale * (0.82 + Math.sin(t * 2.1 + i) * 0.22);
        _dummy.position.set(Math.cos(a) * s.radius, y, Math.sin(a) * s.radius - 0.4);
        _dummy.rotation.set(t * 0.6 + i, t * 0.9 + i, 0);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Subtle living camera drift following pointer
      const framing = getCameraFraming(viewportHeight);
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        pointerCurrent.x * 0.55,
        3.0,
        dt,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        framing.camBaseY - pointerCurrent.y * 0.35,
        3.0,
        dt,
      );
      camera.position.z = THREE.MathUtils.damp(camera.position.z, framing.camZ, 4.0, dt);
      camera.lookAt(0, framing.lookAtY, 0);

      // Gentle breathing pulse on contact shadow
      const shadowScale = 1 - Math.sin(t * 1.15) * 0.05;
      shadowPlane.scale.setScalar(shadowScale);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      resizeObserver.disconnect();
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full" aria-hidden="true" />;
}
