"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface AsterStarProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Original 4-point celestial star logomark for Aster AI.
 * Crisp at 16px favicon/avatar sizes and luminous at hero scale.
 */
export function AsterStar({ size = 24, className, animated = false }: AsterStarProps) {
  const id = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn(animated && "animate-aster-pulse", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`aster-grad-${id}`} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7CFFE0" />
          <stop offset="50%" stopColor="#00E5AB" />
          <stop offset="100%" stopColor="#009E75" />
        </linearGradient>
      </defs>
      <path
        d="M24 3C25.6 15.2 32.8 22.4 45 24C32.8 25.6 25.6 32.8 24 45C22.4 32.8 15.2 25.6 3 24C15.2 22.4 22.4 15.2 24 3Z"
        stroke={`url(#aster-grad-${id})`}
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill={`url(#aster-grad-${id})`}
        fillOpacity="0.16"
      />
      <path
        d="M24 13C24.8 19.2 28.8 23.2 35 24C28.8 24.8 24.8 28.8 24 35C23.2 28.8 19.2 24.8 13 24C19.2 23.2 23.2 19.2 24 13Z"
        fill={`url(#aster-grad-${id})`}
        fillOpacity="0.85"
      />
    </svg>
  );
}

export function AsterWordmark({
  size = 24,
  showText = true,
  className,
}: {
  size?: number;
  showText?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <AsterStar size={size} />
      {showText && (
        <span className="text-[17px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
          Aster
        </span>
      )}
    </span>
  );
}

// ============================================================================
// 3D SCULPTED GLASS ASTER STAR — GEOMETRY & SHADING ENGINE
// Pure TypeScript / HTML5 Canvas 2D — zero external 3D bundle, silky 60fps
// ============================================================================

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface StarFace {
  a: number;
  b: number;
  c: number;
  kind: "crown" | "bevel";
  side: "front" | "back";
}

