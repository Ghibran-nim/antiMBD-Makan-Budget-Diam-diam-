from app.alat import masalah


def test_akar_masalah_tidak_dihitung_dua_kali():
    assert masalah({"kueri_harga_acuan": "janggal", "hitung_biaya_per_penerima": "janggal"}) == {"kueri_harga_acuan"}
    assert masalah({"cek_kelengkapan_bukti": "data_kurang", "cari_nota_serupa": "data_kurang"}) == {"cek_kelengkapan_bukti"}
    assert masalah({"hitung_biaya_per_penerima": "janggal"}) == {"hitung_biaya_per_penerima"}
