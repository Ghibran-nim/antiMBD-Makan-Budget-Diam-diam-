"""Menyimpan koneksi ke .env.

  python -m app.hubungkan ID_PROYEK [WILAYAH]   Supabase
  python -m app.hubungkan gemini                kunci API Gemini

Kata sandi dan kunci diketik di terminal, tidak ditampilkan, dan hanya disimpan di .env.
"""
import getpass
import os
import re
import secrets
import sys
from urllib.parse import quote

import httpx
import psycopg


def cari_pooler(ref: str, wilayah: str, sandi: str) -> str:
    """Nomor klaster pooler berbeda antarproyek, jadi keduanya dicoba."""
    galat = ""
    for n in (1, 0):
        url = f"postgresql://postgres.{ref}:{quote(sandi, safe='')}@aws-{n}-{wilayah}.pooler.supabase.com:5432/postgres?sslmode=require"
        try:
            psycopg.connect(url, connect_timeout=15).close()
            return url
        except psycopg.OperationalError as e:
            galat = str(e)
            if "password authentication failed" in galat:
                sys.exit("Kata sandi database salah. Atur ulang di Supabase: Database > Settings > Reset database password.")
    sys.exit(f"Tidak bisa terhubung ke Supabase. Periksa ID proyek dan wilayahnya.\n{galat.strip()}")


def simpan_env(berkas, nilai: dict) -> None:
    baris = berkas.read_text(encoding="utf-8").splitlines() if berkas.exists() else []
    lama = {b.split("=", 1)[0].strip() for b in baris if "=" in b and b.split("=", 1)[1].strip()}
    nilai = {k: v for k, v in nilai.items() if k != "SECRET_KEY" or k not in lama}
    baris = [b for b in baris if b.split("=", 1)[0].strip() not in nilai]
    berkas.write_text("\n".join(baris + [f"{k}={v}" for k, v in nilai.items()]) + "\n", encoding="utf-8")


def cek_gemini(kunci: str) -> str:
    """Kosong bila kunci dan model bisa dipakai; memanggil info model, jadi tidak memakai kuota teks."""
    from . import konfigurasi as k
    try:
        r = httpx.get(f"{k.GEMINI_URL}/models/{k.GEMINI_MODEL}", headers={"x-goog-api-key": kunci}, timeout=20)
    except httpx.HTTPError as e:
        return f"Layanan Gemini tidak terjangkau ({type(e).__name__})."
    if r.status_code == 200:
        return ""
    if r.status_code == 404:
        return f"Model {k.GEMINI_MODEL} tidak tersedia untuk kunci ini. Atur GEMINI_MODEL di .env."
    return f"Kunci ditolak Gemini (HTTP {r.status_code}). Periksa kembali kuncinya."


def gemini() -> None:
    from . import konfigurasi as k
    kunci = getpass.getpass("Kunci API Gemini (tidak terlihat saat ditempel): ").strip()
    if not re.fullmatch(r"[\w.-]{20,200}", kunci):
        sys.exit("Isian ini tidak berbentuk kunci API.")
    if galat := cek_gemini(kunci):
        sys.exit(galat)
    simpan_env(k.AKAR / ".env", {"GEMINI_API_KEY": kunci})
    print(f"Kunci tersimpan di .env. Agen memakai {k.GEMINI_MODEL}.")


def main() -> None:
    if sys.argv[1:] == ["gemini"]:
        return gemini()
    if len(sys.argv) not in (2, 3) or not re.fullmatch(r"[a-z]{20}", sys.argv[1]):
        sys.exit(__doc__)
    wilayah = sys.argv[2] if len(sys.argv) == 3 else "ap-southeast-1"
    if not re.fullmatch(r"[a-z0-9-]+", wilayah):
        sys.exit(__doc__)
    sandi = getpass.getpass("Kata sandi database Supabase (tidak terlihat saat diketik): ")
    if not sandi:
        sys.exit("Kata sandi kosong.")
    url = cari_pooler(sys.argv[1], wilayah, sandi)
    siapkan(url)


def siapkan(url: str) -> None:
    os.environ["DATABASE_URL"] = url  # harus diatur sebelum modul aplikasi dimuat
    from sqlalchemy import func, select

    from . import demo, konfigurasi as k
    from .audit import catat
    from .basisdata import Dasar, Sesi, Transaksi, siapkan_tabel

    print("Terhubung. Menyiapkan tabel...")
    siapkan_tabel()
    with Sesi() as db:
        if k.MODE_DEMO:
            demo.pastikan_akun(db)
        n = db.scalar(select(func.count(Transaksi.id)))
        if k.MODE_DEMO and not n:
            n = demo.muat_ulang(db)
            catat(db, "sistem", "data", f"Data demo dimuat ({n} transaksi).")
    simpan_env(k.AKAR / ".env", {"DATABASE_URL": url, "SECRET_KEY": secrets.token_hex(32)})
    print(f"Selesai: {len(Dasar.metadata.tables)} tabel siap, {n} transaksi. Pengaturan disimpan di .env.")


if __name__ == "__main__":
    main()
