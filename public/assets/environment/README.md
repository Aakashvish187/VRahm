# Custom HDRI Environment Assets

Place optional CC0 / legally licensed `.hdr` (Radiance RGBE) equirectangular environment maps in this directory:

- `ahmedabad_day.hdr` — Clear Ahmedabad daylight (`morning` / `afternoon`)
- `ahmedabad_sunset.hdr` — Warm sunset (`golden_hour` / `sunset`)
- `ahmedabad_dusk.hdr` — Dusk / twilight (`evening`)
- `ahmedabad_night.hdr` — Night (`night`)
- `environment.hdr` — Optional universal fallback HDRI

If you use CC0 HDRIs (e.g. from Poly Haven), place an `ATTRIBUTION.txt` alongside the files if desired.
If no `.hdr` files are present, VRAHM automatically uses its procedural Ahmedabad sky dome and `PMREMGenerator` IBL fallback with zero external network dependencies.
