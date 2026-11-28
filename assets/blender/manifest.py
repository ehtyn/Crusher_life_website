"""Write public/media/manifest.json describing every art file produced.

    python3 assets/blender/manifest.py
"""
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PUBLIC = REPO / "public"


def probe_video(p):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
         "-show_entries", "stream=width,height,codec_name,nb_read_frames,r_frame_rate:format=duration",
         "-of", "json", str(p)], capture_output=True, text=True, check=True).stdout
    j = json.loads(out)
    st = j["streams"][0]
    num, den = (int(v) for v in st["r_frame_rate"].split("/"))
    frames = int(st["nb_read_frames"])
    fps = num / den
    return dict(width=st["width"], height=st["height"], codec=st["codec_name"],
                fps=round(fps, 3), frames=frames,
                duration=round(frames / fps, 3), audio=False)


def svg_size(p):
    m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', p.read_text())
    return dict(width=float(m.group(1)), height=float(m.group(2)))


def main():
    from PIL import Image
    files = []
    roots = [PUBLIC / "media", PUBLIC / "brand"]
    for root in roots:
        for p in sorted(root.rglob("*")):
            if not p.is_file() or p.name == "manifest.json":
                continue
            rel = "/" + p.relative_to(PUBLIC).as_posix()
            e = dict(path=rel, bytes=p.stat().st_size)
            ext = p.suffix.lower()
            if ext in (".webp", ".png", ".jpg", ".avif"):
                with Image.open(p) as im:
                    e.update(type="image", width=im.width, height=im.height)
            elif ext in (".webm", ".mp4"):
                e.update(type="video", **probe_video(p))
            elif ext == ".svg":
                e.update(type="svg", **svg_size(p))
            files.append(e)
    man = dict(
        generated=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        page_background="#0B0D10",
        note=("Every image/video border is exactly #0B0D10 (rgb 11,13,16); place them "
              "on that background for seamless edges. Turntables loop seamlessly. "
              "Hero intro: play hero-lights-on once (muted, playsinline), poster "
              "hero-off, end on hero-on."),
        files=files,
    )
    out = PUBLIC / "media" / "manifest.json"
    out.write_text(json.dumps(man, indent=2) + "\n")
    print(f"wrote {out} ({len(files)} files)")


if __name__ == "__main__":
    main()
