#!/usr/bin/env python3
"""Build a real, redistributable comic sample for the emulator: Pepper&Carrot
episode 1 by David Revoy (CC BY 4.0, https://www.peppercarrot.com), as a CBZ with
ComicInfo.xml. Pages are downloaded at build time, never committed. With CACHE_DIR,
downloaded pages are kept there and reused on later runs.
usage: make-sample-cbz.py OUT_LIBRARY_DIR [episode] [CACHE_DIR]"""
import os, sys, urllib.request, urllib.error, zipfile

EPISODES = {1: "ep01_Potion-of-Flight"}
MAX_PAGE = 20 * 1024 * 1024  # bytes per page
if not 2 <= len(sys.argv) <= 4:
    sys.exit(__doc__.splitlines()[-1])
lib, ep = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1
cache = os.path.join(sys.argv[3], f"ep{ep:02d}") if len(sys.argv) > 3 else None
if ep not in EPISODES:
    sys.exit(f"unknown episode {ep}")
base = f"https://www.peppercarrot.com/0_sources/{EPISODES[ep]}/low-res/en_Pepper-and-Carrot_by-David-Revoy_E{ep:02d}"

def is_jpeg(data):
    return data[:3] == b"\xff\xd8\xff"

def download(url):
    req = urllib.request.Request(url, headers={"User-Agent": "kobo-emu-sample/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = r.read(MAX_PAGE + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    if len(data) > MAX_PAGE:
        sys.exit(f"{url}: larger than {MAX_PAGE} bytes")
    if not is_jpeg(data):
        sys.exit(f"{url}: not a JPEG")
    return data

def get(name, url):
    """Page bytes from the cache or the web; None when the page does not exist."""
    if cache:
        path, missing = os.path.join(cache, name), os.path.join(cache, "end")
        if os.path.isfile(path):
            with open(path, "rb") as f:
                data = f.read(MAX_PAGE + 1)
            if len(data) <= MAX_PAGE and is_jpeg(data):
                return data
        elif os.path.isfile(missing) and open(missing).read().strip() == name:
            return None
    data = download(url)
    if cache:
        os.makedirs(cache, exist_ok=True)
        if data is None:
            with open(os.path.join(cache, "end"), "w") as f:
                f.write(name + "\n")
        else:
            tmp = os.path.join(cache, name + ".tmp")
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, os.path.join(cache, name))
    return data

cover = get("000.jpg", f"{base}.jpg")
if cover is None:
    sys.exit(f"{base}.jpg: not found")
pages = [("000.jpg", cover)]          # cover / title page
for n in range(1, 40):
    data = get(f"{n:03d}.jpg", f"{base}P{n:02d}.jpg")
    if data is None:
        break
    pages.append((f"{n:03d}.jpg", data))

series = "Pepper&Carrot"
out_dir = os.path.join(lib, series)
os.makedirs(out_dir, exist_ok=True)
comicinfo = f"""<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <Series>{series.replace('&', '&amp;')}</Series>
  <Title>Episode {ep}</Title>
  <Number>{ep}</Number>
  <Writer>David Revoy</Writer>
  <Penciller>David Revoy</Penciller>
  <Web>https://www.peppercarrot.com</Web>
  <Notes>Pepper&amp;Carrot by David Revoy, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)</Notes>
  <PageCount>{len(pages)}</PageCount>
  <Manga>No</Manga>
</ComicInfo>
"""
path = os.path.join(out_dir, f"ep{ep:02d}.cbz")
with zipfile.ZipFile(path, "w", zipfile.ZIP_STORED) as z:
    z.writestr("ComicInfo.xml", comicinfo)
    for name, data in pages:
        z.writestr(name, data)
print(f"{path}: {len(pages)} pages")
