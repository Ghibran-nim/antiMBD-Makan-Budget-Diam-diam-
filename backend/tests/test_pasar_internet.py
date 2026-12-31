"""Alat cari_harga_pasar_internet diuji dengan server Gemini tiruan; tidak ada panggilan jaringan."""
import json

import httpx
import pytest

from app import gemini, layanan
from app.agen import deklarasi_alat
from app.alat import ALAT, ALAT_INFO, cari_harga_pasar_internet
from app.basisdata import HargaAcuan
from app.konteks import Konteks

URL = [{"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", "title": "tokopedia.com"}},
       {"web": {"uri": "https://contoh.id/nasi-kotak", "title": "contoh.id"}},
       {"web": {"uri": "javascript:alert(1)", "title": "jahat"}}]
JSON_HARGA = '```json\n{"harga_bawah": 30000, "harga_atas": 45000, "median": 38000}\n```'


def jawaban(teks=JSON_HARGA, chunks=URL):
    kandidat = {"content": {"role": "model", "parts": [{"text": teks}]}}
    if chunks is not None:
        kandidat["groundingMetadata"] = {"groundingChunks": chunks}
    return httpx.Response(200, json={"candidates": [kandidat]})


def klien(handler):
    minta = []

    def tangani(req):
        minta.append(json.loads(req.content))
        return handler(req)

    return gemini.Gemini(httpx.MockTransport(tangani), jeda=0), minta


@pytest.fixture
def kunci(monkeypatch):
    monkeypatch.setattr(gemini.k, "GEMINI_API_KEY", "uji")


@pytest.fixture
def c():
    return Konteks([], [], [HargaAcuan(barang="Nasi kotak", satuan="kotak", harga=25000, kebutuhan_per_orang=1, sumber="Survei fiktif")], [], [])


def test_berhasil_memakai_google_search_dan_sumber_asli(kunci, c):
    g, minta = klien(lambda r: jawaban())
    h = cari_harga_pasar_internet("Nasi kotak", "kotak", c, g)
    d = h["data"]
    assert d["status"] == "berhasil" and h["nilai"] == "informasi"
    assert (d["rentang_harga_bawah"], d["rentang_harga_atas"], d["estimasi_median"]) == (30000, 45000, 38000)
    # hanya tautan http(s) dari groundingMetadata; "javascript:" dibuang
    assert d["sumber_url"] == [URL[0]["web"]["uri"], URL[1]["web"]["uri"]] and d["sumber_judul"][0] == "tokopedia.com"
    assert d["acuan_lokal"] == 25000
    assert len(minta) == 1 and minta[0]["tools"] == [{"google_search": {}}]


def test_batas_waktu_diteruskan_ke_klien(kunci, c, monkeypatch):
    diminta = {}

    def tangani(req):
        diminta.update(req.extensions["timeout"])
        return jawaban()

    cari_harga_pasar_internet("Nasi kotak", "kotak", c, gemini.Gemini(httpx.MockTransport(tangani), jeda=0))
    assert set(diminta.values()) == {8.0}


def test_fallback_tanpa_kunci_tidak_memanggil_jaringan(monkeypatch, c):
    monkeypatch.setattr(gemini.k, "GEMINI_API_KEY", "")
    g, minta = klien(lambda r: pytest.fail("tidak boleh memanggil jaringan"))
    h = cari_harga_pasar_internet("Nasi kotak", "kotak", c, g)
    d = h["data"]
    assert d["status"] == "fallback_lokal" and not minta
    assert (d["rentang_harga_bawah"], d["rentang_harga_atas"], d["estimasi_median"]) == (25000, 25000, 25000)
    assert d["sumber_url"] == [] and d["sumber_lokal"] == "Survei fiktif" and "kunci" in d["alasan_fallback"]


def test_fallback_tanpa_klien(kunci, c):
    assert cari_harga_pasar_internet("Nasi kotak", "kotak", c)["data"]["status"] == "fallback_lokal"


