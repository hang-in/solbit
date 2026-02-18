#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(
  ROOT,
  'packages/client/public/textures/nasa/raw/usgs_landing',
);

const PRODUCT_SLUGS = [
  // Mercury
  'mercury_messenger_mdis_global_basemap_bdr_166m',
  'mercury_messenger_mdis_global_mosaic_250m',
  'mercury_messenger_mdis_global_color_mosaic_665m',
  // Venus
  'venus_magellan_global_c3_mdir_mosaic_2025m',
  'venus_magellan_global_c3_mdir_synthetic_color_mosaic_4641m',
  // Moon
  'moon_lro_lroc_wac_global_morphology_mosaic_100m',
  'moon_clementine_uvvis_global_mosaic_118m',
  'moon_selene_kaguya_tc_global_orthomosaic_474m',
  // Mars
  'mars_viking_colorized_global_mosaic_232m',
  'viking_mdim2_1_grayscale_global_mosaic_232m',
  'mars_mgs_mola_global_color_shaded_relief_463m',
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'solbit-usgs-fetch/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

function uniq(values) {
  return [...new Set(values)];
}

function pickLinks(html) {
  const matches = html.match(
    /https:\/\/astrogeology\.usgs\.gov\/ckan\/dataset\/[^"'()\s]+\/resource\/[^"'()\s]+\/download\/[^"'()\s]+/g,
  ) || [];

  const filtered = matches.filter((url) => {
    const lower = url.toLowerCase();
    if (!/\.(jpg|jpeg|png|tif|tiff)$/i.test(lower)) return false;
    if (
      lower.includes('thumb') ||
      lower.includes('slide') ||
      lower.endsWith('.aux.xml') ||
      lower.endsWith('.lbl')
    ) {
      return false;
    }
    // Keep global/browse/full-like resources and avoid tiny previews.
    if (
      !(
        lower.includes('global') ||
        lower.includes('mosaic') ||
        lower.includes('full') ||
        lower.includes('1km') ||
        lower.includes('_1024') ||
        lower.includes('_2048')
      )
    ) {
      return false;
    }
    return true;
  });

  return uniq(filtered);
}

function basenameFromUrl(url) {
  return url.split('/').pop() || 'asset.bin';
}

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function download(url, dest) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'solbit-usgs-fetch/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`Download failed ${res.status} for ${url}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  await fs.writeFile(dest, bytes);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const manifest = [];
  for (const slug of PRODUCT_SLUGS) {
    const pageUrl = `https://astrogeology.usgs.gov/search/map/${slug}`;
    process.stdout.write(`[scan] ${slug}\n`);

    try {
      const html = await fetchText(pageUrl);
      const links = pickLinks(html);
      if (!links.length) {
        process.stdout.write(`  - no candidate links\n`);
        continue;
      }

      for (const link of links) {
        const base = basenameFromUrl(link);
        const safeName = `${slug}__${base}`;
        const out = path.join(OUT_DIR, safeName);

        if (await exists(out)) {
          process.stdout.write(`  - skip ${safeName}\n`);
          manifest.push({ slug, pageUrl, url: link, file: safeName, skipped: true });
          continue;
        }

        try {
          process.stdout.write(`  - get ${safeName}\n`);
          await download(link, out);
          manifest.push({ slug, pageUrl, url: link, file: safeName, skipped: false });
          await sleep(250);
        } catch (err) {
          manifest.push({
            slug,
            pageUrl,
            url: link,
            file: safeName,
            error: String(err),
          });
          process.stdout.write(`  - fail ${safeName}: ${String(err)}\n`);
        }
      }
    } catch (err) {
      manifest.push({ slug, pageUrl, error: String(err) });
      process.stdout.write(`  - page error: ${String(err)}\n`);
    }
  }

  const manifestPath = path.join(OUT_DIR, 'manifest.json');
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  process.stdout.write(`\n[done] wrote ${manifestPath}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

