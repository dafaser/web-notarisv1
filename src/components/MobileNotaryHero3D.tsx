import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface MobileNotaryHero3DProps {
  onWebGLUnavailable?: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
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

function createDarkMarbleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.45, size * 0.4, 20, size / 2, size / 2, size * 0.55);
  grad.addColorStop(0, '#133944');
  grad.addColorStop(0.65, '#09222C');
  grad.addColorStop(1, '#04141B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle organic marble veins in pale silver-teal and faint gold
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i += 1) {
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(214, 183, 122, 0.16)' : 'rgba(168, 192, 199, 0.14)';
    ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.1;
    ctx.beginPath();
    let x = (i * 47) % size;
    let y = (i * 31) % size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s += 1) {
      x += Math.cos(i * 1.4 + s * 0.9) * 78;
      y += Math.sin(i * 0.9 + s * 1.3) * 66;
      ctx.quadraticCurveTo(x - 24, y + 18, x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createStampSealFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.5);
  grad.addColorStop(0, '#125F54');
  grad.addColorStop(0.7, '#063C36');
  grad.addColorStop(1, '#031D20');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Outer brass rings
  ctx.strokeStyle = '#E5C687';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(229, 198, 135, 0.6)';
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp gold scales emblem in center
  ctx.strokeStyle = '#F2D694';
  ctx.fillStyle = '#F2D694';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 42);
  ctx.lineTo(cx, cy + 38);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 24, cy + 38);
  ctx.lineTo(cx + 24, cy + 38);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 44, cy - 22);
  ctx.lineTo(cx + 44, cy - 22);
  ctx.stroke();

  [-44, 44].forEach((dx) => {
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 22);
    ctx.lineTo(cx + dx - 14, cy + 10);
    ctx.moveTo(cx + dx, cy - 22);
    ctx.lineTo(cx + dx + 14, cy + 10);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + dx, cy + 10, 14, 0, Math.PI, false);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createGlassDocumentTexture(
  variant: 'signature' | 'verified' | 'financial',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = variant === 'financial' ? 184 : 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Semi-transparent teal-slate frosted glass surface
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, 'rgba(22, 108, 98, 0.56)');
  bg.addColorStop(0.55, 'rgba(11, 46, 56, 0.58)');
  bg.addColorStop(1, 'rgba(6, 30, 38, 0.68)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Glowing specular border
  ctx.strokeStyle = variant === 'signature' ? 'rgba(110, 231, 210, 0.72)' : 'rgba(25, 184, 154, 0.56)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  if (variant === 'signature') {
    // Formal letterhead accent bar
    ctx.fillStyle = 'rgba(214, 183, 122, 0.85)';
    ctx.fillRect(30, 34, 86, 6);
    ctx.fillStyle = 'rgba(245, 248, 250, 0.42)';
    ctx.fillRect(30, 48, 56, 4);

    // Horizontal legal clause lines
    ctx.fillStyle = 'rgba(220, 242, 238, 0.58)';
    [82, 104, 126, 148, 170].forEach((yPos, idx) => {
      const len = idx === 2 ? 155 : idx === 4 ? 132 : 196;
      ctx.fillRect(30, yPos, len, 6);
    });

    // Golden calligraphic digital signature stroke
    ctx.strokeStyle = '#F2D694';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, 252);
    ctx.bezierCurveTo(64, 212, 80, 266, 98, 236);
    ctx.bezierCurveTo(116, 206, 126, 258, 154, 242);
    ctx.quadraticCurveTo(176, 230, 208, 246);
    ctx.stroke();

    // Subtle signature line
    ctx.strokeStyle = 'rgba(168, 192, 199, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(42, 272);
    ctx.lineTo(212, 272);
    ctx.stroke();
  } else if (variant === 'verified') {
    ctx.fillStyle = 'rgba(220, 242, 238, 0.5)';
    [40, 62, 84, 106, 128].forEach((yPos, idx) => {
      ctx.fillRect(28, yPos, idx % 2 === 0 ? 186 : 148, 6);
    });

    // Verified checkmark badge ring
    ctx.strokeStyle = '#4EE5C8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, 224, 34, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 15, 224);
    ctx.lineTo(w / 2 - 4, 236);
    ctx.lineTo(w / 2 + 18, 212);
    ctx.stroke();
  } else {
    // Minimalist financial bar & profit trend card
    ctx.fillStyle = 'rgba(214, 183, 122, 0.72)';
    ctx.fillRect(24, 24, 92, 6);
    ctx.fillStyle = 'rgba(245, 248, 250, 0.36)';
    ctx.fillRect(24, 38, 60, 4);

    const bars = [44, 68, 56, 86, 98];
    bars.forEach((bh, idx) => {
      const bx = 30 + idx * 40;
      const by = h - 26 - bh;
      ctx.fillStyle = idx === bars.length - 1 ? '#19B89A' : 'rgba(168, 192, 199, 0.52)';
      ctx.fillRect(bx, by, 22, bh);
    });

    // Gold trend overlay line
    ctx.strokeStyle = '#E6BF67';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(40, 108);
    ctx.lineTo(80, 82);
    ctx.lineTo(120, 92);
    ctx.lineTo(160, 62);
    ctx.lineTo(202, 48);
    ctx.stroke();
  }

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
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(3, 18, 24, 0.8)');
  grad.addColorStop(0.5, 'rgba(18, 105, 94, 0.28)');
  grad.addColorStop(1, 'rgba(3, 18, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function MobileNotaryHero3D({ onWebGLUnavailable }: MobileNotaryHero3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const unavailableCallbackRef = useRef(onWebGLUnavailable);
  unavailableCallbackRef.current = onWebGLUnavailable;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      unavailableCallbackRef.current?.();
      return;
    }

    let disposed = false;
    let frameId = 0;

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(res: T): T => {
      disposables.push(res);
      return res;
    };

    const scene = new THREE.Scene();
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    // Adaptive pixel ratio capped for mobile GPUs
    const deviceCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const maxDpr = deviceCores <= 4 ? 1.5 : 2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));

    const width = Math.max(container.clientWidth, 280);
    const height = Math.max(container.clientHeight, 160);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 0.95, 7.35);
    camera.lookAt(0, 0.12, 0);

    // Studio PBR environment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    track(envTarget);
    pmremGenerator.dispose();

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

    // 3-Point Studio Lighting (warm gold key + cool emerald fill + teal rim)
    const hemiLight = new THREE.HemisphereLight(0x88dfd0, 0x05151d, 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0d4, 2.3);
    keyLight.position.set(4.5, 6.2, 5.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const emeraldRimLight = new THREE.PointLight(0x19b89a, 11, 16, 2);
    emeraldRimLight.position.set(-4.0, 2.0, -2.5);
    scene.add(emeraldRimLight);

    const warmGoldFill = new THREE.PointLight(0xd6b77a, 6.5, 14, 2);
    warmGoldFill.position.set(3.8, -0.6, 2.8);
    scene.add(warmGoldFill);

    // =========================================================================
    // PBR MATERIALS LIBRARY (distinct roughness contrast across adjacent parts)
    // =========================================================================
    const brushedGoldMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd9b872,
        metalness: 0.92,
        roughness: 0.18,
        clearcoat: 0.55,
        clearcoatRoughness: 0.12,
      }),
    );

    const darkEmeraldCollarMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x084f46,
        metalness: 0.42,
        roughness: 0.48,
      }),
    );

    const marbleTex = track(createDarkMarbleTexture(maxAnisotropy));
    const darkMarbleMat = track(
      new THREE.MeshPhysicalMaterial({
        map: marbleTex,
        metalness: 0.18,
        roughness: 0.34,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
      }),
    );

    const stampSealTex = track(createStampSealFaceTexture(maxAnisotropy));
    const stampFaceMat = track(
      new THREE.MeshPhysicalMaterial({
        map: stampSealTex,
        metalness: 0.35,
        roughness: 0.32,
        clearcoat: 0.8,
        clearcoatRoughness: 0.14,
      }),
    );

    const docSignTex = track(createGlassDocumentTexture('signature', maxAnisotropy));
    const docVerifiedTex = track(createGlassDocumentTexture('verified', maxAnisotropy));
    const docFinanceTex = track(createGlassDocumentTexture('financial', maxAnisotropy));

    const makeGlassPanelMat = (tex: THREE.CanvasTexture) =>
      track(
        new THREE.MeshPhysicalMaterial({
          map: tex,
          transparent: true,
          opacity: 0.92,
          metalness: 0.12,
          roughness: 0.18,
          clearcoat: 0.9,
          clearcoatRoughness: 0.1,
          side: THREE.DoubleSide,
        }),
      );

    const glassEdgeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x45d6ba,
        emissive: 0x12695e,
        emissiveIntensity: 0.6,
        metalness: 0.75,
        roughness: 0.25,
      }),
    );

    // =========================================================================
    // HERO SCENE COMPOSITION
    // =========================================================================
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // 1. Dark Veined Marble Pedestal Base (Centerpiece Stage)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0.18, -0.82, 0.22);

    const shadowTex = track(createContactShadowTexture());
    const contactShadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(4.2, 3.2)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.72,
        }),
      ),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = -0.14;
    pedestalGroup.add(contactShadow);

    const plinthProfile = [
      new THREE.Vector2(0, -0.14),
      new THREE.Vector2(1.42, -0.14),
      new THREE.Vector2(1.46, -0.05),
      new THREE.Vector2(1.42, 0.04),
      new THREE.Vector2(1.36, 0.08),
      new THREE.Vector2(0, 0.08),
    ];
    const plinthGeo = track(new THREE.LatheGeometry(plinthProfile, 40));
    const plinthMesh = new THREE.Mesh(plinthGeo, darkMarbleMat);
    plinthMesh.receiveShadow = !isSoftwareGl;
    pedestalGroup.add(plinthMesh);

    const plinthRim = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.41, 0.018, 10, 48)),
      brushedGoldMat,
    );
    plinthRim.rotation.x = Math.PI / 2;
    plinthRim.position.y = 0.06;
    pedestalGroup.add(plinthRim);

    worldGroup.add(pedestalGroup);

    // 2. Centerpiece Notary Stamp (5-Part Composite Sculptural Model)
    const stampGroup = new THREE.Group();
    stampGroup.position.set(0.18, -0.74, 0.28);

    // Turned brass stamp handle profile (LatheGeometry)
    const handleProfile = [
      new THREE.Vector2(0, 0.28),
      new THREE.Vector2(0.42, 0.28),
      new THREE.Vector2(0.36, 0.42),
      new THREE.Vector2(0.2, 0.56),
      new THREE.Vector2(0.14, 0.78),
      new THREE.Vector2(0.18, 0.96),
      new THREE.Vector2(0.29, 1.14),
      new THREE.Vector2(0.28, 1.3),
      new THREE.Vector2(0.17, 1.42),
      new THREE.Vector2(0, 1.45),
    ];
    const handleGeo = track(new THREE.LatheGeometry(handleProfile, 32));
    const handleMesh = new THREE.Mesh(handleGeo, brushedGoldMat);
    handleMesh.castShadow = !isSoftwareGl;
    stampGroup.add(handleMesh);

    // Emerald collar ring separating handle and stamp base
    const collarMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.45, 0.48, 0.14, 32)),
      darkEmeraldCollarMat,
    );
    collarMesh.position.y = 0.21;
    stampGroup.add(collarMesh);

    // Tilted circular seal head facing slightly toward viewer so emblem shines
    const sealHead = new THREE.Group();
    sealHead.position.set(0, 0.14, 0.06);
    sealHead.rotation.x = -0.34;

    const sealRim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.56, 0.56, 0.12, 36)),
      brushedGoldMat,
    );
    sealRim.rotation.x = Math.PI / 2;
    sealRim.castShadow = !isSoftwareGl;
    sealHead.add(sealRim);

    const sealFace = new THREE.Mesh(track(new THREE.CircleGeometry(0.51, 36)), stampFaceMat);
    sealFace.position.z = 0.065;
    sealHead.add(sealFace);

    stampGroup.add(sealHead);
    worldGroup.add(stampGroup);

    // 3. Left-Center Primary Floating Glass Legal Document (Signature Emblem)
    const docSignGeo = track(new THREE.BoxGeometry(1.42, 1.72, 0.036));
    const docSignFace = makeGlassPanelMat(docSignTex);
    const docSignMesh = new THREE.Mesh(docSignGeo, [
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      docSignFace,
      docSignFace,
    ]);
    docSignMesh.position.set(-1.18, 0.36, 0.05);
    docSignMesh.rotation.set(0.06, 0.36, -0.05);
    docSignMesh.castShadow = !isSoftwareGl;
    worldGroup.add(docSignMesh);

    // 4. Far-Left Financial Analytics Glass Card
    const docFinanceGeo = track(new THREE.BoxGeometry(1.06, 0.78, 0.03));
    const docFinanceFace = makeGlassPanelMat(docFinanceTex);
    const docFinanceMesh = new THREE.Mesh(docFinanceGeo, [
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      docFinanceFace,
      docFinanceFace,
    ]);
    docFinanceMesh.position.set(-2.45, 0.06, -0.65);
    docFinanceMesh.rotation.set(0.08, 0.48, 0.04);
    worldGroup.add(docFinanceMesh);

    // 5. Right-Center Completion Verified Glass Panel
    const docVerifiedGeo = track(new THREE.BoxGeometry(0.96, 1.2, 0.03));
    const docVerifiedFace = makeGlassPanelMat(docVerifiedTex);
    const docVerifiedMesh = new THREE.Mesh(docVerifiedGeo, [
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      glassEdgeMat,
      docVerifiedFace,
      docVerifiedFace,
    ]);
    docVerifiedMesh.position.set(1.22, 0.42, -0.52);
    docVerifiedMesh.rotation.set(0.04, -0.34, 0.04);
    worldGroup.add(docVerifiedMesh);

    // 6. Right Floating Champagne Gold Scales of Justice (6-Part Composite Group)
    const scalesGroup = new THREE.Group();
    scalesGroup.position.set(2.38, 0.25, -0.22);
    scalesGroup.rotation.y = -0.28;

    const scaleBase = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.28, 0.36, 0.1, 24)),
      brushedGoldMat,
    );
    scaleBase.position.y = -0.78;
    scalesGroup.add(scaleBase);

    const scalePillar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.032, 0.055, 1.38, 16)),
      brushedGoldMat,
    );
    scalePillar.position.y = -0.08;
    scalesGroup.add(scalePillar);

    const scaleFinial = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.075, 0)),
      brushedGoldMat,
    );
    scaleFinial.position.y = 0.65;
    scalesGroup.add(scaleFinial);

    const scaleBeamPivot = new THREE.Group();
    scaleBeamPivot.position.y = 0.52;
    const beamMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 12)),
      brushedGoldMat,
    );
    beamMesh.rotation.z = Math.PI / 2;
    scaleBeamPivot.add(beamMesh);

    const panProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.14, 0.01),
      new THREE.Vector2(0.24, 0.07),
      new THREE.Vector2(0.26, 0.09),
      new THREE.Vector2(0.22, 0.09),
      new THREE.Vector2(0.12, 0.03),
      new THREE.Vector2(0, 0.025),
    ];
    const panGeo = track(new THREE.LatheGeometry(panProfile, 20));
    const cordGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.44, 8));

    const leftPanHolder = new THREE.Group();
    leftPanHolder.position.set(-0.54, 0, 0);
    const leftCord = new THREE.Mesh(cordGeo, brushedGoldMat);
    leftCord.position.y = -0.22;
    leftPanHolder.add(leftCord);
    const leftPan = new THREE.Mesh(panGeo, brushedGoldMat);
    leftPan.position.y = -0.46;
    leftPanHolder.add(leftPan);
    scaleBeamPivot.add(leftPanHolder);

    const rightPanHolder = new THREE.Group();
    rightPanHolder.position.set(0.54, 0, 0);
    const rightCord = new THREE.Mesh(cordGeo, brushedGoldMat);
    rightCord.position.y = -0.22;
    rightPanHolder.add(rightCord);
    const rightPan = new THREE.Mesh(panGeo, brushedGoldMat);
    rightPan.position.y = -0.46;
    rightPanHolder.add(rightPan);
    scaleBeamPivot.add(rightPanHolder);

    scalesGroup.add(scaleBeamPivot);
    worldGroup.add(scalesGroup);

    // 7. Subtle Low-Count Ambient Light Motes (12 instances — lightweight, never cluttered)
    const MOTE_COUNT = 12;
    const moteGeo = track(new THREE.OctahedronGeometry(0.03, 0));
    const moteMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
      }),
    );
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_COUNT);
    motes.frustumCulled = false;
    const moteSeeds = Array.from({ length: MOTE_COUNT }, (_, idx) => {
      const x = -2.4 + (idx / (MOTE_COUNT - 1)) * 4.8;
      const y = -0.3 + ((idx * 37) % 100) / 85;
      const z = -0.9 + ((idx * 53) % 100) / 90;
      _color.setHex(idx % 3 === 0 ? 0xd6b77a : 0x5eead4);
      motes.setColorAt(idx, _color);
      return { x, y, z, phase: idx * 0.85, speed: 0.35 + (idx % 4) * 0.08 };
    });
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    worldGroup.add(motes);

    // Responsive aspect-ratio framing (fits 320px narrow phones up to 768px tablets/foldables & compact hero heights)
    const applyCameraFraming = (w: number, h: number) => {
      const aspect = w / Math.max(h, 1);
      camera.aspect = aspect;
      const baseZ = aspect < 1.35 ? 8.6 : aspect < 1.85 ? 7.3 : 6.45;
      camera.position.set(0, 0.62, baseZ);
      camera.lookAt(0, 0.05, 0);
      camera.updateProjectionMatrix();
    };
    applyCameraFraming(width, height);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Subtle pointer / touch tilt parallax
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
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
        applyCameraFraming(nextW, nextH);
        renderer.setSize(nextW, nextH, false);
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      unavailableCallbackRef.current?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const startTime = performance.now();
    let lastTime = startTime;
    let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;

    const updateSceneAtTime = (t: number, dt: number) => {
      pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 3.6, dt);
      pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 3.6, dt);

      // Gentle ambient light drift
      emeraldRimLight.position.x = -4.0 + Math.sin(t * 0.45) * 0.55;
      warmGoldFill.position.x = 3.8 + Math.cos(t * 0.4) * 0.45;

      // Subtle living tilt of whole sculpture from pointer parallax
      worldGroup.rotation.y = pointerCurrent.x * 0.08;
      worldGroup.rotation.x = pointerCurrent.y * 0.04;

      // Gentle dignified motion on the centerpiece Notary Stamp
      stampGroup.rotation.y = Math.sin(t * 0.55) * 0.09;
      stampGroup.position.y = -0.74 + Math.sin(t * 0.9) * 0.015;

      // Floating animation on glass panels (slow, natural rhythm)
      docSignMesh.position.y = 0.36 + Math.sin(t * 0.85) * 0.07;
      docSignMesh.rotation.z = -0.05 + Math.sin(t * 0.6) * 0.018;

      docFinanceMesh.position.y = 0.06 + Math.sin(t * 0.78 + 1.4) * 0.055;
      docVerifiedMesh.position.y = 0.42 + Math.sin(t * 0.82 + 2.6) * 0.06;

      // Slow dignified balance sway on the champagne gold scales
      const sway = Math.sin(t * 0.95) * 0.065;
      scaleBeamPivot.rotation.z = sway;
      leftPanHolder.rotation.z = -sway;
      rightPanHolder.rotation.z = -sway;
      scalesGroup.position.y = 0.25 + Math.sin(t * 0.7 + 0.8) * 0.045;

      // Gentle floating motes
      for (let i = 0; i < MOTE_COUNT; i += 1) {
        const s = moteSeeds[i];
        _dummy.position.set(
          s.x + Math.sin(t * s.speed + s.phase) * 0.06,
          s.y + Math.sin(t * s.speed * 1.1 + s.phase) * 0.08,
          s.z,
        );
        _dummy.rotation.set(t * 0.35 + i, t * 0.4 + i, 0);
        _dummy.scale.setScalar(0.85 + Math.sin(t * 1.3 + i) * 0.18);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    };

    function afterDraw(cb: () => void) {
      if (disposed || isTabHidden) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed || isTabHidden) {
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
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    function tick() {
      if (disposed || isTabHidden) return;
      const now = performance.now();
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;
      const t = (now - startTime) / 1000;

      updateSceneAtTime(t, dt);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    const onVisibilityChange = () => {
      isTabHidden = document.hidden;
      if (isTabHidden) {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
      } else if (!prefersReducedMotion && !disposed) {
        lastTime = performance.now();
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (prefersReducedMotion) {
      updateSceneAtTime(0, 0.016);
      renderer.render(scene, camera);
    } else if (!isTabHidden) {
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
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
