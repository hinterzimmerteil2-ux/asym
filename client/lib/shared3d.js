import * as THREE from 'three';

const geos = new Map();
const mats = new Map();

function cached(map, key, make) {
  let v = map.get(key);
  if (!v) {
    v = make();
    map.set(key, v);
  }
  return v;
}

export function boxGeo(w, h, d) {
  return cached(geos, `b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
}

export function planeGeo(w, h) {
  return cached(geos, `p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
}

export function cylGeo(rt, rb, h, seg) {
  return cached(geos, `c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}

export function coneGeo(r, h, seg) {
  return cached(geos, `k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
}

export function stdMat(color, roughness = 1) {
  return cached(mats, `s${color}|${roughness}`, () => new THREE.MeshStandardMaterial({ color, roughness }));
}

export function basicMat(color, opacity = 1, transparent = false, depthWrite = true) {
  return cached(mats, `m${color}|${opacity}|${transparent}|${depthWrite}`, () => new THREE.MeshBasicMaterial({ color, opacity, transparent, depthWrite }));
}
