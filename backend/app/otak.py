"""Model agen yang dilatih sendiri. Berjalan lokal, tanpa layanan luar.

Pemilih alat: untuk tiap alat, memperkirakan peluang tes itu menemukan sesuatu, dengan melihat transaksi,
sinyal, dan hasil tes yang sudah dijalankan. Labelnya adalah hasil tes yang sebenarnya, jadi model belajar
dari akibat pilihannya, bukan menyalin tabel ALAT_WAJIB.

Pengurut: memperkirakan kasus mana yang paling mungkin bermasalah, dipakai HANYA untuk urutan pemeriksaan.
"""
import json
import random

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier

from . import konfigurasi as k
from .alat import ALAT, Jawaban, masalah
from .deteksi import LABEL, deteksi
from .konteks import Konteks

NAMA_ALAT, SINYAL, NILAI = list(ALAT), list(LABEL), ["wajar", "janggal", "data_kurang", "dijawab"]
BERKAS = k.AKAR / "backend" / "app" / "model_agen.joblib"
META = k.AKAR / "backend" / "app" / "model_agen.json"
BENIH = {"latih": range(1000, 1008), "validasi": range(2000, 2002), "uji": range(4000, 4003)}


def fitur_kasus(t, sinyal: list, c: Konteks) -> list[float]:
    """-1 berarti data tidak tersedia."""
    ada, a, d = {s["kode"] for s in sinyal}, c.anggaran_untuk(t), c.selisih_transfer(t)
    pasar, n = c.harga_pembanding(t)
    return [c.rasio_harga(t) or -1, c.rasio_kebutuhan(t) or -1, t.harga_satuan / pasar if n >= 2 else -1,
            c.kumulatif[t.id] / a if a else -1, -1 if d is None else min(abs(d) / max(t.total, 1), 5),
            t.total / k.BATAS_PERSETUJUAN, len(c.sekitar_vendor(t)), float(bool(c.bukti_sah(t))),
            *(float(s in ada) for s in SINYAL)]


def fitur_riwayat(tes: dict[str, str], ada_jawaban: bool) -> list[float]:
    return [float(tes.get(a) == n) for a in NAMA_ALAT for n in NILAI] + [float(ada_jawaban)]


class Otak:
    def __init__(self, pemilih, pengurut, ambang: float):
        self.pemilih, self.pengurut, self.ambang = pemilih, pengurut, ambang

    def peluang(self, kasus: list, tes: dict[str, str], ada_jawaban: bool) -> dict[str, float]:
        x = np.array([kasus + fitur_riwayat(tes, ada_jawaban)])
        return dict(zip(NAMA_ALAT, (float(p[0, 1]) for p in self.pemilih.predict_proba(x))))

    def pilih(self, kasus: list, tes: dict[str, str], ada_jawaban: bool = False) -> tuple[str, float] | None:
        """Alat berikutnya, atau None bila tes lain kecil kemungkinannya menambah informasi."""
        sisa = {a: p for a, p in self.peluang(kasus, tes, ada_jawaban).items() if a not in tes}
        if not sisa or len(tes) >= k.MAKS_LANGKAH_AGEN:
            return None
        a = max(sisa, key=sisa.get)
        return (a, sisa[a]) if not tes or sisa[a] >= self.ambang else None

    def urutan(self, kasus: list[list[float]]) -> list[float]:
        return [float(p) for p in self.pengurut.predict_proba(np.array(kasus))[:, 1]] if kasus else []


def kumpulkan(benih, outlier) -> list[dict]:
    """Kasus yang ditandai detektor, lengkap dengan hasil kedelapan tes."""
    from .sintetis import buat_kasus_agen
    kasus = []
    for b in benih:
        d = buat_kasus_agen(b)
        c = d["konteks"]
        for h in deteksi(c, outlier):
            if h["sinyal"]:
                t = h["transaksi"]
                anggota = [t, *(c.kelompok_pecah(t) if any(s["kode"] == "transaksi_pecah" for s in h["sinyal"]) else [])]
                kasus.append({"x": fitur_kasus(t, h["sinyal"], c), "h": h, "c": c,
                              "hasil": {a: ALAT[a][0](t, c, None)["nilai"] for a in NAMA_ALAT},
                              "jawab": {a: ALAT[a][0](t, c, Jawaban("ada", {}, True))["nilai"] for a in NAMA_ALAT},
                              "bermasalah": any(d["label"][x.id] != "normal" for x in anggota)})
    return kasus


def latih(kasus: list[dict], ambang: float = 0.5) -> Otak:
    r, x, y = random.Random(7), [], []
    for s in kasus:
        for kunci, dijawab in (("hasil", False), ("hasil", False), ("hasil", False), ("jawab", True)):
            sudah = r.sample(NAMA_ALAT, r.choice([0, 0, 1, 2, 3]))
            x.append(s["x"] + fitur_riwayat({a: s[kunci][a] for a in sudah}, dijawab))
            y.append([int(a in masalah(s[kunci])) for a in NAMA_ALAT])
    pemilih = RandomForestClassifier(n_estimators=80, min_samples_leaf=4, max_features=0.5, random_state=26)
    pemilih.fit(np.array(x), np.array(y))
    pengurut = RandomForestClassifier(n_estimators=150, min_samples_leaf=8, random_state=26)
    pengurut.fit(np.array([s["x"] for s in kasus]), np.array([int(s["bermasalah"]) for s in kasus]))
    return Otak(pemilih, pengurut, ambang)


def simpan(o: Otak, meta: dict) -> None:
    joblib.dump({"versi": sklearn.__version__, "pemilih": o.pemilih, "pengurut": o.pengurut}, BERKAS, compress=3)
    META.write_text(json.dumps({"ambang": o.ambang, **meta}, indent=2, ensure_ascii=False), encoding="utf-8")


_otak: Otak | None = None


def muat_otak() -> Otak:
    global _otak
    if _otak is None:
        ambang, isi = json.loads(META.read_text(encoding="utf-8"))["ambang"], None
        if BERKAS.exists():
            try:
                isi = joblib.load(BERKAS)
            except Exception:  # berkas dari versi pustaka lain; latih ulang di bawah
                isi = None
        if isi and isi["versi"] == sklearn.__version__:
            _otak = Otak(isi["pemilih"], isi["pengurut"], ambang)
        else:
            from .model import muat_model
            _otak = latih(kumpulkan(BENIH["latih"], muat_model()), ambang)
    return _otak