interface StarMesh {
  vertices: Vec3[];
  faces: StarFace[];
  /** Indices of the 4 cardinal ridge lines (apex -> bevel tip -> outer tip) */
  frontRidges: [number, number, number][];
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * Builds the 3D faceted crystal mesh of the Aster 4-point star in right-handed space
 * (+X right, +Y up, +Z toward viewer). Cached at module level for zero per-frame allocations.
 */
function buildSculptedStarMesh(): StarMesh {
  const vertices: Vec3[] = [];
  const faces: StarFace[] = [];

  const apexZ = 0.36;
  const frontApexIdx = vertices.push({ x: 0, y: 0, z: apexZ }) - 1;
  const backApexIdx = vertices.push({ x: 0, y: 0, z: -apexZ }) - 1;

  // Quadrant 0 matches the exact Aster star silhouette from top (0, 1) to right (1, 0)
  const segPerQuad = 10;
  const outerIndices: number[] = [];
  const frontBevelIndices: number[] = [];
  const backBevelIndices: number[] = [];

  // Control points in right-handed (+Y up) coordinates
  const q0: [number, number][] = [];
  for (let s = 0; s < segPerQuad; s++) {
    const t = s / segPerQuad;
    const x = cubicBezier(0, 0.077, 0.429, 1.0, t);
    const y = cubicBezier(1.0, 0.429, 0.077, 0, t);
    q0.push([x, y]);
  }

  // Rotate quadrant 0 clockwise into all 4 quadrants: (x,y) -> (y,-x) -> (-x,-y) -> (-y,x)
  const perimeter2D: [number, number][] = [];
  for (const [x, y] of q0) perimeter2D.push([x, y]);
  for (const [x, y] of q0) perimeter2D.push([y, -x]);
  for (const [x, y] of q0) perimeter2D.push([-x, -y]);
  for (const [x, y] of q0) perimeter2D.push([-y, x]);

  const totalPts = perimeter2D.length;
  for (let i = 0; i < totalPts; i++) {
    const [ox, oy] = perimeter2D[i];
    const r = Math.hypot(ox, oy);
    // Sharper crystal bevel ridge toward tips, sleeker recessed height in concave valleys
    const tipFactor = Math.min(1, Math.max(0, (r - 0.3) / 0.7));
    const bevelScale = 0.56 + tipFactor * 0.08;
    const bevelZ = 0.165 + tipFactor * 0.055;

    outerIndices.push(vertices.push({ x: ox, y: oy, z: 0 }) - 1);
    frontBevelIndices.push(vertices.push({ x: ox * bevelScale, y: oy * bevelScale, z: bevelZ }) - 1);
    backBevelIndices.push(vertices.push({ x: ox * bevelScale, y: oy * bevelScale, z: -bevelZ }) - 1);
  }

  const pushOrientedFace = (
    a: number,
    b: number,
    c: number,
    kind: "crown" | "bevel",
    side: "front" | "back"
  ) => {
    const va = vertices[a];
    const vb = vertices[b];
    const vc = vertices[c];
    const n = cross(sub(vb, va), sub(vc, va));
    const centroid = {
      x: (va.x + vb.x + vc.x) / 3,
      y: (va.y + vb.y + vc.y) / 3,
      z: (va.z + vb.z + vc.z) / 3,
    };
    // Ensure normal points outward from origin
    if (dot(n, centroid) >= 0) {
      faces.push({ a, b, c, kind, side });
    } else {
      faces.push({ a, b: c, c: b, kind, side });
    }
  };

  for (let i = 0; i < totalPts; i++) {
    const next = (i + 1) % totalPts;

    // Front crown & outer chamfer bevel
    pushOrientedFace(frontApexIdx, frontBevelIndices[next], frontBevelIndices[i], "crown", "front");
    pushOrientedFace(frontBevelIndices[i], frontBevelIndices[next], outerIndices[next], "bevel", "front");
    pushOrientedFace(frontBevelIndices[i], outerIndices[next], outerIndices[i], "bevel", "front");

    // Back crown & outer chamfer bevel
    pushOrientedFace(backApexIdx, backBevelIndices[i], backBevelIndices[next], "crown", "back");
    pushOrientedFace(backBevelIndices[i], outerIndices[i], outerIndices[next], "bevel", "back");
    pushOrientedFace(backBevelIndices[i], outerIndices[next], backBevelIndices[next], "bevel", "back");
  }

  const frontRidges: [number, number, number][] = [0, 1, 2, 3].map((q) => {
    const tipIdx = q * segPerQuad;
    return [frontApexIdx, frontBevelIndices[tipIdx], outerIndices[tipIdx]];
  });

  return { vertices, faces, frontRidges };
}

const STAR_MESH = buildSculptedStarMesh();

// Cinematic studio lighting rig (normalized)
const KEY_LIGHT = normalize({ x: -0.52, y: 0.62, z: 0.84 });
const CYAN_RIM_LIGHT = normalize({ x: 0.78, y: 0.34, z: 0.42 });
const BOUNCE_LIGHT = normalize({ x: -0.35, y: -0.82, z: 0.38 });
const VIEW_DIR: Vec3 = { x: 0, y: 0, z: 1 };
const HALF_KEY = normalize({
  x: KEY_LIGHT.x + VIEW_DIR.x,
  y: KEY_LIGHT.y + VIEW_DIR.y,
  z: KEY_LIGHT.z + VIEW_DIR.z,
});
const HALF_CYAN = normalize({
  x: CYAN_RIM_LIGHT.x + VIEW_DIR.x,
  y: CYAN_RIM_LIGHT.y + VIEW_DIR.y,
  z: CYAN_RIM_LIGHT.z + VIEW_DIR.z,
});

function rotateVec(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  // Rotate around X
  const y1 = v.y * cx - v.z * sx;
  const z1 = v.y * sx + v.z * cx;
  const x1 = v.x;

  // Rotate around Y
  const x2 = x1 * cy + z1 * sy;
  const z2 = -x1 * sy + z1 * cy;
  const y2 = y1;

  // Rotate around Z
  const x3 = x2 * cz - y2 * sz;
  const y3 = x2 * sz + y2 * cz;

  return { x: x3, y: y3, z: z2 };
}

function clampChannel(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
}

function projectPoint(v: Vec3, cx: number, cy: number, radiusPx: number, cameraDist: number): ProjectedPoint {
  const persp = cameraDist / (cameraDist - v.z);
  return {
    x: cx + v.x * radiusPx * persp,
    y: cy - v.y * radiusPx * persp,
    z: v.z,
    scale: persp,
  };
}

interface OrbitPoint {
  v: Vec3;
  p: ProjectedPoint;
}

function sampleOrbitRing(
  segments: number,
  orbitRadius: number,
  tiltX: number,
  tiltY: number,
  tiltZ: number,
  cx: number,
  cy: number,
  radiusPx: number,
  cameraDist: number
): OrbitPoint[] {
  const pts: OrbitPoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const raw: Vec3 = {
      x: Math.cos(theta) * orbitRadius,
      y: Math.sin(theta) * orbitRadius,
      z: 0,
    };
    const v = rotateVec(raw, tiltX, tiltY, tiltZ);
    pts.push({ v, p: projectPoint(v, cx, cy, radiusPx, cameraDist) });
  }
  return pts;
}

