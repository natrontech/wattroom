#!/usr/bin/env python3
"""Build house radio's records: the CC0 tracks behind the lounge's Records style.

Reads the Free Music Archive page of every entry in
web/src/lib/lounge/records.json (each in its crate: a house radio style), refuses any track whose own licence field is
not CC0 1.0 or whose genre tags put it in another style, downloads it, evens its loudness, re-encodes it to 96 kbps MP3
into server/radio/, and writes the title, artist, licence and measured length
back into records.json. That file is the station's credits list.
Then it packs server/radio/ into house-radio.tar for a GitHub release; the
Dockerfile and `make radio` fetch that tarball by checksum.

Usage: python3 scripts/house-radio.py   (needs ffmpeg and ffprobe)
"""

import hashlib
import html
import json
import pathlib
import re
import subprocess
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIST = ROOT / "web/src/lib/lounge/records.json"
OUT = ROOT / "server/radio"
CACHE = ROOT / "server/radio-src"
TAR = ROOT / "house-radio.tar"
CC0 = "https://creativecommons.org/publicdomain/zero/1.0/"
# A radio under a lounge, not a club: a little below a streaming master.
LUFS = -16
CRUSHED_LUFS = -8
# The FMA genre tags that name each style. Crates were once filled an album at
# a time, and a folk album played as 8-bit: a record tagged for another style,
# or for none of them, and not for its own, is refused. Tags are the
# uploader's and loose, so a record with no telling tag passes on the
# curator's word.
STYLES = {
    "lofi": {"Lo-fi Hip-Hop", "Hip-Hop Beats", "Hip-Hop", "hiphop", "Alternative Hip-Hop", "Trip-Hop"},
    "chip": {"Chiptune", "Chip Music"},
    "ambient": {"Ambient", "Ambient Electronic", "New Age", "Drone"},
    "synthwave": {"Synth Pop", "Vaporwave", "Electronic", "Minimal Electronic", "Lo-fi Electronic", "Techno",
                  "House", "Disco", "Dance"},
    "acoustic": {"Folk", "Lo-fi Folk", "Acoustic", "Americana", "Jazz", "Modern Jazz", "Free-Jazz"},
}
NO_STYLE = {"Singer-Songwriter", "Rock", "Indie-Rock", "Lo-fi Rock", "Psych-Rock", "Space-Rock", "Classical"}


def misfiled(crate: str, genres: set[str]) -> set[str]:
    """The tags that say a record belongs outside its crate, if none says inside."""
    if genres & STYLES[crate]:
        return set()
    return genres & NO_STYLE.union(*(tags for style, tags in STYLES.items() if style != crate))


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "wattroom-house-radio"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def title_of(raw: str) -> str:
    # FMA titles carry mood tags, "( Lofi , Chill )", and sometimes ".mp3".
    t = re.sub(r"\s*\(\s*lo-?fi\b.*$", "", raw, flags=re.I)
    return re.sub(r"\.mp3$", "", t).replace("_", "").strip()


def main() -> None:
    OUT.mkdir(exist_ok=True)
    CACHE.mkdir(exist_ok=True)
    records = json.loads(LIST.read_text())
    taken: dict[str, str] = {}
    for r in records:
        page = get(r["url"]).decode()
        info = next(
            d
            for m in re.finditer(r"data-track-info='([^']*)'", page)
            if (d := json.loads(html.unescape(m.group(1))))["url"] == r["url"]
        )
        licences = set(re.findall(r'rel="license"[^>]*href="([^"]+)"', page))
        if licences != {CC0}:
            raise SystemExit(f"{r['url']}: licence {licences}, not CC0")
        crate = r.get("crate", "lofi")
        genres = {
            html.unescape(g)
            for g in re.findall(r'href="https://freemusicarchive\.org/genre/[^"]+"[^>]*>\s*([^<]+?)\s*</a>', page)
        }
        if wrong := misfiled(crate, genres):
            raise SystemExit(f"{r['url']}: in {crate}, tagged {sorted(wrong)}")
        title = title_of(info["title"])
        stem = re.sub(r"[^a-z0-9]+", "-", title.lower().replace("'", "")).strip("-")
        file, n = stem + ".mp3", 1
        # Two records of one name (a track on two albums) keep a file each.
        while taken.setdefault(file, r["url"]) != r["url"]:
            n += 1
            file = f"{stem}-{n}.mp3"
        dst = OUT / file
        if not dst.exists():
            encode(info["fileUrl"], CACHE / file, dst)
        sec = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst],
            check=True, capture_output=True, text=True,
        ).stdout
        r.update(file=file, title=title, artist=info["artistName"], licence="CC0 1.0", ms=round(float(sec) * 1000),
                 crate=crate)
        print(f"{file}\t{r['ms'] / 1000:.1f} s", flush=True)
        # Written as it goes, so a run cut short picks up where it stopped.
        LIST.write_text(json.dumps(records, indent="\t") + "\n")
    with tarfile.open(TAR, "w") as tar:
        for r in records:
            tar.add(OUT / r["file"], arcname=r["file"])
    print(f"{TAR.name} {TAR.stat().st_size / 1e6:.1f} MB sha256:{hashlib.sha256(TAR.read_bytes()).hexdigest()}")


def encode(url: str, src: pathlib.Path, dst: pathlib.Path) -> None:
    """Download a master once and write it to dst at one loudness."""
    if not src.exists():
        src.write_bytes(get(url))
    # The masters span 10 LU; two-pass loudnorm brings each to one level,
    # so a quiet record never follows a loud one.
    norm = f"loudnorm=I={LUFS}:TP=-1.5:LRA=11"
    measured = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", src, "-af", norm + ":print_format=json", "-f", "null", "-"],
        check=True, capture_output=True, text=True,
    ).stderr
    m = json.loads(measured[measured.rindex("{") : measured.rindex("}") + 1])
    # A master this loud is crushed into distortion, and turning it down
    # leaves the distortion in: one such record hurt a rider's ears.
    if float(m["input_i"]) > CRUSHED_LUFS:
        raise SystemExit(f"{url}: master at {m['input_i']} LUFS, louder than {CRUSHED_LUFS}: crushed")
    norm += (f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
             f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    # Into a part file first: a run cut short leaves no half record behind.
    part = dst.with_suffix(".part.mp3")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:a", "-map_metadata", "-1",
         "-af", norm, "-c:a", "libmp3lame", "-b:a", "96k", "-ar", "44100", part],
        check=True,
    )
    part.rename(dst)


if __name__ == "__main__":
    main()
