import os
import tempfile
import time
from pathlib import Path

# UJI_DATABASE_URL menunjuk PostgreSQL kosong khusus uji; semua isinya akan ditimpa.
os.environ["DATABASE_URL"] = os.getenv("UJI_DATABASE_URL") or f"sqlite:///{Path(tempfile.mkdtemp(), 'uji.db').as_posix()}"
os.environ["GEMINI_API_KEY"] = ""
os.environ["MODE_DEMO"] = "1"

import pytest
from fastapi.testclient import TestClient

from app.main import app

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


class Bantu:
    def __init__(self, c):
        self.c = c
        self.h = {p: {"Authorization": "Bearer " + c.post("/api/masuk-demo", json={"peran": p}).json()["token"]} for p in ("pencatat", "pengawas")}

    def get(self, url, peran="pengawas"):
        r = self.c.get(url, headers=self.h[peran])
        assert r.status_code == 200, r.text
        return r.json()

    def post(self, url, peran="pengawas", **kw):
        return self.c.post(url, headers=self.h[peran], **kw)

    def tunggu(self, siap):
        for _ in range(200):
            if siap():
                return
            time.sleep(0.05)
        raise AssertionError("waktu tunggu habis")

    def periksa(self, instruksi="Periksa data pengeluaran ini.", **kw):
        r = self.post("/api/pemeriksaan", json={"instruksi": instruksi, **kw})
        assert r.status_code == 201, r.text
        self.tunggu(lambda: self.get("/api/pemeriksaan/terakhir")["status"] != "berjalan")
        return self.get("/api/pemeriksaan/terakhir")

    def temuan(self, kode):
        i = next(t["id"] for t in self.get("/api/temuan") if t["transaksi"]["kode"] == kode)
        return self.get(f"/api/temuan/{i}")

    def putus(self, kode, aksi, **kw):
        p = next(x for x in self.temuan(kode)["persetujuan"] if x["aksi"] == aksi and x["status"] == "menunggu")
        return self.post(f"/api/persetujuan/{p['id']}/putuskan", json={"keputusan": "setujui", **kw})

    def jawab(self, kode, berkas=True, **data):
        q = next(x for x in self.get("/api/klarifikasi", "pencatat") if x["transaksi"]["kode"] == kode and not x["dijawab"])
        kw = {"files": {"berkas": ("bukti.png", PNG, "image/png")}} if berkas else {}
        r = self.post(f"/api/klarifikasi/{q['id']}/jawab", "pencatat", data={"jawaban": "Berikut penjelasannya.", **data}, **kw)
        assert r.status_code == 200, r.text
        self.tunggu(lambda: self.temuan(kode)["status"] != "diperiksa_ulang")
        return self.temuan(kode)


@pytest.fixture(scope="session")
def klien():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def b(klien):
    x = Bantu(klien)
    assert x.post("/api/demo/muat").status_code == 200
    return x
