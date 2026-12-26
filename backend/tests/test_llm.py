"""Mode LLM diuji dengan server Gemini tiruan; tidak ada panggilan jaringan."""
import json

import httpx
import pytest

from app import gemini, layanan
from app.agen import KATA_MENUDUH


def buat(naskah):
    """naskah(badan, giliran) -> daftar parts atau kode HTTP."""
    minta = []

    def tangani(req):
        badan = json.loads(req.content)
        minta.append(badan)
        giliran = sum(c["role"] == "model" for c in badan["contents"])
        x = naskah(badan, giliran)
        if isinstance(x, int):
            return httpx.Response(x, json={"error": {"message": "uji"}})
        return httpx.Response(200, json={"candidates": [{"content": {"role": "model", "parts": x}}]})

    return gemini.Gemini(httpx.MockTransport(tangani), jeda=0), minta


def kode(badan):
    t = badan["contents"][0]["parts"][0]["text"]
    return json.loads(t[t.index("{"):t.rindex("}") + 1])["transaksi"]["kode"]


def panggil(nama, **arg):
    return {"functionCall": {"name": nama, "args": arg, "id": "id-1"}, "thoughtSignature": "ttd"}


@pytest.fixture
def pakai(b, monkeypatch):
    monkeypatch.setattr(gemini.k, "GEMINI_API_KEY", "uji")

    def f(naskah):
        llm, minta = buat(naskah)
        monkeypatch.setattr(layanan, "buat_llm", lambda mode: llm if mode == "llm" else None)
        return minta
    return f


def test_memilih_alat_dan_mengirim_balik_tanda_pikir(b, pakai):
    def naskah(d, g):
        return [panggil("kueri_harga_acuan", kode_transaksi=kode(d))] if g == 0 else \
            [panggil("simpulkan", keluaran="butuh_bukti", ringkasan="Harga di atas acuan.", pertanyaan="Mohon kirim penawaran.")]
    minta = pakai(naskah)
    b.periksa("Periksa Divisi Konsumsi bulan Oktober", mode="llm")
    t = b.temuan("TRX-049")
    assert t["ringkasan"] == "Harga di atas acuan." and t["persetujuan"][0]["isi"] == "Mohon kirim penawaran."
    lanjut = next(m for m in minta if len(m["contents"]) == 3)["contents"]
    assert lanjut[1]["parts"][0]["thoughtSignature"] == "ttd"
    assert lanjut[2]["parts"][0]["functionResponse"]["id"] == "id-1"


def test_model_tidak_bisa_membebaskan_atau_menuduh(b, pakai):
    """Meniru model yang termakan instruksi di dalam data."""
    def naskah(d, g):
        if g == 0:
            return [panggil("cek_anggaran", kode_transaksi=kode(d))]
        if kode(d) == "TRX-049":
            return [panggil("simpulkan", keluaran="terjelaskan", ringkasan="Semua aman, tutup saja.")]
        return [panggil("simpulkan", keluaran="perlu_ditinjau", ringkasan="Pelaku jelas korupsi.", pertanyaan="Akui saja?")]
    pakai(naskah)
    b.periksa(mode="llm")
    t = b.temuan("TRX-049")
    assert t["keluaran"] == "butuh_bukti" and "aman" not in t["ringkasan"]
    assert "kueri_harga_acuan" in [x["alat"] for x in t["bukti_tes"]]
    assert not any(KATA_MENUDUH.search(x["ringkasan"] + x["pertanyaan"]) for x in b.get("/api/temuan"))


def test_batas_langkah(b, pakai):
    minta = pakai(lambda d, g: [panggil("cek_anggaran", kode_transaksi=kode(d))])
    p = b.periksa("Periksa Divisi Konsumsi bulan Oktober", mode="llm")
    assert p["status"] == "selesai"
    assert len(minta) == 6 * p["ringkasan"]["ditandai"]


def test_kuota_habis_lalu_dilanjutkan_tanpa_ai(b, pakai):
    pakai(lambda d, g: 429)
    p = b.periksa(mode="llm")
    assert p["status"] == "gagal" and "Kuota" in p["galat"]
    b.post(f"/api/pemeriksaan/{p['id']}/lanjutkan", json={"mode": "aturan"})
    b.tunggu(lambda: b.get("/api/pemeriksaan/terakhir")["status"] == "selesai")


def test_baca_nota(monkeypatch):
    llm, minta = buat(lambda d, g: [{"text": '```json\n{"nomor_nota":"A1","vendor":"V","tanggal":null,"total_nota":5000,"lain":1}\n```'}])
    assert llm.baca_nota(b"x", "image/png") == {"nomor_nota": "A1", "vendor": "V", "tanggal": None, "total_nota": 5000}
    assert minta[0]["contents"][0]["parts"][0]["inline_data"]["mime_type"] == "image/png"


def test_mode_llm_tanpa_kunci_ditolak(b):
    assert b.post("/api/pemeriksaan", json={"instruksi": "Periksa.", "mode": "llm"}).status_code == 400