def _timeout(req):
    raise httpx.ReadTimeout("lambat", request=req)


def _putus(req):
    raise httpx.ConnectError("putus", request=req)


def _meledak(req):
    raise RuntimeError("tidak terduga")


@pytest.mark.parametrize("handler, kata", [
    (lambda r: httpx.Response(429, json={}), "Kuota"),
    (lambda r: httpx.Response(503, json={}), "HTTP 503"),
    (lambda r: httpx.Response(400, json={}), "HTTP 400"),
    (_timeout, "8 detik"),
    (_putus, "tidak terjangkau"),
    (_meledak, "kesalahan"),
    (lambda r: jawaban("Maaf, saya tidak tahu."), "tidak dapat dipahami"),
    (lambda r: jawaban('{"harga_bawah": null, "harga_atas": null, "median": null}'), "masuk akal"),
    (lambda r: jawaban('{"harga_bawah": 50000, "harga_atas": 40000, "median": 45000}'), "masuk akal"),
    (lambda r: jawaban('{"harga_bawah": -1, "harga_atas": 40000, "median": 3}'), "masuk akal"),
    (lambda r: jawaban(chunks=None), "sumber"),  # angka tanpa sumber web hanyalah tebakan model
    (lambda r: jawaban(chunks=[{"web": {"uri": "ftp://x"}}]), "sumber"),
    (lambda r: httpx.Response(200, json={"candidates": []}), "tidak dapat dipahami"),
])
def test_semua_kegagalan_menjadi_fallback_lokal(kunci, c, handler, kata):
    h = cari_harga_pasar_internet("Nasi kotak", "kotak", c, klien(handler)[0])
    d = h["data"]
    assert d["status"] == "fallback_lokal" and h["nilai"] == "informasi"
    assert d["estimasi_median"] == 25000 and d["sumber_url"] == [] and kata in d["alasan_fallback"]
    assert "25.000" in h["ringkas"]


def test_fallback_tanpa_acuan_lokal_tetap_aman(kunci, c):
    d = cari_harga_pasar_internet("Barang aneh", "unit", c, klien(lambda r: httpx.Response(429, json={}))[0])["data"]
    assert d["status"] == "fallback_lokal" and d["estimasi_median"] is None and d["sumber_url"] == []


def test_terdaftar_sebagai_alat_ke_9_dan_hanya_membaca():
    assert len(ALAT) + len(ALAT_INFO) == 9 and "cari_harga_pasar_internet" not in ALAT
    nama = [x["name"] for x in deklarasi_alat()]
    assert "cari_harga_pasar_internet" in nama
    d = next(x for x in deklarasi_alat() if x["name"] == "cari_harga_pasar_internet")
    assert d["parameters"]["required"] == ["barang", "satuan"]


# ---------- lewat agen ----------
def _kode(badan):
    t = badan["contents"][0]["parts"][0]["text"]
    return json.loads(t[t.index("{"):t.rindex("}") + 1])["transaksi"]["kode"]


def _panggil(nama, **arg):
    return {"functionCall": {"name": nama, "args": arg, "id": "id-1"}, "thoughtSignature": "ttd"}


def _pasang(b, monkeypatch, langkah):
    """langkah(kode, giliran) -> daftar parts. Permintaan pencarian dijawab terpisah dan dicatat."""
    monkeypatch.setattr(gemini.k, "GEMINI_API_KEY", "uji")
    pencarian = []

    def tangani(req):
        badan = json.loads(req.content)
        if "google_search" in json.dumps(badan.get("tools", [])):
            pencarian.append(badan)
            return jawaban()
        g = sum(c["role"] == "model" for c in badan["contents"])
        return httpx.Response(200, json={"candidates": [{"content": {"role": "model", "parts": langkah(_kode(badan), g)}}]})

    llm = gemini.Gemini(httpx.MockTransport(tangani), jeda=0)
    monkeypatch.setattr(layanan, "buat_llm", lambda mode: llm if mode == "llm" else None)
    return pencarian


