'use client';

const P = '#e6e4dc';
const K = '#11191e';
const S = '#f0b429';
const U = '#ff7a63';
const RED = '#c4402e';
const SHADE = '#b9b6aa';

const FACE = {
  mov: ['#2f78ad', '#1c4a6e'],
  buff: ['#2e8a68', '#1a5842'],
  atk: [RED, '#82281b'],
  ctl: ['#76599f', '#4a3770'],
  haz: ['#e3a420', '#8a6208'],
  doc: ['#46627a', '#293f51'],
  blk: ['#80704a', '#4a3e27'],
  star: ['#4f4e9c', '#323269'],
  steel: ['#566872', '#34424b'],
};

const star = (cx, cy, r1, r2, n, rot = -Math.PI / 2) => {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rot + (i * Math.PI) / n;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
};

const cube = (cx, cy, s, top, left, right, line = K) => {
  const w = s * 0.87;
  const h = s / 2;
  return (
    <g strokeLinejoin="round" stroke={line} strokeWidth="1.1">
      <path d={`M${cx} ${cy - s} L${cx + w} ${cy - h} L${cx} ${cy} L${cx - w} ${cy - h} Z`} fill={top} />
      <path d={`M${cx - w} ${cy - h} L${cx} ${cy} L${cx} ${cy + s} L${cx - w} ${cy + h} Z`} fill={left} />
      <path d={`M${cx} ${cy} L${cx + w} ${cy - h} L${cx + w} ${cy + h} L${cx} ${cy + s} Z`} fill={right} />
    </g>
  );
};

const bubble = <path d="M5 6 H27 a2 2 0 0 1 2 2 V20 a2 2 0 0 1 -2 2 H16 L10 28 V22 H5 a2 2 0 0 1 -2 -2 V8 a2 2 0 0 1 2 -2 Z" fill={P} />;

const sheet = (x, y, w, h) => <rect x={x} y={y} width={w} height={h} rx="1.5" fill={P} />;