function renderAster3DFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  timeSec: number,
  tiltX: number,
  tiltY: number,
  variant: "hero" | "workspace"
) {
  const isHero = variant === "hero";
  const cx = size * 0.5;
  const breathY = Math.sin(timeSec * (isHero ? 1.15 : 0.72)) * (isHero ? size * 0.011 : size * 0.006);
  const cy = size * 0.5 + breathY;
  const starRadius = size * (isHero ? 0.345 : 0.33);
  const cameraDist = 4.6;

  ctx.clearRect(0, 0, size, size);

  // 1. Controlled atmospheric emerald & cyan bloom behind the sculpted star
  const bloomRadius = size * (isHero ? 0.48 : 0.44);
  const bloomGrad = ctx.createRadialGradient(
    cx - size * 0.03,
    cy - size * 0.04,
    size * 0.02,
    cx,
    cy,
    bloomRadius
  );
  if (isHero) {
    bloomGrad.addColorStop(0, "rgba(103, 245, 255, 0.17)");
    bloomGrad.addColorStop(0.28, "rgba(0, 229, 171, 0.22)");
    bloomGrad.addColorStop(0.62, "rgba(0, 148, 114, 0.07)");
    bloomGrad.addColorStop(1, "rgba(0, 229, 171, 0)");
  } else {
    bloomGrad.addColorStop(0, "rgba(103, 245, 255, 0.10)");
    bloomGrad.addColorStop(0.32, "rgba(0, 229, 171, 0.15)");
    bloomGrad.addColorStop(0.65, "rgba(0, 148, 114, 0.04)");
    bloomGrad.addColorStop(1, "rgba(0, 229, 171, 0)");
  }
  ctx.fillStyle = bloomGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, bloomRadius, 0, Math.PI * 2);
  ctx.fill();

  // Compute star rotation (sculptural resting pose + gentle motion + pointer parallax)
  const rotX = -0.18 + Math.sin(timeSec * (isHero ? 0.7 : 0.42)) * (isHero ? 0.07 : 0.035) + tiltY * (isHero ? 0.28 : 0.11);
  const rotY = 0.24 + Math.cos(timeSec * (isHero ? 0.55 : 0.34)) * (isHero ? 0.11 : 0.055) + tiltX * (isHero ? 0.34 : 0.13);
  const rotZ = Math.sin(timeSec * (isHero ? 0.45 : 0.28)) * (isHero ? 0.035 : 0.02);

  // Orbital ring 3D orientation (tilted diagonal ellipse)
  const orbitTiltX = 1.22 + Math.sin(timeSec * 0.45) * 0.03 + tiltY * (isHero ? 0.14 : 0.05);
  const orbitTiltY = 0.08 + tiltX * (isHero ? 0.16 : 0.06);
  const orbitTiltZ = -0.39 + Math.cos(timeSec * 0.35) * 0.025;
  const orbitRadius = 1.24;
  const ringSegments = 96;

  const ringPts = sampleOrbitRing(
    ringSegments,
    orbitRadius,
    orbitTiltX,
    orbitTiltY,
    orbitTiltZ,
    cx,
    cy,
    starRadius,
    cameraDist
  );

  // Secondary delicate counter-tilted hairline ring for hero depth
  const subRingPts = isHero
    ? sampleOrbitRing(
        72,
        1.12,
        1.14 - tiltY * 0.09,
        -0.12 + tiltX * 0.1,
        0.58,
        cx,
        cy,
        starRadius,
        cameraDist
      )
    : null;

  // Orbiting luminous node state
  const nodeAngle = (timeSec * (isHero ? 0.78 : 0.42) + 0.55) % (Math.PI * 2);
  const nodeRaw: Vec3 = {
    x: Math.cos(nodeAngle) * orbitRadius,
    y: Math.sin(nodeAngle) * orbitRadius,
    z: 0,
  };
  const nodeWorld = rotateVec(nodeRaw, orbitTiltX, orbitTiltY, orbitTiltZ);
  const nodeProj = projectPoint(nodeWorld, cx, cy, starRadius, cameraDist);

  // Helper to draw either back half (z < 0) or front half (z >= 0) of an orbital ring
  const drawRingPass = (pts: OrbitPoint[], pass: "back" | "front", isSecondary = false) => {
    ctx.lineCap = "round";
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const midZ = (a.v.z + b.v.z) * 0.5;
      if (pass === "back" && midZ >= 0) continue;
      if (pass === "front" && midZ < 0) continue;

      // Normalized depth [0 = farthest back, 1 = closest front]
      const depth = Math.max(0, Math.min(1, (midZ + orbitRadius) / (orbitRadius * 2)));
      const alpha = isSecondary
        ? (0.04 + depth * 0.13)
        : pass === "back"
          ? 0.12 + depth * 0.22
          : 0.34 + depth * 0.52;

      const lw = isSecondary
        ? Math.max(0.65, size * 0.0026)
        : Math.max(0.9, size * (0.0038 + depth * 0.0024));

      // Blend from emerald to cool cyan-mint on the lit front arc
      const r = clampChannel(isSecondary ? 40 + depth * 60 : 12 + depth * 125);
      const g = clampChannel(isSecondary ? 210 + depth * 35 : 210 + depth * 45);
      const bl = clampChannel(isSecondary ? 195 + depth * 45 : 165 + depth * 75);

      ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      ctx.stroke();
    }
  };

  // Helper to draw orbiting node + luminous tail
  const drawOrbitNode = () => {
    // Comet trail along the orbital path behind nodeAngle
    const trailSteps = 16;
    const trailArc = 0.58;
    ctx.lineCap = "round";
    for (let s = 0; s < trailSteps; s++) {
      const f0 = s / trailSteps;
      const f1 = (s + 1) / trailSteps;
      const a0 = nodeAngle - f0 * trailArc;
      const a1 = nodeAngle - f1 * trailArc;
      const v0 = rotateVec(
        { x: Math.cos(a0) * orbitRadius, y: Math.sin(a0) * orbitRadius, z: 0 },
        orbitTiltX,
        orbitTiltY,
        orbitTiltZ
      );
      const v1 = rotateVec(
        { x: Math.cos(a1) * orbitRadius, y: Math.sin(a1) * orbitRadius, z: 0 },
        orbitTiltX,
        orbitTiltY,
        orbitTiltZ
      );
      const p0 = projectPoint(v0, cx, cy, starRadius, cameraDist);
      const p1 = projectPoint(v1, cx, cy, starRadius, cameraDist);
      const fade = Math.pow(1 - f0, 1.8) * (nodeWorld.z >= 0 ? 0.78 : 0.34);

      ctx.strokeStyle = `rgba(140, 255, 232, ${fade.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, size * 0.0085 * (1 - f0 * 0.65) * p0.scale);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Outer halo
    const depthBoost = nodeWorld.z >= 0 ? 1 : 0.55;
    const haloR = size * (isHero ? 0.044 : 0.04) * nodeProj.scale;
    const halo = ctx.createRadialGradient(nodeProj.x, nodeProj.y, 0, nodeProj.x, nodeProj.y, haloR);
    halo.addColorStop(0, `rgba(218, 255, 248, ${(0.95 * depthBoost).toFixed(3)})`);
    halo.addColorStop(0.28, `rgba(103, 245, 255, ${(0.55 * depthBoost).toFixed(3)})`);
    halo.addColorStop(0.55, `rgba(0, 229, 171, ${(0.24 * depthBoost).toFixed(3)})`);
    halo.addColorStop(1, "rgba(0, 229, 171, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(nodeProj.x, nodeProj.y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp specular core
    const coreR = Math.max(1.6, size * (isHero ? 0.011 : 0.0105) * nodeProj.scale);
    ctx.fillStyle = `rgba(242, 255, 252, ${(0.98 * depthBoost).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(nodeProj.x, nodeProj.y, coreR, 0, Math.PI * 2);
    ctx.fill();
  };

  // 2. Back orbital ring pass (occluded behind the 3D star)
  if (subRingPts) drawRingPass(subRingPts, "back", true);
  drawRingPass(ringPts, "back", false);
  if (nodeWorld.z < 0) {
    drawOrbitNode();
  }

  // 3. Transform & project 3D sculpted crystal star vertices
  const worldVerts: Vec3[] = STAR_MESH.vertices.map((v) => rotateVec(v, rotX, rotY, rotZ));
  const projVerts: ProjectedPoint[] = worldVerts.map((v) =>
    projectPoint(v, cx, cy, starRadius, cameraDist)
  );

  // Separate translucent back facets (internal obsidian-emerald refraction) & front facets
  const backFaces: { face: StarFace; avgZ: number; normal: Vec3 }[] = [];
  const frontFaces: { face: StarFace; avgZ: number; normal: Vec3 }[] = [];

  for (let i = 0; i < STAR_MESH.faces.length; i++) {
    const face = STAR_MESH.faces[i];
    const va = worldVerts[face.a];
    const vb = worldVerts[face.b];
    const vc = worldVerts[face.c];
    const normal = normalize(cross(sub(vb, va), sub(vc, va)));
    const avgZ = (va.z + vb.z + vc.z) / 3;

    if (normal.z < 0) {
      backFaces.push({ face, avgZ, normal });
    } else {
      frontFaces.push({ face, avgZ, normal });
    }
  }

  backFaces.sort((u, v) => u.avgZ - v.avgZ);
  frontFaces.sort((u, v) => u.avgZ - v.avgZ);

  // 3a. Render back facets for dark internal glass depth
  for (let i = 0; i < backFaces.length; i++) {
    const { face, normal } = backFaces[i];
    const pa = projVerts[face.a];
    const pb = projVerts[face.b];
    const pc = projVerts[face.c];

    const backRefract = Math.max(0, -normal.z);
    const r = clampChannel(2 + backRefract * 6);
    const g = clampChannel(28 + backRefract * 42);
    const b = clampChannel(26 + backRefract * 38);

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(pc.x, pc.y);
    ctx.closePath();
    ctx.fill();
  }

  // 3b. Subtle internal core caustics (illuminated glass interior)
  const coreGlowR = starRadius * 0.56;
  const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreGlowR);
  coreGlow.addColorStop(0, "rgba(182, 255, 238, 0.36)");
  coreGlow.addColorStop(0.38, "rgba(0, 229, 171, 0.22)");
  coreGlow.addColorStop(1, "rgba(3, 24, 21, 0)");
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, coreGlowR, 0, Math.PI * 2);
  ctx.fill();

  // 3c. Render front glass-crystal facets with specular emerald, cyan rim & fresnel
  for (let i = 0; i < frontFaces.length; i++) {
    const { face, normal } = frontFaces[i];
    const pa = projVerts[face.a];
    const pb = projVerts[face.b];
    const pc = projVerts[face.c];

    const ndv = Math.max(0, normal.z);
    const fresnel = Math.pow(1 - ndv, 2.15);

    const diffKey = Math.max(0, dot(normal, KEY_LIGHT));
    const diffCyan = Math.max(0, dot(normal, CYAN_RIM_LIGHT));
    const diffBounce = Math.max(0, dot(normal, BOUNCE_LIGHT));

    const specKeySharp = Math.pow(Math.max(0, dot(normal, HALF_KEY)), 34);
    const specKeyBroad = Math.pow(Math.max(0, dot(normal, HALF_KEY)), 7);
    const specCyan = Math.pow(Math.max(0, dot(normal, HALF_CYAN)), 18);

    // Bevel facets catch slightly crisper edge light than inner crown facets
    const bevelBoost = face.kind === "bevel" ? 1.18 : 0.94;

    // Deep obsidian-emerald base (#041C19) + emerald diffuse (#00E5AB) + cyan rim (#67F5FF) + specular white-mint
    const r = clampChannel(
      (4 + diffKey * 12 + diffCyan * 38 + fresnel * 54 + specKeyBroad * 36 + specCyan * 88 + specKeySharp * 215) *
        bevelBoost
    );
    const g = clampChannel(
      (28 + diffKey * 158 + diffBounce * 34 + diffCyan * 84 + fresnel * 142 + specKeyBroad * 62 + specCyan * 115 + specKeySharp * 210) *
        bevelBoost
    );
    const b = clampChannel(
      (25 + diffKey * 116 + diffBounce * 28 + diffCyan * 102 + fresnel * 128 + specKeyBroad * 52 + specCyan * 135 + specKeySharp * 200) *
        bevelBoost
    );

    // Translucent dark-glass alpha: denser at grazing fresnel angles, clearer in the middle
    const alpha = Math.min(0.96, 0.72 + fresnel * 0.22 + specKeySharp * 0.14);

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(pc.x, pc.y);
    ctx.closePath();
    ctx.fill();

    // Subtle crystal facet seam highlight to prevent subpixel gaps and emphasize bevels
    const seamAlpha = 0.08 + fresnel * 0.22 + specKeySharp * 0.35 + (face.kind === "bevel" ? 0.06 : 0);
    ctx.strokeStyle = `rgba(145, 255, 232, ${Math.min(0.55, seamAlpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.45, size * 0.0022);
    ctx.stroke();
  }

  // 3d. Crisp sculptural ridge highlights along the 4 cardinal crystal arms
  ctx.lineCap = "round";
  for (let q = 0; q < STAR_MESH.frontRidges.length; q++) {
    const [apexIdx, midIdx, tipIdx] = STAR_MESH.frontRidges[q];
    const pApex = projVerts[apexIdx];
    const pMid = projVerts[midIdx];
    const pTip = projVerts[tipIdx];

    const ridgeGrad = ctx.createLinearGradient(pApex.x, pApex.y, pTip.x, pTip.y);
    ridgeGrad.addColorStop(0, "rgba(232, 255, 249, 0.85)");
    ridgeGrad.addColorStop(0.48, "rgba(103, 245, 255, 0.48)");
    ridgeGrad.addColorStop(1, "rgba(0, 229, 171, 0.16)");

    ctx.strokeStyle = ridgeGrad;
    ctx.lineWidth = Math.max(0.9, size * 0.0055);
    ctx.beginPath();
    ctx.moveTo(pApex.x, pApex.y);
    ctx.lineTo(pMid.x, pMid.y);
    ctx.lineTo(pTip.x, pTip.y);
    ctx.stroke();
  }

  // 3e. Center apex diamond specular glint
  const pApex = projVerts[0];
  const glintR = size * (isHero ? 0.036 : 0.03);
  const glint = ctx.createRadialGradient(pApex.x, pApex.y, 0, pApex.x, pApex.y, glintR);
  glint.addColorStop(0, "rgba(244, 255, 252, 0.88)");
  glint.addColorStop(0.35, "rgba(128, 255, 232, 0.34)");
  glint.addColorStop(1, "rgba(0, 229, 171, 0)");
  ctx.fillStyle = glint;
  ctx.beginPath();
  ctx.arc(pApex.x, pApex.y, glintR, 0, Math.PI * 2);
  ctx.fill();

  // 4. Front orbital ring pass (sweeps cleanly IN FRONT of the sculpted star)
  if (subRingPts) drawRingPass(subRingPts, "front", true);
  drawRingPass(ringPts, "front", false);
  if (nodeWorld.z >= 0) {
    drawOrbitNode();
  }
}

function isReducedMotionActive(): boolean {
  if (typeof window === "undefined") return false;
  const mediaReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const attrReduced = document.documentElement.getAttribute("data-reduced-motion") === "true";
  return mediaReduced || attrReduced;
}

export interface AsterOrbitalStarProps {
  size?: number;
  className?: string;
  variant?: "hero" | "workspace";
}

/**
 * Sculpted 3D-shaded glass 4-point Aster star with tilted orbital ring & luminous node.
 * Renders a crisp faceted SVG fallback before hydration (zero layout shift), then upgrades
 * to a 60fps HTML5 Canvas 3D renderer with automatic reduced-motion support.
 */
export function AsterOrbitalStar({
  size = 110,
  className,
  variant = "workspace",
}: AsterOrbitalStarProps) {
  const id = React.useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId: number | null = null;
    let reduced = isReducedMotionActive();

    // Pointer parallax state (smoothly lerped)
    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (reduced) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width * 0.5;
      const centerY = rect.top + rect.height * 0.5;
      const span = Math.max(rect.width * 1.4, 260);
      const nx = Math.max(-1, Math.min(1, (e.clientX - centerX) / span));
      const ny = Math.max(-1, Math.min(1, (e.clientY - centerY) / span));
      targetTiltX = nx;
      targetTiltY = ny;
    };

    const handlePointerLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
    };

    const renderStatic = () => {
      // Static sculptural showcase pose (node positioned cleanly in front-right)
      renderAster3DFrame(ctx, size, 0.25, 0.08, -0.05, variant);
      setCanvasReady(true);
    };

    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - startTime) * 0.001;
      const lerp = variant === "hero" ? 0.075 : 0.05;
      currentTiltX += (targetTiltX - currentTiltX) * lerp;
      currentTiltY += (targetTiltY - currentTiltY) * lerp;

      renderAster3DFrame(ctx, size, elapsed, currentTiltX, currentTiltY, variant);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      reduced = isReducedMotionActive();
      if (reduced) {
        renderStatic();
      } else {
        renderAster3DFrame(ctx, size, 0, 0, 0, variant);
        setCanvasReady(true);
        rafId = window.requestAnimationFrame(tick);
      }
    };

    startLoop();

    // Listen to pointer parallax on hero and gently on workspace
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave);

    // Watch prefers-reduced-motion media query
    const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => startLoop();
    mediaQuery?.addEventListener?.("change", onMotionChange);

    // Watch [data-reduced-motion] attribute changes on <html>
    const observer = new MutationObserver(() => {
      const nextReduced = isReducedMotionActive();
      if (nextReduced !== reduced) {
        startLoop();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduced-motion"],
    });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerleave", handlePointerLeave);
      mediaQuery?.removeEventListener?.("change", onMotionChange);
      observer.disconnect();
    };
  }, [size, variant]);

  return (
    <div
      ref={containerRef}
      className={cn("relative inline-flex items-center justify-center select-none", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Crisp faceted-glass SVG fallback before canvas hydration (zero layout shift) */}
      {!canvasReady && (
        <svg
          width={size}
          height={size}
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <radialGradient id={`fb-glow-${id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#67F5FF" stopOpacity="0.22" />
              <stop offset="45%" stopColor="#00E5AB" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#00E5AB" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`fb-facet-l-${id}`} x1="32" y1="24" x2="112" y2="124" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#B8FFF0" stopOpacity="0.88" />
              <stop offset="50%" stopColor="#00E5AB" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#04332B" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id={`fb-facet-r-${id}`} x1="168" y1="36" x2="90" y2="168" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#67F5FF" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#045946" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#031D1A" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id={`fb-ring-${id}`} x1="14" y1="126" x2="186" y2="74" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00E5AB" stopOpacity="0.16" />
              <stop offset="55%" stopColor="#9CFFE8" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#67F5FF" stopOpacity="0.22" />
            </linearGradient>
          </defs>
          <circle cx="100" cy="100" r="88" fill={`url(#fb-glow-${id})`} />
          <ellipse
            cx="100"
            cy="100"
            rx="82"
            ry="27"
            transform="rotate(-22 100 100)"
            stroke={`url(#fb-ring-${id})`}
            strokeWidth="1.5"
          />
          <path
            d="M100 28C105.5 68 132 94.5 172 100C132 105.5 105.5 132 100 172C94.5 132 68 105.5 28 100C68 94.5 94.5 68 100 28Z"
            fill={`url(#fb-facet-r-${id})`}
            stroke="#7CFFE0"
            strokeOpacity="0.62"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M100 28C94.5 68 68 94.5 28 100L100 100L100 28Z"
            fill={`url(#fb-facet-l-${id})`}
          />
          <path d="M100 28L100 172M28 100L172 100" stroke="#D6FFF4" strokeOpacity="0.45" strokeWidth="1.1" />
          <circle cx="163" cy="71" r="3.4" fill="#E6FFFF" />
          <circle cx="163" cy="71" r="7.5" fill="#00E5AB" fillOpacity="0.28" />
        </svg>
      )}

      {/* Interactive 3D Sculpted Crystal Canvas */}
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        className={cn(
          "relative z-10 block h-full w-full transition-opacity duration-300",
          canvasReady ? "opacity-100" : "opacity-0"
        )}
        style={{ width: size, height: size }}
      />
    </div>
  );
}

export function AsterLoadingSpinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center justify-center", className)} role="status" aria-label="Loading">
      <AsterStar size={size} className="animate-spin [animation-duration:2.6s]" />
    </span>
  );
}
