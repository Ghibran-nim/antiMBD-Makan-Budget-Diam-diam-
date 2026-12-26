"""Uji pemilihan alat pada 20 kasus.

  python -m skrip.evaluasi_agen          mode aturan
  python -m skrip.evaluasi_agen --llm    Gemini (butuh GEMINI_API_KEY, memakai kuota)

Yang dinilai: apakah alat yang diharapkan benar-benar dipilih oleh perencana, bukan oleh pagar pengaman.
"""
import json
import random
import sys

from app import gemini, konfigurasi as k
from app.agen import selidiki
from app.alat import ALAT_WAJIB
from app.deteksi import deteksi
from app.model import muat_model
from app.sintetis import buat_kumpulan


def main():
    pakai_llm = "--llm" in sys.argv
    if pakai_llm and not gemini.tersedia():
        sys.exit("GEMINI_API_KEY belum diatur.")
    llm = gemini.Gemini() if pakai_llm else None
    c = buat_kumpulan("validasi")["konteks"]
    per_sinyal: dict[str, list] = {}
    for h in deteksi(c, muat_model()):
        if len(h["sinyal"]) == 1:
            per_sinyal.setdefault(h["sinyal"][0]["kode"], []).append(h)
    r, kasus = random.Random(5), []
    while len(kasus) < 20 and any(per_sinyal.values()):  # bergiliran supaya jenisnya merata
        for daftar in per_sinyal.values():
            if daftar and len(kasus) < 20:
                kasus.append(daftar.pop(r.randrange(len(daftar))))
    rinci, benar = [], 0
    for h in kasus:
        alat, pagar = [], []

        def log(jenis, pesan, data):
            if jenis == "alat" and not pagar:
                alat.append(data["alat"])
            elif jenis == "pagar" and "terlewat" in pesan:
                pagar.append(pesan)

        hasil = selidiki(h["transaksi"], h["sinyal"], h["terkait"], c, None, llm, log)
        harap = ALAT_WAJIB[h["sinyal"][0]["kode"]]
        benar += harap in alat
        rinci.append({"sinyal": h["sinyal"][0]["kode"], "alat_diharapkan": harap, "alat_dipilih": alat, "benar": harap in alat, "keluaran": hasil["keluaran"]})
    keluar = {"mode": "llm" if pakai_llm else "aturan", "model": k.GEMINI_MODEL if pakai_llm else None, "kasus": len(kasus), "benar": benar, "rinci": rinci}
    (k.AKAR / "docs" / "evaluasi_agen.json").write_text(json.dumps(keluar, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{benar}/{len(kasus)} memilih alat yang diharapkan (mode {keluar['mode']})")


if __name__ == "__main__":
    main()
