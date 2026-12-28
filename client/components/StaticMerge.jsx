import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 96;
const BAND = 24;
const SIMPLE = { MeshStandardMaterial: 1, MeshLambertMaterial: 1, MeshBasicMaterial: 1 };
const classMats = new Map();

function propKey(m) {
  return [m.type, m.color ? m.color.getHex() : '', m.emissive ? m.emissive.getHex() : '', m.emissiveIntensity, m.roughness, m.metalness, m.opacity, m.transparent, m.side, m.depthWrite, m.flatShading, m.map ? m.map.uuid : '', m.fog].join('|');
}

function bakeable(m) {
  return SIMPLE[m.type] === 1 && m.color && !m.userData.live && !m.vertexColors && !m.wireframe && m.alphaTest === 0 && m.blending === THREE.NormalBlending && m.depthTest && m.toneMapped && !m.polygonOffset
    && !m.envMap && !m.lightMap && !m.aoMap && !m.alphaMap && !m.normalMap && !m.bumpMap && !m.emissiveMap && !m.roughnessMap && !m.metalnessMap;
}

const rough = (v) => (v === undefined ? v : Math.round(v * 10) / 10);

function classKey(m) {
  return [m.type, m.emissive ? m.emissive.getHex() : '', m.emissiveIntensity, rough(m.roughness), m.metalness, m.opacity, m.transparent, m.side, m.depthWrite, m.flatShading, m.map ? m.map.uuid : '', m.fog].join('|');
}

function classMaterial(store, m, key) {
  let c = store.get(key);
  if (!c) {
    c = m.clone();
    c.color.setRGB(1, 1, 1);
    c.vertexColors = true;
    if (c.roughness !== undefined) c.roughness = rough(c.roughness);
    store.set(key, c);
  }
  return c;
}

function prepare(geo, matrix, color) {
  const g = geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  const count = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  if (color) {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  g.applyMatrix4(matrix);
  return g;
}

function StaticMerge({ children, enabled = true, cell = CELL, local = false }) {
  const ref = useRef();
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return undefined;
    root.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const store = local ? new Map() : classMats;
    const span = local ? Infinity : cell;
    const band = span === Infinity ? Infinity : BAND;
    const meshes = [];
    const collect = (o, keep) => {
      const k = keep || o.userData.keep === true;
      if (o.isMesh && !k && !o.isInstancedMesh && o.geometry && o.material && !Array.isArray(o.material) && o.visible) meshes.push(o);
      for (const c of o.children) collect(c, k);
    };
    collect(root, false);
    const uses = new Map();
    meshes.forEach((m) => uses.set(m.material, (uses.get(m.material) || 0) + 1));
    const buckets = new Map();
    meshes.forEach((m) => {
      m.updateWorldMatrix(true, false);
      const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const p = new THREE.Vector3().setFromMatrixPosition(rel);
      const bake = bakeable(m.material);
      const base = bake ? `v|${classKey(m.material)}` : uses.get(m.material) > 1 ? m.material.uuid : propKey(m.material);
      const key = `${base}#${Math.floor(p.x / span)},${Math.floor(p.z / span)},${Math.floor(p.y / band)}`;
      let b = buckets.get(key);
      if (!b) { b = { material: bake ? classMaterial(store, m.material, base) : m.material, geos: [], sources: [] }; buckets.set(key, b); }
      b.sources.push(m);
      b.geos.push(prepare(m.geometry, rel, bake ? m.material.color : null));
    });
    const made = [];
    const hidden = [];
    buckets.forEach((b) => {
      let merged = null;
      const mixed = b.geos.some((g) => g.index) && b.geos.some((g) => !g.index);
      const list = mixed ? b.geos.map((g) => (g.index ? g.toNonIndexed() : g)) : b.geos;
      try { merged = mergeGeometries(list, false); } catch { merged = null; }
      b.geos.forEach((g) => g.dispose());
      if (!merged) return;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      made.push(mesh);
      hidden.push(...b.sources);
    });
    hidden.forEach((m) => { m.visible = false; });
    const detached = [];
    const detach = (o) => {
      const par = o.parent;
      if (!par) return;
      par.remove(o);
      detached.push([par, o]);
    };
    hidden.forEach((m) => { if (m.children.length === 0) detach(m); });
    const prune = (o) => {
      for (const c of o.children.slice()) prune(c);
      if (o !== root && o.isGroup && o.children.length === 0) detach(o);
    };
    prune(root);
    return () => {
      for (let i = detached.length - 1; i >= 0; i--) detached[i][0].add(detached[i][1]);
      made.forEach((m) => { root.remove(m); m.geometry.dispose(); });
      hidden.forEach((m) => { m.visible = true; });
      if (local) store.forEach((c) => c.dispose());
    };
  }, [enabled]);
  return <group ref={ref}>{children}</group>;
}

export default memo(StaticMerge, (a, b) => a.enabled === b.enabled);