const ICONS = {
  ragdoll: ['mov', <><circle cx="8" cy="10" r="3.4" fill={P} /><path d="M11.5 12.5 L21 18" stroke={P} strokeWidth="4" strokeLinecap="round" /><path d="M15 14.6 L10.5 22 M17 15.8 L21.5 9.5" stroke={P} strokeWidth="2.6" strokeLinecap="round" /><path d="M21 18 L27 13.5 M21 18 L27 23" stroke={P} strokeWidth="2.8" strokeLinecap="round" /></>],
  sprint_panico: ['mov', <><path d="M4 10 H14 M2 16 H12 M4 22 H14" stroke={P} strokeWidth="2.8" strokeLinecap="round" /><rect x="20" y="6" width="5" height="12" rx="2" fill={S} /><circle cx="22.5" cy="23" r="2.8" fill={S} /></>],
  sprint_desbocado: ['mov', <path d="M5 7 L14 16 L5 25 M16 7 L25 16 L16 25" stroke={P} strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />],
  segundo_aliento: ['mov', <><path d="M13.5 10 C8.5 9.5 4.5 16 5.5 24 C9.5 26 14 24 14 20 Z" fill={P} /><path d="M18.5 10 C23.5 9.5 27.5 16 26.5 24 C22.5 26 18 24 18 20 Z" fill={P} /><path d="M16 4 V14 M16 14 L13.5 17 M16 14 L18.5 17" stroke={P} strokeWidth="2.4" strokeLinecap="round" fill="none" /></>],
  impulso: ['mov', <><path d="M4 7 V25" stroke={P} strokeWidth="2.8" strokeLinecap="round" /><path d="M9 16 H22" stroke={P} strokeWidth="3" strokeLinecap="round" /><path d="M17 9 L25 16 L17 23" stroke={P} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>],
  ralentizado: ['ctl', <><circle cx="13" cy="14" r="8" fill={P} /><circle cx="13" cy="14" r="4.6" fill="none" stroke={K} strokeWidth="1.8" /><circle cx="13" cy="14" r="1.5" fill={K} /><path d="M3 25 H24 C27 25 28 22 28 19" stroke={P} strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M28 19 L26.5 14 M28 19 L30.5 15" stroke={P} strokeWidth="2" strokeLinecap="round" /></>],
  pereza: ['buff', <><path d="M19 4 A12 12 0 1 0 28 21 A10 10 0 0 1 19 4 Z" fill={P} /><path d="M21 9 H27 L21 16 H27" stroke={S} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>],
  adrenalina: ['buff', <><path d="M16 27 C4 18 5 8 11 8 C14 8 16 11 16 11 C16 11 18 8 21 8 C27 8 28 18 16 27 Z" fill={P} /><path d="M7 16.5 H12 L14 12.5 L17 21 L19 16.5 H25" stroke={K} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>],
  racion_compartida: ['buff', <><path d="M3 15 H29 a13 13 0 0 1 -26 0 Z" fill={P} /><circle cx="12" cy="11.5" r="3.4" fill={S} /><circle cx="20" cy="11.5" r="3.4" fill={S} /></>],
  fatiga: ['ctl', <><rect x="3" y="9" width="21" height="14" rx="3" fill="none" stroke={P} strokeWidth="2.6" /><rect x="25" y="13.5" width="3.5" height="5" rx="1" fill={P} /><rect x="6.5" y="12.5" width="4" height="7" rx="1" fill={U} /></>],
  endlag: ['ctl', <><circle cx="16" cy="16" r="10.5" fill="none" stroke={P} strokeWidth="2.8" /><path d="M16 9.5 V16 L20.5 18.5" stroke={P} strokeWidth="2.6" fill="none" strokeLinecap="round" /></>],
  aturdido: ['ctl', <path d="M16 16 a1.5 1.5 0 0 1 3 0 a3 3 0 0 1 -6 0 a5 5 0 0 1 10 0 a7 7 0 0 1 -14 0 a9 9 0 0 1 18 0" stroke={P} strokeWidth="2.4" fill="none" strokeLinecap="round" />],
  pastilla_vencida: ['ctl', <><g transform="rotate(-35 16 16)"><rect x="3" y="10" width="26" height="12" rx="6" fill={P} /><path d="M16 10 H23 a6 6 0 0 1 0 12 H16 Z" fill={SHADE} /></g><path d="M21 21 L27 27 M27 21 L21 27" stroke={U} strokeWidth="2.6" strokeLinecap="round" /></>],
  risa_enlatada: ['ctl', <>{bubble}<circle cx="11" cy="12" r="1.6" fill={K} /><circle cx="21" cy="12" r="1.6" fill={K} /><path d="M9 15.5 Q16 22 23 15.5 Z" fill={K} /></>],
  risa_macabra: ['ctl', <>{bubble}<path d="M8.5 11 L13 12.5 M23.5 11 L19 12.5" stroke={K} strokeWidth="1.8" strokeLinecap="round" /><path d="M8 15 Q16 24 24 15 Z" fill={K} /><path d="M12 16.8 V19.2 M16 17.8 V20.8 M20 16.8 V19.2" stroke={P} strokeWidth="1.4" /></>],
  jeringa_rota: ['atk', <g transform="rotate(-35 16 16)"><rect x="2" y="10.5" width="2.4" height="11" rx="1" fill={P} /><rect x="4.4" y="12.5" width="9" height="7" rx="1" fill={P} /><rect x="15.5" y="11" width="6.5" height="7" rx="1" fill={P} /><path d="M22 14.5 H29.5" stroke={P} strokeWidth="2" strokeLinecap="round" /><path d="M13.6 10 L15.2 14 L13.4 17.4 L15.4 22" stroke={K} strokeWidth="1.5" fill="none" strokeLinejoin="round" /></g>],
  lanza_quijote: ['atk', <g transform="rotate(45 16 16)"><rect x="14.8" y="11" width="2.4" height="19" rx="1" fill={P} /><path d="M16 1.5 L20.5 11.5 H11.5 Z" fill={P} /><rect x="12" y="11.5" width="8" height="2.2" fill={SHADE} /></g>],
  golpe_doble: ['atk', <><polygon points={star(11, 11, 8.5, 3.8, 8)} fill={P} /><polygon points={star(21, 21, 8.5, 3.8, 8)} fill={P} stroke={RED} strokeWidth="1.4" strokeLinejoin="round" /></>],
  canon_humano: ['atk', <><g transform="rotate(-25 14 18)"><rect x="3" y="13" width="21" height="10" rx="3" fill={P} /><rect x="21" y="11.5" width="4" height="13" rx="1.5" fill={P} /></g><circle cx="11" cy="24" r="4.5" fill={P} stroke={RED} strokeWidth="1.5" /><circle cx="26" cy="8" r="3.6" fill={S} /></>],
  martillazo: ['atk', <g transform="rotate(35 16 16)"><rect x="4" y="5" width="24" height="9" rx="2" fill={P} /><rect x="14" y="14" width="4" height="16" rx="1.5" fill={P} /></g>],
  humo_yodo: ['haz', <><path d="M8 22 a6 6 0 0 1 1 -11.9 A7.5 7.5 0 0 1 23.5 9 A6.5 6.5 0 0 1 24 22 Z" fill={K} /><path d="M9 27 H16 M19 27 H24" stroke={P} strokeWidth="2.4" strokeLinecap="round" /></>],
  humo_toxico: ['haz', <><path d="M8 22 a6 6 0 0 1 1 -11.9 A7.5 7.5 0 0 1 23.5 9 A6.5 6.5 0 0 1 24 22 Z" fill={K} /><circle cx="16" cy="15" r="3.6" fill={P} /><circle cx="14.6" cy="14.6" r="1" fill={K} /><circle cx="17.4" cy="14.6" r="1" fill={K} /><path d="M9 27 H16 M19 27 H24" stroke={P} strokeWidth="2.4" strokeLinecap="round" /></>],
  platano_podrido: ['haz', <><path d="M5 7 C1 22 14 30 29 22 C28 17 24 18 21 19 C15 20 14 15 15 5 Z" fill={K} /><circle cx="9" cy="15" r="1.7" fill={P} /><circle cx="15" cy="22" r="1.6" fill={P} /><circle cx="21.5" cy="22" r="1.5" fill={P} /></>],
  rimac_sin_filtrar: ['haz', <><path d="M3 21 Q6.5 16.5 10 21 T17 21 T24 21 T31 21" stroke={K} strokeWidth="3.2" fill="none" strokeLinecap="round" /><path d="M3 27 Q6.5 22.5 10 27 T17 27 T24 27 T31 27" stroke={K} strokeWidth="3.2" fill="none" strokeLinecap="round" /><circle cx="9" cy="9" r="3" fill={P} /><circle cx="18" cy="7" r="2.2" fill={P} /><circle cx="23" cy="12.5" r="2.6" fill={P} /></>],
  regalo_envenenado: ['haz', <><rect x="5" y="13" width="22" height="14" rx="2" fill={K} /><rect x="14" y="13" width="4" height="14" fill={P} /><path d="M16 13 C9 3 3 10 16 13 C29 10 23 3 16 13 Z" fill={P} /></>],
  bolsa_cemento: ['haz', <><path d="M7 9 L10 4 H22 L25 9 L27 27 H5 Z" fill={K} /><rect x="10" y="13" width="12" height="9" rx="1" fill={P} /><path d="M12.5 16 H19.5 M12.5 19 H17.5" stroke={K} strokeWidth="1.6" /></>],
  aji_picante: ['haz', <><path d="M8 8 C21 5 29 13 26 24 C25 28 20 28 19.5 24 C18.5 17 14 14 8 14 Z" fill={RED} stroke={K} strokeWidth="1.4" strokeLinejoin="round" /><path d="M8 8 C6 7 5 5.5 4.5 3.5 M8 8 L9.5 4.5" stroke="#2e8a68" strokeWidth="2.4" fill="none" strokeLinecap="round" /><path d="M13 9.5 C19 10 23 14 24 19" stroke={P} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.6" /></>],
  sopa_hirviendo: ['haz', <><path d="M4 15 H28 a12 12 0 0 1 -24 0 Z" fill={K} /><path d="M11 11 Q9 8 11 5 M16 11 Q14 8 16 5 M21 11 Q19 8 21 5" stroke={P} strokeWidth="2.2" fill="none" strokeLinecap="round" /></>],
  astral_sphere: ['star', <><circle cx="16" cy="16" r="11.5" fill={P} opacity="0.25" /><circle cx="16" cy="16" r="7.5" fill={P} /><path d="M12 13 a5 5 0 0 1 5 -2.5" stroke={K} strokeWidth="1.8" fill="none" strokeLinecap="round" opacity="0.35" /></>],
  super_sunat_paperwork: ['doc', <><path d="M7 3 H20 L26 9 V29 H7 Z" fill={P} /><path d="M20 3 V9 H26 Z" fill={SHADE} /><path d="M11 14 H22 M11 18 H22 M11 22 H16" stroke={K} strokeWidth="1.8" strokeLinecap="round" /><circle cx="22" cy="23" r="5" fill="none" stroke={RED} strokeWidth="2" /></>],
  sun_notificacion: ['doc', <><rect x="3" y="8" width="26" height="18" rx="2" fill={P} /><path d="M3 9 L16 19 L29 9" stroke={K} strokeWidth="2" fill="none" strokeLinejoin="round" /><circle cx="26" cy="8" r="5.5" fill={RED} stroke="#46627a" strokeWidth="1.5" /><path d="M26 5.5 V8.5" stroke={P} strokeWidth="1.8" strokeLinecap="round" /><circle cx="26" cy="10.8" r="1" fill={P} /></>],
  sun_vuelva: ['doc', <>{sheet(4, 4, 16, 22)}<path d="M8 10 H17 M8 14 H15" stroke={K} strokeWidth="1.8" strokeLinecap="round" /><path d="M28 21 a7 7 0 1 1 -2.5 -5.4" stroke={S} strokeWidth="2.6" fill="none" strokeLinecap="round" /><path d="M22.5 13 L28 14.5 L25.5 19.5 Z" fill={S} /></>],
  sun_anulacion: ['doc', <>{sheet(6, 3, 20, 26)}<path d="M10 10 H22 M10 14 H22 M10 18 H18" stroke={K} strokeWidth="1.8" strokeLinecap="round" /><path d="M8 26 L24 10 M8 10 L24 26" stroke={RED} strokeWidth="3.4" strokeLinecap="round" /></>],
  super_minceraft: ['blk', <>{cube(9.5, 20, 7, '#c9b88a', '#9c8a5c', '#74663f')}{cube(22.5, 20, 7, '#c9b88a', '#9c8a5c', '#74663f')}{cube(16, 13, 7, '#d8c99c', '#a8966a', '#7f7046')}</>],
  mc_andamio: ['blk', <><path d="M7 27 V5 M25 27 V5 M7 11 H25 M7 19 H25 M7 27 H25" stroke={P} strokeWidth="2.6" fill="none" strokeLinecap="round" /><path d="M7 11 L25 19 M7 19 L25 27" stroke={SHADE} strokeWidth="1.8" /></>],
  mc_telarana: ['blk', <g stroke={P} strokeWidth="1.6" fill="none" strokeLinecap="round"><path d="M16 3 V29 M3 16 H29 M7 7 L25 25 M25 7 L7 25" /><circle cx="16" cy="16" r="4.5" /><circle cx="16" cy="16" r="8.5" /><circle cx="16" cy="16" r="12.5" /></g>],
  mc_redstone: ['blk', <>{cube(16, 12, 10, '#e8604f', RED, '#8f2c20')}<path d="M7.5 19 H11 L13 15.5 L15.5 22 L17 18.5" stroke={P} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>],
  mc_slime: ['blk', <>{cube(16, 13, 10, '#a5e08a', '#6bbf55', '#4c9a3d')}<rect x="9.4" y="16" width="3" height="3.4" fill={K} /><rect x="14.4" y="18.2" width="2.6" height="3" fill={K} /></>],
  mc_piston: ['blk', <><rect x="3" y="8" width="15" height="16" rx="1.5" fill={P} /><rect x="18" y="14" width="7" height="4" fill={P} /><rect x="24" y="6" width="5" height="20" rx="1.5" fill="#c9b88a" /></>],
  mc_pegajoso: ['blk', <><rect x="3" y="8" width="15" height="16" rx="1.5" fill={P} /><rect x="18" y="14" width="7" height="4" fill={P} /><rect x="24" y="6" width="5" height="20" rx="1.5" fill="#8bd96f" /><circle cx="26.5" cy="27" r="2" fill="#8bd96f" /></>],
  mc_polvo: ['blk', <><path d="M3 23 H10 L16 11 L22 23 H29" stroke={U} strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /><circle cx="16" cy="11" r="3" fill={P} /></>],
  mc_tnt: ['blk', <><rect x="5" y="6" width="22" height="22" rx="1.5" fill={RED} /><rect x="5" y="13" width="22" height="8" fill={P} /><path d="M9 17 H12 M14.5 17 H17.5 M20 17 H23" stroke={K} strokeWidth="2" /><path d="M16 6 Q17 2.5 22 3" stroke={S} strokeWidth="2.2" fill="none" strokeLinecap="round" /></>],
  mc_miel: ['blk', <>{cube(16, 11, 9, '#f3c25a', '#e0a020', '#b97a10')}<path d="M10.5 21 V26 a1.8 1.8 0 0 0 3.6 0 V21 Z" fill="#e0a020" /><path d="M19 21.5 V24 a1.5 1.5 0 0 0 3 0 V20 Z" fill="#b97a10" /></>],
  mc_minar: ['blk', <><path d="M5 11 Q16 2 27 11" stroke={P} strokeWidth="3.6" fill="none" strokeLinecap="round" /><path d="M16 6.5 V28" stroke="#c9b88a" strokeWidth="3.4" strokeLinecap="round" /></>],
  super_platinum_star: ['star', <polygon points={star(16, 16.5, 12.5, 5.4, 5)} fill={P} strokeLinejoin="round" />],
  pst_rafaga: ['star', <><path d="M3 9 H19 M7 16 H25 M3 23 H21" stroke={P} strokeWidth="2.8" strokeLinecap="round" /><circle cx="26" cy="9" r="2.6" fill={S} /><circle cx="28" cy="23" r="2.6" fill={S} /></>],
  pst_stellar: ['star', <><path d="M2 16 H20" stroke={P} strokeWidth="2.6" strokeLinecap="round" /><polygon points={star(24.5, 16, 7.5, 2, 4)} fill={S} /></>],
  pst_atrapar: ['star', <><circle cx="16" cy="16" r="3.4" fill={S} /><g stroke={P} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M16 3 V9.5 M13 6.5 L16 9.5 L19 6.5" /><path d="M16 29 V22.5 M13 25.5 L16 22.5 L19 25.5" /><path d="M3 16 H9.5 M6.5 13 L9.5 16 L6.5 19" /><path d="M29 16 H22.5 M25.5 13 L22.5 16 L25.5 19" /></g></>],
  pst_pausa: ['star', <><circle cx="16" cy="16" r="12.5" fill={P} /><rect x="10.5" y="9.5" width="4" height="13" rx="1" fill="#323269" /><rect x="17.5" y="9.5" width="4" height="13" rx="1" fill="#323269" /></>],
  super_town_level: ['steel', <><path d="M7 28 V13 H5 V5 H10 V8.5 H13.5 V5 H18.5 V8.5 H22 V5 H27 V13 H25 V28 Z" fill={P} /><path d="M13.5 28 V21 a2.5 2.5 0 0 1 5 0 V28 Z" fill={K} /></>],
  tl_bayoneta: ['steel', <g transform="rotate(-30 16 16)"><rect x="1.5" y="14" width="13" height="5" rx="1.5" fill="#c9b88a" /><rect x="14.5" y="14.8" width="4" height="3.4" fill={SHADE} /><path d="M18.5 14.6 L31 16.5 L18.5 18.4 Z" fill={P} /></g>],
  tl_barrera: ['steel', <><path d="M16 3 L27 7 V16 C27 22 22 27 16 29 C10 27 5 22 5 16 V7 Z" fill={P} /><path d="M11 16 L15 20 L22 12" stroke={K} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>],
  tl_senuelo: ['steel', <><circle cx="10" cy="9" r="4" fill={P} /><rect x="5.5" y="14.5" width="9" height="12" rx="2" fill={P} /><circle cx="23" cy="9" r="4" fill="none" stroke={P} strokeWidth="1.8" strokeDasharray="2.5 2" /><rect x="18.5" y="14.5" width="9" height="12" rx="2" fill="none" stroke={P} strokeWidth="1.8" strokeDasharray="3 2.5" /></>],
  tl_carga: ['steel', <><circle cx="16" cy="17" r="10.5" fill="none" stroke={P} strokeWidth="2.4" /><path d="M17.5 8 L11.5 18.5 H16.5 L14.5 27 L22 15.5 H17 Z" fill={S} strokeLinejoin="round" /></>],
  paraguayizador: [null, <><defs><clipPath id="pyclip"><rect x="2" y="6" width="28" height="20" rx="4" /></clipPath></defs><g clipPath="url(#pyclip)"><rect x="2" y="6" width="28" height="7" fill="#d52b1e" /><rect x="2" y="13" width="28" height="6.5" fill="#eeeeee" /><rect x="2" y="19.5" width="28" height="6.5" fill="#0038a8" /></g><circle cx="16" cy="16.2" r="3.6" fill="#a7adb3" stroke={K} strokeWidth="0.7" /><path d="M13.6 17.2 C12.8 14.8 14.2 13.2 16 13.2 C17.8 13.2 19.2 14.8 18.4 17.2" stroke="#2f7d3a" strokeWidth="0.9" fill="none" /><path d="M16 14.4 L16.5 15.6 L17.8 15.7 L16.8 16.5 L17.1 17.7 L16 17 L14.9 17.7 L15.2 16.5 L14.2 15.7 L15.5 15.6 Z" fill="#f2a63a" /></>],
  astral_claw: [null, <image href="/icons/garra.png" x="1" y="1" width="30" height="30" />],
};

const IMAGES = new Set(['acetilcolina', 'tajo_carmesi', 'red_mist', 'agua_rimac', 'chicharron', 'rodar', 'tropiezo', 'goyslop', 'cascara_platano', 'grito_animo', 'tigermark', 'niche_tower', 'oi_ojo', 'pulso_hierbas', 'somnifero_valeriana', 'raiz_atrayente', 'tonico_reforzado', 'ronda_suero', 'anestesia', 'camilla_magnetica', 'desinfectante', 'golpe_aturdidor']);

const CUSTOM_ICONS = { strike: 'tajo_carmesi', burst: 'tropiezo', sprint: 'acetilcolina', projectile: 'astral_claw', invisible: 'paraguayizador', pulse: 'pulso_hierbas', stun: 'somnifero_valeriana', pull: 'raiz_atrayente', boost: 'tonico_reforzado', purge: 'desinfectante' };

export default function SkillIcon({ id: rawId, size = 30 }) {
  const id = typeof rawId === 'string' && (rawId.startsWith('mc|') || rawId.startsWith('mh|')) ? CUSTOM_ICONS[rawId.split('|')[1]] : rawId;
  if (IMAGES.has(id)) {
    return <img src={`/icons/${id}.png`} alt="" width={size} height={size} draggable={false} onContextMenu={(e) => e.preventDefault()} style={{ flexShrink: 0, borderRadius: 2, objectFit: 'contain' }} />;
  }
  const entry = ICONS[id];
  if (!entry) return null;
  const [kind, glyph] = entry;
  const face = kind && FACE[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0 }}>
      {face ? (
        <>
          <rect x="1" y="3" width="30" height="28" rx="3" fill={face[1]} />
          <rect x="1" y="1" width="30" height="28" rx="3" fill={face[0]} />
          <g transform="translate(16 15) scale(0.8) translate(-16 -16)">{glyph}</g>
        </>
      ) : glyph}
    </svg>
  );
}
