import * as THREE from 'three';
import { polySeg } from './lowpoly';

const geos = new Map();
const mats = new Map();
let lite = false;

export function setLite(on) {
  lite = Boolean(on);
}

function cached(map, key, make) {
  let v = map.get(key);
  if (!v) {
    v = make();
    map.set(key, v);
  }
  return v;
}

function scaleUv(geo, rx, ry) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
  return geo;
}

export function boxGeo(w, h, d) {
  return cached(geos, `b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
}

export function planeGeo(w, h) {
  return cached(geos, `p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
}

export function cylGeo(rt, rb, h, seg) {
  const s = polySeg(seg);
  return cached(geos, `c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
}

export function coneGeo(r, h, seg) {
  const s = polySeg(seg);
  return cached(geos, `k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
}

export function tiledBox(w, h, d, rx, ry) {
  return cached(geos, `tb${w},${h},${d},${rx},${ry}`, () => scaleUv(new THREE.BoxGeometry(w, h, d), rx, ry));
}

export function tiledPlane(w, h, rx, ry) {
  return cached(geos, `tp${w},${h},${rx},${ry}`, () => scaleUv(new THREE.PlaneGeometry(w, h), rx, ry));
}

export function texBox(tex, w, h, d, rep) {
  return tex ? tiledBox(w, h, d, rep[0], rep[1]) : boxGeo(w, h, d);
}

export function texPlane(tex, w, h, rep) {
  return tex ? tiledPlane(w, h, rep[0], rep[1]) : planeGeo(w, h);
}

export function stdMat(color, roughness = 1) {
  return cached(mats, `${lite ? 'l' : 's'}${color}|${roughness}`, () => (lite ? new THREE.MeshLambertMaterial({ color }) : new THREE.MeshStandardMaterial({ color, roughness })));
}

export function basicMat(color, opacity = 1, transparent = false, depthWrite = true) {
  return cached(mats, `m${color}|${opacity}|${transparent}|${depthWrite}`, () => new THREE.MeshBasicMaterial({ color, opacity, transparent, depthWrite }));
}
