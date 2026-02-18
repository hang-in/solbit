# USGS Landing Asset Selection

This directory was collected from USGS Astrogeology product pages:
- `packages/client/public/textures/nasa/raw/usgs_landing`

Filtered "usable" assets were copied to:
- `packages/client/public/textures/nasa/raw/usgs_landing/selected`

## Selection Rule
- Keep candidates with width >= 1024 px.
- Exclude obvious thumbnail/preview files (`*_100*`, `thumb`, `slide`).

## Recommended First-Use Files
- Mars color (global, equirectangular):
  - `selected/mars_viking_colorized_global_mosaic_232m__mars_viking_mdim21_clrmosaic_1km.jpg`
- Mars grayscale (global, equirectangular):
  - `selected/viking_mdim2_1_grayscale_global_mosaic_232m__mars_viking_mdim21_mosaic_global_1024.jpg`
- Mercury color:
  - `selected/mercury_messenger_mdis_global_color_mosaic_665m__mercury_messenger_clrmosaic_global_1024.jpg`
- Venus colorized:
  - `selected/venus_magellan_global_c3_mdir_synthetic_color_mosaic_4641m__venus_magellan_c3-mdir_colorized_global_mosaic_1024.jpg`
- Moon:
  - `selected/moon_lro_lroc_wac_global_morphology_mosaic_100m__moon_lro_lroc-wac_mosaic_global_1024.jpg`

## Notes
- Some downloaded high-resolution files are regional/polar products (`2994x2994`) and are not ideal as direct global albedo replacements.
- Source links are recorded in:
  - `packages/client/public/textures/nasa/raw/usgs_landing/manifest.json`

