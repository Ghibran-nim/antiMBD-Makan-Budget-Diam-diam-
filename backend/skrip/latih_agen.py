"""Latih model agen, pilih ambang di data validasi, lalu nilai sekali di data uji.

Jalankan dari folder backend:  python -m skrip.latih_agen
Pembanding:  aturan = pemetaan sinyal ke alat;  semua = kedelapan alat selalu dijalankan.
"""
import numpy as np
from sklearn.metrics import roc_auc_score

from app import otak
from app.alat import ALAT_WAJIB, masalah
from app.model import muat_model


def jalankan(kasus, pilih) -> dict:
    """Berapa bagian masalah yang terungkap, dan dengan berapa tes."""
    n_tes = ketemu = ada = lengkap = 0
    for s in kasus:
        nyata = masalah(s["hasil"])
        dipakai = pilih(s)
        n_tes += len(dipakai)
        ketemu += len(nyata & set(dipakai))
        ada += len(nyata)
        lengkap += nyata <= set(dipakai)
    return {"terungkap": round(ketemu / ada, 3), "kasus_lengkap": round(lengkap / len(kasus), 3),
            "tes_per_kasus": round(n_tes / len(kasus), 2), "tes_berguna": round(ketemu / n_tes, 3)}


def aturan(s):
    return list(dict.fromkeys(ALAT_WAJIB[x["kode"]] for x in s["h"]["sinyal"]))


def model(o):
    def f(s):
        tes = {}
        while x := o.pilih(s["x"], tes):
            tes[x[0]] = s["hasil"][x[0]]
        return list(tes)
    return f


def urutan(kasus, skor) -> dict:
    y = np.array([s["bermasalah"] for s in kasus])
    atas = np.argsort(-np.array(skor), kind="stable")[:len(kasus) // 4]
    return {"auc": round(float(roc_auc_score(y, skor)), 3), "tepat_di_seperempat_teratas": round(float(y[atas].mean()), 3)}


def main():
    outlier = muat_model()
    latih, val, uji = (otak.kumpulkan(otak.BENIH[n], outlier) for n in ("latih", "validasi", "uji"))
    o = otak.latih(latih)
    pilihan = []
    for a in (0.2, 0.3, 0.4, 0.5, 0.6, 0.7):
        o.ambang = a
        m = jalankan(val, model(o))
        pilihan.append((round(2 * m["terungkap"] * m["tes_berguna"] / (m["terungkap"] + m["tes_berguna"]), 4), a))
        print("validasi", a, m)
    o.ambang = max(pilihan)[1]
    hasil = {"kasus": {"latih": len(latih), "validasi": len(val), "uji": len(uji)},
             "pemilih": {"aturan": jalankan(uji, aturan), "model": jalankan(uji, model(o)), "semua": jalankan(uji, lambda s: list(otak.NAMA_ALAT))},
             "pengurut": {"bobot_tetap": urutan(uji, [s["h"]["prioritas"] for s in uji]), "model": urutan(uji, o.urutan([s["x"] for s in uji])),
                          "bagian_bermasalah": round(float(np.mean([s["bermasalah"] for s in uji])), 3)}}
    otak.simpan(o, {"evaluasi": hasil})
    print("ambang", o.ambang)
    for n in ("kasus", "pemilih", "pengurut"):
        print(n, hasil[n])


if __name__ == "__main__":
    main()
