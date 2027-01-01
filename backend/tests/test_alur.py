from sqlalchemy import update

from app import layanan
from app.audit import periksa_rantai
from app.basisdata import LogAgen, Persetujuan, Sesi
from tests.conftest import PNG


def test_pemeriksaan_menandai_kasus_demo(b):
    p = b.periksa()
    assert p["status"] == "selesai"
    s = {t["transaksi"]["kode"]: ([x["kode"] for x in t["sinyal"]], t["keluaran"]) for t in b.get("/api/temuan")}
    harap = {"TRX-049": "harga_tinggi", "TRX-050": "jumlah_berlebih", "TRX-052": "nota_ganda", "TRX-053": "selisih_transfer",
             "TRX-054": "transaksi_pecah", "TRX-057": "pola_tidak_biasa", "TRX-058": "bukti_kurang", "TRX-059": "hitungan_salah"}
    for kode, sinyal in harap.items():
        assert sinyal in s[kode][0] and s[kode][1] != "terjelaskan", kode
    # Harga di atas acuan, tetapi vendor lain juga memberi harga serupa
    assert {s[f"TRX-0{n}"][1] for n in (60, 61, 62)} == {"terjelaskan"}
    # Transaksi biasa tidak ikut ditandai
    assert not [k for k in s if int(k[-3:]) < 49 and "lewat_anggaran" not in s[k][0]]


def test_aksi_tanpa_persetujuan_ditolak(b):
    b.periksa()
    t = b.temuan("TRX-049")
    r = b.post(f"/api/persetujuan/{t['persetujuan'][0]['id']}/jalankan")
    assert r.status_code == 409 and "belum ada persetujuan" in r.json()["detail"]
    assert b.temuan("TRX-049")["klarifikasi"] == [] and b.get("/api/klarifikasi", "pencatat") == []


def test_pencatat_tidak_bisa_memutuskan(b):
    b.periksa()
    p = b.temuan("TRX-049")["persetujuan"][0]["id"]
    assert b.post(f"/api/persetujuan/{p}/putuskan", "pencatat", json={"keputusan": "setujui"}).status_code == 403
    assert b.c.get("/api/temuan", headers=b.h["pencatat"]).status_code == 403
    assert b.c.get("/api/temuan").status_code == 401
    assert b.c.get("/api/temuan", headers={"Authorization": b.h["pengawas"]["Authorization"][:-1] + "x"}).status_code == 401


def test_ubah_setujui_jawab_lalu_sah(b):
    b.periksa()
    assert b.putus("TRX-049", "kirim_klarifikasi", isi="Mohon kirim penawaran pembanding.").status_code == 200
    t = b.temuan("TRX-049")
    assert t["status"] == "menunggu_jawaban" and t["persetujuan"][0]["diubah"]
    assert t["klarifikasi"][0]["pertanyaan"] == "Mohon kirim penawaran pembanding."
    t = b.jawab("TRX-049", harga_pembanding="40.000")
    assert t["keluaran"] == "terjelaskan" and t["status"] == "menunggu_keputusan"  # agen tidak menutup sendiri
    assert b.putus("TRX-049", "tutup_kasus").status_code == 200
    assert b.temuan("TRX-049")["status"] == "ditutup"


def test_jawaban_tanpa_lampiran_tidak_membebaskan(b):
    b.periksa()
    b.putus("TRX-049", "kirim_klarifikasi")
    t = b.jawab("TRX-049", berkas=False, harga_pembanding="41000")
    assert t["keluaran"] == "perlu_ditinjau"
    assert [p["aksi"] for p in t["persetujuan"] if p["status"] == "menunggu"] == ["teruskan"]


def test_lampiran_yang_tidak_bisa_dihitung_diserahkan_ke_manusia(b):
    b.periksa()
    b.putus("TRX-054", "kirim_klarifikasi")
    t = b.jawab("TRX-054")
    assert t["keluaran"] == "perlu_ditinjau" and not [p for p in t["persetujuan"] if p["status"] == "menunggu"]
    assert b.post(f"/api/temuan/{t['id']}/tindakan", json={"aksi": "tutup_kasus", "isi": "Surat persetujuan sesuai."}).status_code == 200


def test_tahan_dana_lalu_pengembalian(b):
    b.periksa()
    assert b.putus("TRX-053", "tahan_dana").status_code == 200
    assert b.temuan("TRX-053")["dana_ditahan"]
    b.putus("TRX-053", "kirim_klarifikasi")
    assert b.jawab("TRX-053", nominal_pengembalian="1.000.000")["keluaran"] == "terjelaskan"
    b.putus("TRX-053", "tutup_kasus")
    assert not b.temuan("TRX-053")["dana_ditahan"]


