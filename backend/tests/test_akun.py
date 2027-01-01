import csv
import io

import pytest
from sqlalchemy import create_engine, inspect, text

from app import akun, basisdata, konfigurasi as k
from app.basisdata import Pengguna, Sesi
from app.keamanan import hash_sandi

SANDI = "sandi-admin-uji-1"


@pytest.fixture
def a(b):
    """Admin yang sudah siap bekerja; semua akun buatan uji dihapus lagi sesudahnya."""
    akun.pembatas.gagal.clear()
    with Sesi() as db:
        db.add(Pengguna(username="admin-uji", nama="Admin Uji", peran="admin", sandi_hash=hash_sandi(SANDI)))
        db.commit()
    b.h["admin"] = kepala(b, "admin-uji", SANDI)
    yield b
    akun.pembatas.gagal.clear()
    with Sesi() as db:
        db.query(Pengguna).filter(Pengguna.sandi_hash.is_not(None)).delete()
        db.commit()


def masuk(b, nama, sandi):
    return b.c.post("/api/masuk", json={"username": nama, "sandi": sandi})


def kepala(b, nama, sandi):
    r = masuk(b, nama, sandi)
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def tambah(a, nama="sari", peran="pengawas"):
    r = a.post("/api/pengguna", "admin", json={"username": nama, "nama": "Sari", "peran": peran})
    assert r.status_code == 201, r.text
    return r.json()


def test_akun_baru_wajib_ganti_sandi(a):
    x = tambah(a)
    h = kepala(a, "SARI", x["sandi_awal"])
    assert a.c.get("/api/temuan", headers=h).status_code == 403
    r = a.c.post("/api/saya/sandi", headers=h, json={"lama": "salah", "baru": "kata-sandi-baru"})
    assert r.status_code == 422
    r = a.c.post("/api/saya/sandi", headers=h, json={"lama": x["sandi_awal"], "baru": "kata-sandi-baru"})
    assert r.status_code == 200
    assert a.c.get("/api/temuan", headers=h).status_code == 401  # sesi lama hangus
    assert a.c.get("/api/temuan", headers={"Authorization": "Bearer " + r.json()["token"]}).status_code == 200


def test_admin_tidak_bisa_memeriksa_atau_memutuskan(a):
    assert a.c.get("/api/temuan", headers=a.h["admin"]).status_code == 403
    assert a.post("/api/pemeriksaan", "admin", json={"instruksi": "Periksa semuanya."}).status_code == 403
    assert a.c.get("/api/pengguna", headers=a.h["pengawas"]).status_code == 403
    assert a.get("/api/audit/periksa", "admin")["utuh"]


def test_nonaktif_dan_ganti_peran_mengakhiri_sesi(a):
    x = tambah(a)
    h = kepala(a, "sari", x["sandi_awal"])
    assert a.c.patch(f"/api/pengguna/{x['id']}", headers=a.h["admin"], json={"aktif": False}).status_code == 200
    assert a.c.get("/api/saya", headers=h).status_code == 401
    assert masuk(a, "sari", x["sandi_awal"]).status_code == 401
    saya = a.get("/api/saya", "admin")["id"]
    assert a.c.patch(f"/api/pengguna/{saya}", headers=a.h["admin"], json={"aktif": False}).status_code == 409


def test_percobaan_masuk_dibatasi(a):
    tambah(a)
    assert [masuk(a, "sari", "salah").status_code for _ in range(6)] == [401] * 5 + [429]
    assert masuk(a, "admin-uji", SANDI).status_code == 200  # akun lain tidak ikut terkunci


def test_data_demo_tidak_menimpa_data_asli(a):
    tambah(a)
    assert a.post("/api/demo/muat").status_code == 409


def test_sandi_tidak_pernah_keluar(a):
    x = tambah(a)
    assert "sandi_hash" not in str(a.get("/api/pengguna", "admin"))
    assert x["sandi_awal"] not in str(a.get("/api/audit", "admin"))


