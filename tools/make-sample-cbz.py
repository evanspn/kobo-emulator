#!/usr/bin/env python3
"""Build a real, redistributable manga sample for the emulator: Pepper&Carrot
episode 1 by David Revoy (CC BY 4.0, https://www.peppercarrot.com), as a CBZ with
ComicInfo.xml. Pages are downloaded at build time, never committed.
usage: make-sample-cbz.py OUT_LIBRARY_DIR [episode]"""
import io, os, sys, urllib.request, urllib.error, zipfile

EPISODES = {1: "ep01_Potion-of-Flight"}
lib, ep = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1
base = f"https://www.peppercarrot.com/0_sources/{EPISODES[ep]}/low-res/en_Pepper-and-Carrot_by-David-Revoy_E{ep:02d}"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "kobo-emu-sample/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise

pages = [("000.jpg", get(f"{base}.jpg"))]          # cover / title page
for n in range(1, 40):
    data = get(f"{base}P{n:02d}.jpg")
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
