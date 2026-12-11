const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const LANGS = ['es', 'en-GB', 'de', 'pie', 'skb'];

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  for (const lang of LANGS) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`); });
    await page.addInitScript((l) => { try { localStorage.setItem('asym_lang', l); } catch {} }, lang);
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(800);
    const info = await page.evaluate(() => ({
      text: document.body.innerText.trim().length,
      lang: document.documentElement.lang,
      title: document.title,
      skbFont: document.fonts ? document.fonts.check('20px SKB5D', 'ΔΟΜ') : null,
    }));
    if (info.text < 20) failures.push(`${lang}: la pagina salio casi vacia (${info.text} caracteres)`);
    if (lang === 'skb' && info.lang !== 'x-skb') failures.push(`skb: lang=${info.lang}`);
    for (const e of errors) failures.push(`${lang}: ${e}`);
    console.log(lang, JSON.stringify(info), errors.length ? `${errors.length} errores` : 'ok');
    await page.close();
  }
  const res = await fetch(`${BASE}/fonts/skb5d.woff`);
  if (!res.ok) failures.push(`fuente SKB no disponible (${res.status})`);
  for (const icon of ['lanza_quijote']) {
    const r = await fetch(`${BASE}/icons/${icon}.png`);
    if (!r.ok) failures.push(`icono ${icon} no disponible (${r.status})`);
  }
  await browser.close();
  if (failures.length) {
    console.error('FALLOS:\n' + failures.join('\n'));
    process.exit(1);
  }
  console.log('smoke ok');
}

main().catch((e) => { console.error(e); process.exit(1); });
