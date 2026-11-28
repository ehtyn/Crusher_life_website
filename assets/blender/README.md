# Crusher Life 3D assets (Blender, headless)

Everything here is procedural Python; no .blend files. Outputs land in
`public/media/` (stills, turntables, hero), `public/brand/` (logo) and
`assets/blender/out/` (Draco GLBs, not shipped on pages).

Install (Python 3.13, CPU only; ffmpeg with libvpx-vp9 + libx264 on PATH):

    pip install bpy==5.3.0 pillow numpy DracoPy

Regenerate everything (serial; several hours on 4 CPU cores):

    export CL_ART_SCRATCH=/tmp/crusherlife-art   # frame cache / scratch
    python3 assets/blender/render_all.py

One model / one job: `python3 assets/blender/models/<slug>.py preview|still|turntable|glb`.
Hero: `python3 assets/blender/hero.py passes|compose|all [--variant desktop|mobile]`.
Then `python3 assets/blender/manifest.py` rewrites `public/media/manifest.json`.

- `rig.py`: shared look (lights, materials, camera, render settings, post, export).
- `models/*.py`: one script per model; `build()` returns a root Empty.
- `hero.py`: group shot and the lights-on intro (composited from light-group passes).
- `brand_svg.py`: writes the placeholder logo SVGs.

All image borders are exactly `#0B0D10`; place them on that page colour.