def test_tolak_wajib_alasan_dan_tidak_bisa_dua_kali(b):
    b.periksa()
    p = b.temuan("TRX-050")["persetujuan"][0]["id"]
    url = f"/api/persetujuan/{p}/putuskan"
    assert b.post(url, json={"keputusan": "tolak"}).status_code == 409
    assert b.post(url, json={"keputusan": "tolak", "catatan": "Sudah dijelaskan lisan."}).status_code == 200
    assert b.post(url, json={"keputusan": "setujui"}).status_code == 409
    assert b.temuan("TRX-050")["klarifikasi"] == []


def test_periksa_dua_kali_tidak_menggandakan_kasus(b):
    b.periksa()
    n = len(b.get("/api/temuan"))
    assert b.periksa()["ringkasan"]["ditandai"] == 0
    assert len(b.get("/api/temuan")) == n


def test_instruksi_menyaring_unit(b):
    p = b.periksa("Periksa Divisi Konsumsi bulan Oktober")
    assert "Divisi Konsumsi; Oktober" in p["rencana"][0]["hasil"]
    assert {t["transaksi"]["unit_kerja"] for t in b.get("/api/temuan")} == {"Divisi Konsumsi"}


def test_gagal_di_tengah_bisa_dilanjutkan(b, monkeypatch):
    asli, hitung = layanan.selidiki, []

    def rusak(*a, **k):
        hitung.append(1)
        if len(hitung) == 4:
            raise RuntimeError("rahasia internal")
        return asli(*a, **k)

    monkeypatch.setattr(layanan, "selidiki", rusak)
    p = b.periksa()
    assert p["status"] == "gagal" and "rahasia" not in p["galat"]
    selesai = [t["id"] for t in b.get("/api/temuan") if t["status"] != "antre"]
    assert len(selesai) == 3
    assert b.post(f"/api/pemeriksaan/{p['id']}/lanjutkan", json={"mode": "aturan"}).status_code == 200
    b.tunggu(lambda: b.get("/api/pemeriksaan/terakhir")["status"] == "selesai")
    assert all(t["status"] == "menunggu_keputusan" for t in b.get("/api/temuan"))
    assert all(len([p for p in b.get(f"/api/temuan/{i}")["persetujuan"] if p["aksi"] == "kirim_klarifikasi"]) <= 1 for i in selesai)


def test_nota_harus_dikonfirmasi(b):
    r = b.post("/api/bukti/gambar", "pencatat", files={"berkas": ("n.png", PNG)}, data={"kode": "NOTA-900"})
    assert r.status_code == 200 and r.json()["status_baca"] == "perlu_konfirmasi"
    i = r.json()["id"]
    assert b.post(f"/api/bukti/{i}/konfirmasi", "pencatat", json={"vendor": "V", "total_nota": 1000}).status_code == 200
    assert b.post(f"/api/bukti/{i}/konfirmasi", "pencatat", json={"vendor": "V", "total_nota": 1}).status_code == 409
    assert b.post("/api/bukti/gambar", "pencatat", files={"berkas": ("n.png", b"<svg onload=1>")}, data={"kode": "N"}).status_code == 415


def test_jejak_audit_mendeteksi_perubahan(b):
    b.periksa()
    assert b.get("/api/audit/periksa")["utuh"]
    with Sesi() as db:
        baris = db.query(LogAgen).order_by(LogAgen.id.desc()).offset(5).first()
        lama = baris.pesan
        db.execute(update(LogAgen).where(LogAgen.id == baris.id).values(pesan="diubah"))
        db.commit()
        db.expire_all()
        assert periksa_rantai(db)["rusak_di"] == baris.id
        db.execute(update(LogAgen).where(LogAgen.id == baris.id).values(pesan=lama))
        db.commit()


def test_semua_aksi_punya_persetujuan(b):
    b.periksa()
    b.putus("TRX-049", "kirim_klarifikasi")
    with Sesi() as db:
        jalan = [p for p in db.query(Persetujuan) if p.dijalankan]
        assert len(jalan) == 1 and jalan[0].diputuskan_oleh == "demo-pengawas"


def test_kasus_tetap_perlu_keputusan_selama_usulan_menunggu(b):
    """TRX-052 punya dua usulan. Menyetujui satu tidak boleh menyembunyikan yang lain dari daftar."""
    menunggu = lambda: next(t["usulan_menunggu"] for t in b.get("/api/temuan") if t["transaksi"]["kode"] == "TRX-052")
    b.periksa()
    assert menunggu() == 2
    assert b.putus("TRX-052", "kirim_klarifikasi").status_code == 200
    assert menunggu() == 1
    assert b.putus("TRX-052", "tahan_dana").status_code == 200
    assert menunggu() == 0