def test_agen_memanggil_alat_internet_tetapi_tidak_dijadikan_penentu(b, monkeypatch):
    def langkah(kode, g):
        if kode != "TRX-049":
            return [_panggil("cek_anggaran", kode_transaksi=kode)] if g == 0 else [_panggil("simpulkan", keluaran="butuh_bukti", ringkasan="Perlu bukti.", pertanyaan="Mohon kirim bukti.")]
        if g == 0:
            return [_panggil("cari_harga_pasar_internet", barang="Nasi kotak", satuan="kotak")]
        if g == 1:
            return [_panggil("kueri_harga_acuan", kode_transaksi=kode)]
        return [_panggil("simpulkan", keluaran="terjelaskan", ringkasan="Harga pasar internet wajar.")]
    pencarian = _pasang(b, monkeypatch, langkah)
    b.periksa("Periksa Divisi Konsumsi bulan Oktober", mode="llm")
    t = b.temuan("TRX-049")
    tes = {x["alat"]: x["hasil"] for x in t["bukti_tes"]}
    assert tes["cari_harga_pasar_internet"]["data"]["status"] == "berhasil" and len(pencarian) == 1
    assert tes["cari_harga_pasar_internet"]["data"]["sumber_url"][0].startswith("https://")
    # Hasil internet hanya informasi: model tetap tidak bisa membebaskan kasus yang tes lokalnya belum sesuai.
    assert t["keluaran"] == "butuh_bukti" and [p["aksi"] for p in t["persetujuan"] if p["status"] == "menunggu"] == ["kirim_klarifikasi"]
    assert any(x["jenis"] == "alat" and "cari_harga_pasar_internet" in x["pesan"] for x in t["log"])


def test_agen_menolak_pencarian_di_luar_barang_kasus(b, monkeypatch):
    def langkah(kode, g):
        if g == 0:
            return [_panggil("cari_harga_pasar_internet", barang="gaji direktur bulan ini", satuan="orang")]
        return [_panggil("simpulkan", keluaran="butuh_bukti", ringkasan="Perlu bukti.", pertanyaan="Mohon kirim bukti.")]
    pencarian = _pasang(b, monkeypatch, langkah)
    b.periksa("Periksa Divisi Konsumsi bulan Oktober", mode="llm")
    t = b.temuan("TRX-049")
    assert not pencarian and "cari_harga_pasar_internet" not in [x["alat"] for x in t["bukti_tes"]]


def test_agen_tetap_jalan_saat_pencarian_gagal(b, monkeypatch):
    def langkah(kode, g):
        if g == 0:
            return [_panggil("cari_harga_pasar_internet", barang="Nasi kotak", satuan="kotak")] if kode == "TRX-049" else [_panggil("cek_anggaran", kode_transaksi=kode)]
        return [_panggil("simpulkan", keluaran="butuh_bukti", ringkasan="Perlu bukti.", pertanyaan="Mohon kirim bukti.")]
    _pasang(b, monkeypatch, langkah)
    monkeypatch.setattr(gemini.k, "BATAS_WAKTU_PENCARIAN", 0.001)
    monkeypatch.setattr(gemini.Gemini, "cari_harga_pasar", lambda self, barang, satuan: (_ for _ in ()).throw(gemini.GalatLLM("Pencarian internet melewati 8 detik.")))
    p = b.periksa("Periksa Divisi Konsumsi bulan Oktober", mode="llm")
    d = next(x for x in b.temuan("TRX-049")["bukti_tes"] if x["alat"] == "cari_harga_pasar_internet")["hasil"]["data"]
    assert p["status"] == "selesai" and d["status"] == "fallback_lokal" and d["estimasi_median"] == 25000
