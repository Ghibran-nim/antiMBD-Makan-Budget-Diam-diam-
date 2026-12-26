"""Latih model, pilih ambang di data validasi, lalu nilai sekali di data uji.

Jalankan dari folder backend:  python -m skrip.latih_evaluasi
"""
import json

import numpy as np

from app.deteksi import deteksi
from app.konfigurasi import AKAR
from app.model import ModelOutlier
from app.sintetis import JENIS_ANOMALI, buat_kumpulan


def tanda_aturan(d) -> set[int]:
    c, hasil = d["konteks"], set()
    for h in deteksi(c):
        if h["sinyal"]:
            hasil.add(h["transaksi"].id)
        if any(s["kode"] == "transaksi_pecah" for s in h["sinyal"]):
            hasil |= {x.id for x in c.kelompok_pecah(h["transaksi"])}
    return hasil


def ukur(ditandai: set[int], label: dict) -> dict:
    anomali = {i for i, l in label.items() if l != "normal"}
    tp, fp = len(ditandai & anomali), len(ditandai - anomali)
    p, r = tp / max(len(ditandai), 1), tp / len(anomali)
    return {"precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / max(p + r, 1e-9), 3),
            "salah_tuduh": round(fp / (len(label) - len(anomali)), 3), "tp": tp, "fp": fp, "fn": len(anomali) - tp,
            "per_jenis": {j: f"{sum(i in ditandai for i, l in label.items() if l == j)}/{sum(l == j for l in label.values())}"
                          for j in JENIS_ANOMALI}}


def main():
    latih, val, uji = (buat_kumpulan(n) for n in ("latih", "validasi", "uji"))
    m = ModelOutlier.latih(latih["konteks"].transaksi, latih["konteks"])

    atur = tanda_aturan(val)
    skor = dict(zip((t.id for t in val["konteks"].transaksi), m.skor(val["konteks"].transaksi, val["konteks"])))
    kandidat = sorted(np.quantile(list(skor.values()), np.linspace(0.80, 1.0, 81)))
    m.ambang = round(float(max(kandidat, key=lambda a: (ukur(atur | {i for i, s in skor.items() if s >= a}, val["label"])["f1"], a))), 4)
    gabung_val = atur | {i for i, s in skor.items() if s >= m.ambang}

    atur_uji = tanda_aturan(uji)
    skor_uji = dict(zip((t.id for t in uji["konteks"].transaksi), m.skor(uji["konteks"].transaksi, uji["konteks"])))
    model_uji = {i for i, s in skor_uji.items() if s >= m.ambang}
    hasil = {
        "jumlah": {n: {"total": len(d["label"]), "anomali": sum(l != "normal" for l in d["label"].values())}
                   for n, d in (("latih", latih), ("validasi", val), ("uji", uji))},
        "validasi": {"aturan": ukur(atur, val["label"]), "gabungan": ukur(gabung_val, val["label"])},
        "uji": {"aturan": ukur(atur_uji, uji["label"]), "gabungan": ukur(atur_uji | model_uji, uji["label"])},
    }
    m.simpan({"evaluasi": hasil})
    (AKAR / "docs" / "evaluasi_deteksi.json").write_text(json.dumps(hasil, indent=2, ensure_ascii=False), encoding="utf-8")
    print("ambang", m.ambang)
    for n in ("validasi", "uji"):
        for v, x in hasil[n].items():
            print(n, v, x)


if __name__ == "__main__":
    main()
