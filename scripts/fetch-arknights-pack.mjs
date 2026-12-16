/**
 * Open-source Arknights Asset Pack Downloader for agy-rhine-theme (v1.1.0)
 *
 * Fetches curated public community assets from Aceship/Arknight-Images into
 * gitignored `assets/packs/arknights/` using Node's built-in fetch().
 * Falls back cleanly and supports `--force` to overwrite existing files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PACK_DIR = path.join(ROOT, 'assets', 'packs', 'arknights');
const CUSTOM_DIR = path.join(ROOT, 'assets', 'packs', 'custom');

const RAW_BASE = 'https://raw.githubusercontent.com/Aceship/Arknight-Images/main/';

const ASSETS = [
  // Rhine Lab / Lone Trail backgrounds
  { dest: 'bg/rhine-indoor.png',   src: 'avg/backgrounds/38_g5_rhinelab_indoor.png' },
  { dest: 'bg/rhine-corridor.png', src: 'avg/backgrounds/38_g3_rhinelab_corridor.png' },
  { dest: 'bg/rhine-meeting.png',  src: 'avg/backgrounds/38_g1_rhinemeetingroom.png' },
  { dest: 'bg/rhine-ecolab.png',   src: 'avg/backgrounds/38_g10_ecolab.png' },
  { dest: 'bg/lone-trail-sky.png', src: 'avg/backgrounds/38_g21_skystarry_L1.png' },
  { dest: 'bg/stargate.png',       src: 'avg/backgrounds/40_g4_stargate_on.png' },

  // Faction emblem
  { dest: 'factions/logo_rhine.png', src: 'factions/logo_rhine.png' },

  // Tower Defense Rhine Lab operator avatars & class badges
  { dest: 'td/op_van.png',         src: 'avatars/char_202_demkni.png' },
  { dest: 'td/op_snp.png',         src: 'avatars/char_135_halo.png' },
  { dest: 'td/op_cst.png',         src: 'avatars/char_134_ifrit.png' },
  { dest: 'td/op_sup.png',         src: 'avatars/char_128_plosis.png' },
  { dest: 'td/class_vanguard.png', src: 'classes/class_vanguard.png' },
  { dest: 'td/class_sniper.png',   src: 'classes/class_sniper.png' },
  { dest: 'td/class_caster.png',   src: 'classes/class_caster.png' },
  { dest: 'td/class_supporter.png',src: 'classes/class_supporter.png' },

  // Tower Defense Originium Slug enemies
  { dest: 'td/enemy_slug.png',     src: 'enemy/enemy_1007_slime.png' },
  { dest: 'td/enemy_fast.png',     src: 'enemy/enemy_1007_slime_2.png' },
  { dest: 'td/enemy_armor.png',    src: 'enemy/enemy_1004_mslime.png' },
  { dest: 'td/enemy_boss.png',     src: 'enemy/enemy_1021_bslime.png' },

  // 2048 Material Synthesis tier icons (2 -> 2048)
  { dest: 'items/2.png',    src: 'items/MTL_SL_G1.png' },
  { dest: 'items/4.png',    src: 'items/MTL_SL_G2.png' },
  { dest: 'items/8.png',    src: 'items/MTL_SL_G3.png' },
  { dest: 'items/16.png',   src: 'items/MTL_SL_G4.png' },
  { dest: 'items/32.png',   src: 'items/MTL_SL_IRON3.png' },
  { dest: 'items/64.png',   src: 'items/MTL_SL_IRON4.png' },
  { dest: 'items/128.png',  src: 'items/MTL_SL_KETONE4.png' },
  { dest: 'items/256.png',  src: 'items/MTL_SL_BOSS1.png' },
  { dest: 'items/512.png',  src: 'items/MTL_SL_BOSS2.png' },
  { dest: 'items/1024.png', src: 'items/MTL_SL_BOSS3.png' },
  { dest: 'items/2048.png', src: 'items/DIAMOND.png' },
];

function ensureCustomReadme() {
  fs.mkdirSync(CUSTOM_DIR, { recursive: true });
  const readmePath = path.join(CUSTOM_DIR, 'README.txt');
  const text = [
    'Custom Background Packs (assets/packs/custom/)',
    '==============================================',
    'Drop any .png, .jpg, .jpeg, or .webp image files into this folder.',
    'Then select "场景原画 (CG素材包)" -> "自定义目录 (custom/)" in the Rhine Dock (Alt+Shift+R).',
    'This folder is gitignored so your personal illustrations or CGs stay strictly local.',
    '',
  ].join('\r\n');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(readmePath, text, 'utf8');
  }
}

async function downloadOne(item, force) {
  const target = path.join(PACK_DIR, item.dest);
  fs.mkdirSync(path.dirname(target), { recursive: true });

  if (!force && fs.existsSync(target) && fs.statSync(target).size > 0) {
    return { item, status: 'skipped', bytes: fs.statSync(target).size };
  }

  const url = RAW_BASE + item.src.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(url, {
    headers: { 'User-Agent': 'antigravity-rhine-theme/1.1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${item.src}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error(`Empty response for ${item.src}`);
  }
  const tmp = target + '.tmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, target);
  return { item, status: 'downloaded', bytes: buf.length };
}

async function runPool(items, concurrency, worker) {
  const results = [];
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

async function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(PACK_DIR, { recursive: true });
  ensureCustomReadme();

  console.log(`[agy-rhine] Fetching ${ASSETS.length} curated Arknights assets from Aceship/Arknight-Images...`);

  const failures = [];
  let downloaded = 0;
  let skipped = 0;

  await runPool(ASSETS, 4, async (item) => {
    try {
      const r = await downloadOne(item, force);
      if (r.status === 'downloaded') {
        downloaded++;
        console.log(`  [DOWN] ${item.dest} (${r.bytes} B)`);
      } else {
        skipped++;
        console.log(`  [SKIP] ${item.dest} (already exists)`);
      }
    } catch (err) {
      failures.push({ item, error: err.message });
      console.warn(`  [FAIL] ${item.dest}: ${err.message}`);
    }
  });

  const manifest = {
    version: '1.1.0',
    source: 'https://github.com/Aceship/Arknight-Images',
    licenseNote: 'Game artwork/assets belong to Hypergryph / Studio Montagne / Yostar. Local non-commercial use only.',
    updatedAt: new Date().toISOString(),
    downloaded,
    skipped,
    failed: failures.map((f) => ({ dest: f.item.dest, src: f.item.src, error: f.error })),
  };
  fs.writeFileSync(path.join(PACK_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`\n[agy-rhine] Done: ${downloaded} downloaded, ${skipped} skipped, ${failures.length} failed.`);
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error('[agy-rhine] Fetch failed:', err);
    process.exit(1);
  });
}
