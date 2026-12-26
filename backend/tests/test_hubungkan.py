import psycopg
import pytest

from app import hubungkan


def test_mencoba_pooler_lain_dan_menyandikan_sandi(monkeypatch):
    dicoba = []

    def sambung(url, **_):
        dicoba.append(url)
        if "aws-1" in url:
            raise psycopg.OperationalError("Tenant or user not found")
        return type("K", (), {"close": lambda self: None})()

    monkeypatch.setattr(psycopg, "connect", sambung)
    url = hubungkan.cari_pooler("a" * 20, "ap-southeast-1", "p@s/s#$ %")
    assert len(dicoba) == 2 and "aws-0" in url and ":p%40s%2Fs%23%24%20%25@" in url


def test_sandi_salah_tidak_dicoba_berulang(monkeypatch):
    n = []

    def sambung(*_, **__):
        n.append(1)
        raise psycopg.OperationalError("password authentication failed")

    monkeypatch.setattr(psycopg, "connect", sambung)
    with pytest.raises(SystemExit, match="salah") as e:
        hubungkan.cari_pooler("a" * 20, "ap-southeast-1", "rahasia")
    assert len(n) == 1 and "rahasia" not in str(e.value)


def test_env_lama_dipertahankan(tmp_path):
    f = tmp_path / ".env"
    f.write_text("GEMINI_API_KEY=x\nSECRET_KEY=lama\nDATABASE_URL=\n", encoding="utf-8")
    hubungkan.simpan_env(f, {"DATABASE_URL": "baru", "SECRET_KEY": "ganti"})
    assert f.read_text(encoding="utf-8").split() == ["GEMINI_API_KEY=x", "SECRET_KEY=lama", "DATABASE_URL=baru"]
