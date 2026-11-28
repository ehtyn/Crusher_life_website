"""Draco-compress a GLB written by Blender's exporter.

The pip `bpy` wheel ships without Blender's Draco bridge library, so
export_glb() writes a plain GLB and this module re-encodes every triangle
primitive with DracoPy (pip install DracoPy) using the standard
KHR_draco_mesh_compression extension. Only POSITION and NORMAL are kept
(the models use flat colour materials, no textures).

    python3 assets/blender/glb_draco.py in.glb [out.glb]
"""
import json
import struct
import sys

import numpy as np

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16,
        5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
DRACO_TYPE = {"POSITION": 0, "NORMAL": 1}


def _read_glb(path):
    data = open(path, "rb").read()
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and ver == 2
    off = 12
    js, binc = None, b""
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk)
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen
    return js, binc


def _accessor(js, binc, idx):
    a = js["accessors"][idx]
    bv = js["bufferViews"][a["bufferView"]]
    dt = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", 0) or np.dtype(dt).itemsize * n
    if stride == np.dtype(dt).itemsize * n:
        arr = np.frombuffer(binc, dt, a["count"] * n, start).reshape(a["count"], n)
    else:
        raw = np.frombuffer(binc, np.uint8, stride * (a["count"] - 1) + np.dtype(dt).itemsize * n, start)
        arr = np.lib.stride_tricks.as_strided(raw, (a["count"], np.dtype(dt).itemsize * n),
                                              (stride, 1)).copy().view(dt).reshape(a["count"], n)
    return arr


def compress(src, dst=None, qbits=14, nbits=10, level=7):
    import DracoPy
    js, binc = _read_glb(src)
    if js.get("images") or js.get("skins") or js.get("animations"):
        raise RuntimeError("unsupported content for this simple compressor")
    new_acc, new_bv, blobs = [], [], []
    offset = 0
    for mesh in js["meshes"]:
        for prim in mesh["primitives"]:
            if prim.get("mode", 4) != 4 or "indices" not in prim:
                raise RuntimeError("non-indexed or non-triangle primitive")
            pos = _accessor(js, binc, prim["attributes"]["POSITION"]).astype(np.float64)
            nor = _accessor(js, binc, prim["attributes"]["NORMAL"]).astype(np.float64) \
                if "NORMAL" in prim["attributes"] else None
            idx = _accessor(js, binc, prim["indices"]).reshape(-1, 3).astype(np.int64)
            blob = DracoPy.encode(pos, idx, quantization_bits=qbits, compression_level=level,
                                  normals=nor, normal_quantization_bits=nbits)
            dec = DracoPy.decode(blob)
            ids = {a["attribute_type"]: a["unique_id"] for a in dec.attributes}
            pts = np.asarray(dec.points)
            nf = len(np.asarray(dec.faces).reshape(-1, 3))
            # bufferView for the draco blob
            new_bv.append(dict(buffer=0, byteOffset=offset, byteLength=len(blob)))
            blobs.append(blob + b"\0" * ((4 - len(blob) % 4) % 4))
            offset += len(blobs[-1])
            attrs, dattrs = {}, {}
            new_acc.append(dict(componentType=5126, count=int(len(pts)), type="VEC3",
                                min=pts.min(0).tolist(), max=pts.max(0).tolist()))
            attrs["POSITION"] = len(new_acc) - 1
            dattrs["POSITION"] = ids[DRACO_TYPE["POSITION"]]
            if nor is not None:
                new_acc.append(dict(componentType=5126, count=int(len(pts)), type="VEC3"))
                attrs["NORMAL"] = len(new_acc) - 1
                dattrs["NORMAL"] = ids[DRACO_TYPE["NORMAL"]]
            new_acc.append(dict(componentType=5125, count=int(nf * 3), type="SCALAR"))
            prim["indices"] = len(new_acc) - 1
            prim["attributes"] = attrs
            prim.setdefault("extensions", {})["KHR_draco_mesh_compression"] = dict(
                bufferView=len(new_bv) - 1, attributes=dattrs)
    js["accessors"] = new_acc
    js["bufferViews"] = new_bv
    body = b"".join(blobs)
    js["buffers"] = [dict(byteLength=len(body))]
    for k in ("extensionsUsed", "extensionsRequired"):
        lst = js.setdefault(k, [])
        if "KHR_draco_mesh_compression" not in lst:
            lst.append("KHR_draco_mesh_compression")
    jb = json.dumps(js, separators=(",", ":")).encode()
    jb += b" " * ((4 - len(jb) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(body)
    out = struct.pack("<4sII", b"glTF", 2, total)
    out += struct.pack("<II", len(jb), 0x4E4F534A) + jb
    out += struct.pack("<II", len(body), 0x004E4942) + body
    open(dst or src, "wb").write(out)
    return total


if __name__ == "__main__":
    n = compress(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print("wrote", n, "bytes")
