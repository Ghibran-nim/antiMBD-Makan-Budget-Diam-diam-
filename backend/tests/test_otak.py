import pytest

from app import layanan
from app.alat import ALAT_WAJIB, masalah
from app.otak import NAMA_ALAT, SINYAL, muat_otak


def test_model_dipakai_dan_alasannya_tercatat(b):
    b.periksa()
    t = b.temuan("TRX-049")
    jenis = [x["jenis"] for x in t["log"]]
    assert "model" in jenis and jenis.index("model") < jenis.index("alat")
    assert t["bukti_tes"][0]["alat"] == "kueri_harga_acuan"


def test_model_menemukan_masalah_yang_tidak_ada_di_sinyal():
    """Nota ganda pada pagu yang sudah lama terlampaui: sinyalnya hanya nota ganda."""
    sinyal = [float(s == "nota_ganda") for s in SINYAL]
    kasus = [1.0, 0.9, 1.0, 1.3, 0.0, 0.3, 1, 1.0, *sinyal]
    o, tes = muat_otak(), {}
    while x := o.pilih(kasus, tes):
        tes[x[0]] = "janggal"
    assert set(tes) == {"cari_nota_serupa", "cek_anggaran"}


def test_akar_masalah_tidak_dihitung_dua_kali():
    assert masalah({"kueri_harga_acuan": "janggal", "hitung_biaya_per_penerima": "janggal"}) == {"kueri_harga_acuan"}


def test_model_buruk_tidak_bisa_meloloskan_kasus(b, monkeypatch):
    class Buruk:
        def pilih(self, kasus, tes, ada_jawaban=False):
            return None

        def urutan(self, kasus):
            return [0.0] * len(kasus)

    monkeypatch.setattr(layanan, "muat_otak", lambda: Buruk())
    b.periksa()
    for t in b.get("/api/temuan"):
        assert {ALAT_WAJIB[s["kode"]] for s in t["sinyal"]} <= {x["alat"] for x in t["bukti_tes"]}
    assert b.temuan("TRX-049")["keluaran"] == "butuh_bukti"


def test_pilihan_berhenti_dan_tidak_berulang():
    o, tes = muat_otak(), {}
    while x := o.pilih([1.6, 1.0, -1, 0.5, 0, 1, 1, 1] + [1] + [0] * 8, tes):
        assert x[0] not in tes
        tes[x[0]] = "janggal"
    assert 1 <= len(tes) <= 6 and set(tes) <= set(NAMA_ALAT)


def test_mode_tidak_dikenal_ditolak(b):
    assert b.post("/api/pemeriksaan", json={"instruksi": "Periksa.", "mode": "llm"}).status_code == 422


@pytest.mark.parametrize("mode", ["model", "aturan"])
def test_kedua_mode_selesai(b, mode):
    p = b.periksa(mode=mode)
    assert p["status"] == "selesai" and p["ringkasan"]["ditandai"] == 12
