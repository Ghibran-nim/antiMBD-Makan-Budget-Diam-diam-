"""Isolation Forest untuk harga dan jumlah yang janggal bila digabung, walau masing-masing di bawah ambang.

Selisih transfer, frekuensi vendor, dan porsi anggaran sengaja TIDAK menjadi fitur: ketiganya sudah
diperiksa aturan pasti, dan di data validasi keberadaannya menghapus seluruh manfaat model.
Dilatih hanya dengan transaksi normal sintetis.
"""
import json

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import IsolationForest

from . import konfigurasi as k
from .konteks import Konteks, bil

FITUR = ["rasio_harga", "rasio_kebutuhan", "biaya_per_penerima"]
NAMA = {"rasio_harga": "harga dibanding acuan", "rasio_kebutuhan": "jumlah per penerima",
        "biaya_per_penerima": "gabungan harga dan jumlah per penerima"}
BERKAS = k.AKAR / "backend" / "app" / "model_outlier.joblib"
META = k.AKAR / "backend" / "app" / "model_outlier.json"


def fitur(t, c: Konteks) -> list[float]:
    """Nilai yang tidak tersedia menjadi NaN, lalu diisi median data latih."""
    rh, rk = (float("nan") if r is None else float(np.log(max(r, 1e-3))) for r in (c.rasio_harga(t), c.rasio_kebutuhan(t)))
    return [rh, rk, rh + rk]


class ModelOutlier:
    def __init__(self, hutan, median, sebaran, ambang=1.0):
        self.hutan, self.median, self.sebaran, self.ambang = hutan, median, sebaran, ambang

    @classmethod
    def latih(cls, transaksi, c: Konteks) -> "ModelOutlier":
        x = np.array([fitur(t, c) for t in transaksi])
        med = np.nanmedian(x, axis=0)
        x = np.where(np.isnan(x), med, x)
        hutan = IsolationForest(n_estimators=200, max_samples=1024, random_state=26).fit(x)
        return cls(hutan, med, np.maximum(x.std(axis=0), 1e-3))

    def _x(self, transaksi, c):
        x = np.array([fitur(t, c) for t in transaksi], dtype=float)
        return np.where(np.isnan(x), self.median, x)

    def skor(self, transaksi, c) -> list[float]:
        return [round(float(s), 4) for s in -self.hutan.score_samples(self._x(transaksi, c))]

    def jelaskan(self, t, c) -> tuple[str, str]:
        z = (self._x([t], c)[0] - self.median) / self.sebaran
        i = int(np.argmax(np.abs(z)))
        arah = "di atas" if z[i] > 0 else "di bawah"
        return FITUR[i], f"Yang paling menonjol: {NAMA[FITUR[i]]}, {bil(round(abs(float(z[i])), 1))} simpangan baku {arah} median data latih."

    def simpan(self, meta: dict):
        joblib.dump({"versi": sklearn.__version__, "hutan": self.hutan, "median": self.median,
                     "sebaran": self.sebaran}, BERKAS, compress=3)
        META.write_text(json.dumps({"ambang": self.ambang, **meta}, indent=2, ensure_ascii=False), encoding="utf-8")


_model: ModelOutlier | None = None


def muat_model() -> ModelOutlier:
    global _model
    if _model is None:
        ambang = json.loads(META.read_text(encoding="utf-8"))["ambang"]
        isi = None
        if BERKAS.exists():
            try:
                isi = joblib.load(BERKAS)
            except Exception:  # berkas dari versi pustaka lain; latih ulang di bawah
                isi = None
        if isi and isi["versi"] == sklearn.__version__:
            _model = ModelOutlier(isi["hutan"], isi["median"], isi["sebaran"], ambang)
        else:
            from .sintetis import buat_kumpulan
            d = buat_kumpulan("latih")
            _model = ModelOutlier.latih(d["konteks"].transaksi, d["konteks"])
            _model.ambang = ambang
    return _model
