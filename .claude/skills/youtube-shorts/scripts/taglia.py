#!/usr/bin/env python3
"""Uso: taglia.py video.mp4 clip.json cartella-uscita"""
import json
import re
import subprocess
import sys
from pathlib import Path


def secondi(t):
    n = 0.0
    for parte in str(t).replace(",", ".").split(":"):
        n = n * 60 + float(parte)
    return n


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    video, lista, uscita = sys.argv[1:]
    clip = json.loads(Path(lista).read_text(encoding="utf-8"))
    durata = float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video],
        check=True, capture_output=True, text=True).stdout)

    lavori = []  # controlla tutto prima di tagliare
    for c in clip:
        a, b = secondi(c["inizio"]), secondi(c["fine"])
        modo, centro = c.get("modo", "ritaglio"), float(c.get("centro", 0.5))
        if not re.fullmatch(r"[\w-]+", c["nome"]):
            sys.exit(f"Nome non valido: {c['nome']}")
        if not 0 <= a < b <= durata + 0.1:
            sys.exit(f"{c['nome']}: tempi fuori dal video ({durata:.1f} s)")
        if b - a > 180:
            sys.exit(f"{c['nome']}: dura {b - a:.0f} s, il massimo per uno Short e' 180")
        if modo not in ("ritaglio", "sfondo") or not 0 <= centro <= 1:
            sys.exit(f"{c['nome']}: 'modo' o 'centro' non valido")
        lavori.append((c["nome"], a, b, modo, centro))

    Path(uscita).mkdir(parents=True, exist_ok=True)
    pieno = "scale=1080:1920:force_original_aspect_ratio=increase"
    for nome, a, b, modo, centro in lavori:
        if modo == "ritaglio":
            filtro = f"[0:v]{pieno},crop=1080:1920:(iw-1080)*{centro}:(ih-1920)/2,setsar=1[v]"
        else:
            filtro = (f"[0:v]split[s][f];[s]{pieno},crop=1080:1920,boxblur=30:2[s1];"
                      "[f]scale=1080:1920:force_original_aspect_ratio=decrease[f1];"
                      "[s1][f1]overlay=(W-w)/2:(H-h)/2,setsar=1[v]")
        file = Path(uscita) / f"{nome}.mp4"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-t", str(b - a), "-i", video,
             "-filter_complex", filtro, "-map", "[v]", "-map", "0:a:0?",
             "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(file)], check=True)
        print(f"{file}  {b - a:.1f} s")


if __name__ == "__main__":
    main()
