import pytest

from app.impor import GalatImpor, angka, baca_csv, tanggal


@pytest.mark.parametrize("teks,nilai", [("1250000", 1250000), ("1.250.000", 1250000), ("Rp 1.250.000,50", 1250000.5), ("1,250,000.50", 1250000.5),
                                        ("2.5", 2.5), ("0,125", 0.125), ("0.125", 0.125), ("1,250,000", 1250000)])
def test_angka(teks, nilai):
    assert angka(teks) == nilai


@pytest.mark.parametrize("teks", ["abc", "", "1e9", "nan", "."])
def test_angka_salah(teks):
    with pytest.raises(ValueError):
        angka(teks)


def test_tanggal():
    assert tanggal("31/12/2026") == tanggal("2026-12-31")


def test_titik_koma_dan_bom():
    assert baca_csv("\ufeffUnit Kerja;Kategori;Nominal\nA;Cetak;1.000\n".encode(), "anggaran") == [{"unit_kerja": "A", "kategori": "Cetak", "nominal": "1.000"}]


def test_kolom_kurang():
    with pytest.raises(GalatImpor, match="nominal"):
        baca_csv(b"unit_kerja,kategori\nA,B\n", "anggaran")


KEPALA = "id_transaksi,tanggal,unit_kerja,kategori,barang,jumlah,satuan,harga_satuan,total,vendor,metode_bayar\n"


def test_satu_baris_salah_membatalkan_semua(b):
    sebelum = b.get("/api/data")["jumlah"]["transaksi"]
    isi = KEPALA + "X-1,2026-01-01,Unit Baru,K,B,1,buah,1000,1000,V,tunai\nX-2,bukan tanggal,U,K,B,1,buah,1000,1000,V,tunai\n"
    r = b.post("/api/unggah/transaksi", "pencatat", files={"berkas": ("t.csv", isi)})
    assert r.status_code == 422 and "Baris 3" in r.json()["daftar"][0]
    assert b.get("/api/data")["jumlah"]["transaksi"] == sebelum


def test_berkas_sama_ditolak(b):
    f = {"berkas": ("t.csv", KEPALA + "X-1,2026-01-01,U,K,B,1,buah,1000,1000,V,tunai\n")}
    assert b.post("/api/unggah/transaksi", "pencatat", files=f).status_code == 200
    assert b.post("/api/unggah/transaksi", "pencatat", files=f).status_code == 422
