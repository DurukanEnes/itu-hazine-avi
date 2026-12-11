// private/content.mjs → js/config.js
// Cevaplar SHA-256 ile hash'lenir, metinler base64'e çevrilir; böylece GitHub'daki kaynakta düz görünmezler.
// Kullanım:  node tools/build.mjs
import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const content = (await import(pathToFileURL(join(root, 'private', 'content.mjs')).href + '?t=' + Date.now())).default;

// js/main.js içindeki norm() ile birebir aynı.
function norm(s) {
  return String(s).toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c')
    .replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex');

const out = {
  v: 2,
  title: b64(content.title),
  intro: b64(content.intro),
  taunts: content.taunts.map(b64),
  final: {
    title: b64(content.final.title),
    message: b64(content.final.message),
    youtube: youtubeId(content.final.youtube),
    youtubeStart: youtubeStart(content.final.youtube)
  },
  stages: content.stages.map((s, i) => {
    const type = s.type || 'riddle';
    const st = {
      type,
      end: !!s.end,
      placeName: b64(s.placeName || ''),
      placeClue: b64(s.placeClue || ''),
      itemHint: b64(s.itemHint || ''),
      checks: (s.checks || []).map(b64)
    };
    if (type === 'quest') {
      if (!s.riddle) throw new Error(`Durak ${i + 1}: 'quest' tipi için riddle gerekli`);
      st.riddle = b64(s.riddle);
    }
    if (type === 'riddle') {
      const salt = randomBytes(6).toString('hex');
      const answers = [...new Set((s.answers || []).map(norm).filter(Boolean))];
      if (!answers.length) throw new Error(`Durak ${i + 1}: cevap yok`);
      Object.assign(st, {
        riddle: b64(s.riddle),
        salt,
        answers: answers.map(a => sha(salt + ':' + a)),
        hints: (s.hints || []).map(b64)
      });
    }
    if (type === 'photo') {
      if (!s.image) throw new Error(`Durak ${i + 1}: 'photo' tipi için image gerekli`);
      if (!existsSync(join(root, s.image))) console.warn(`Uyarı: ${s.image} bulunamadı.`);
      st.image = b64(s.image);
    }
    return st;
  })
};

// Linkteki başlangıç saniyesi (t=66s, t=1m6s, t=66, start=66).
function youtubeStart(url) {
  const m = String(url || '').match(/[?&#](?:t|start)=([0-9hms]+)/);
  if (!m) return 0;
  const v = m[1];
  if (/^\d+$/.test(v)) return +v;
  const p = v.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
  return (+(p[1] || 0)) * 3600 + (+(p[2] || 0)) * 60 + (+(p[3] || 0));
}

// YouTube linkinden video id çıkar (youtu.be/ID, watch?v=ID, shorts/ID, embed/ID).
function youtubeId(url) {
  if (!url) return '';
  const m = String(url).match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  if (!m) throw new Error('YouTube linki anlaşılamadı: ' + url);
  return m[1];
}

if (out.stages.length > 6) console.warn('Uyarı: harita 6 durak çiziyor, fazlası haritada görünmez.');

writeFileSync(join(root, 'js', 'config.js'),
  '// Otomatik üretildi: tools/build.mjs. Elle düzenleme, private/content.mjs dosyasını düzenle.\n' +
  'window.HUNT = ' + JSON.stringify(out, null, 1) + ';\n');
// Önbellek kırma: index.html'deki css/js linklerine yeni sürüm numarası ver.
const stamp = Date.now().toString(36);
const indexPath = join(root, 'index.html');
writeFileSync(indexPath, readFileSync(indexPath, 'utf8').replace(/(\.(?:css|js))\?v=[^"]*/g, `$1?v=${stamp}`));
console.log(`js/config.js yazıldı (${out.stages.length} durak).`);