def test_ekspor_temuan_aman_dibuka_di_excel(b):
    b.periksa()
    r = b.c.get("/api/ekspor/temuan", headers=b.h["pengawas"])
    baris = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig")), delimiter=";"))
    assert len(baris) == len(b.get("/api/temuan")) + 1
    from app.ekspor import _sel
    assert _sel("=HYPERLINK(1)") == "'=HYPERLINK(1)" and _sel(1250000.0) == "1250000" and _sel(-2.5) == "-2,5" and _sel("") == ""
    assert b.c.get("/api/ekspor/temuan", headers=b.h["pencatat"]).status_code == 403
    assert b.c.get("/api/ekspor/audit", headers=b.h["pengawas"]).status_code == 200


def test_batalkan_transaksi_salah_unggah(b):
    b.periksa()
    cari = lambda kode: b.get(f"/api/transaksi?cari={kode}", "pencatat")["baris"]
    alasan = {"alasan": "Salah ketik jumlah."}
    assert b.post(f"/api/transaksi/{cari('TRX-052')[0]['id']}/batalkan", "pencatat", json=alasan).status_code == 409
    i = cari("TRX-001")[0]["id"]
    assert b.post(f"/api/transaksi/{i}/batalkan", "pengawas", json=alasan).status_code == 403
    assert b.post(f"/api/transaksi/{i}/batalkan", "pencatat", json=alasan).status_code == 200
    assert cari("TRX-001") == []
    log = b.get("/api/audit?jenis=data")[0]
    assert log["data"]["kode"] == "TRX-001" and b.get("/api/audit/periksa")["utuh"]


def test_kepala_keamanan_dan_batas_ukuran(b):
    r = b.c.get("/api/sehat")
    assert r.json() == {"ok": True} and "default-src 'self'" in r.headers["content-security-policy"] and r.headers["cache-control"] == "no-store"
    r = b.post("/api/unggah/transaksi", "pencatat", files={"berkas": ("a.csv", b"x" * (8 * 1024 * 1024))})
    assert r.status_code == 413


def test_produksi_menolak_pengaturan_berbahaya(monkeypatch):
    monkeypatch.setattr(k, "PRODUKSI", True)
    monkeypatch.setattr(k, "MODE_DEMO", False)
    monkeypatch.setenv("SECRET_KEY", "pendek")
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(RuntimeError, match="SECRET_KEY.*DATABASE_URL"):
        k.periksa_produksi()
    monkeypatch.setenv("SECRET_KEY", "x" * 40)
    monkeypatch.setenv("DATABASE_URL", "postgresql://contoh")
    k.periksa_produksi()


def test_admin_pertama_hanya_dibuat_sekali(b, monkeypatch):
    monkeypatch.setattr(k, "ADMIN_SANDI", "sandi-awal-dari-env")
    try:
        with Sesi() as db:
            akun.pastikan_admin(db)
            akun.pastikan_admin(db)
            semua = db.query(Pengguna).filter_by(peran="admin").all()
            assert [p.username for p in semua] == ["admin"] and semua[0].wajib_ganti
    finally:
        with Sesi() as db:
            db.query(Pengguna).filter_by(peran="admin").delete()
            db.commit()


def test_basis_data_versi_lama_dilengkapi(tmp_path):
    m = create_engine(f"sqlite:///{(tmp_path / 'lama.db').as_posix()}")
    with m.begin() as kon:
        kon.execute(text("CREATE TABLE pengguna (id INTEGER PRIMARY KEY, username VARCHAR(60), nama VARCHAR(120), peran VARCHAR(20), sandi_hash VARCHAR(255))"))
        kon.execute(text("INSERT INTO pengguna VALUES (1, 'lama', 'Lama', 'pengawas', NULL)"))
    basisdata.siapkan_tabel(m)
    basisdata.siapkan_tabel(m)
    assert {"aktif", "wajib_ganti", "versi_sesi"} <= {c["name"] for c in inspect(m).get_columns("pengguna")}
    with m.connect() as kon:
        assert tuple(kon.execute(text("SELECT aktif, wajib_ganti, versi_sesi FROM pengguna")).one()) == (1, 0, 0)
    m.dispose()
