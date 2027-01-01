"""Semua pengaturan dibaca dari environment variables; tidak ada kunci di kode."""
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

AKAR = Path(__file__).resolve().parents[2]
load_dotenv(AKAR / ".env")  # environment variables yang sudah ada tetap diutamakan


def _bool(nama: str, bawaan: bool) -> bool:
    return os.getenv(nama, "1" if bawaan else "0").strip().lower() in {"1", "true", "ya", "yes"}


def _url_db() -> str:
    url = os.getenv("DATABASE_URL") or f"sqlite:///{(AKAR / 'antinyawit.db').as_posix()}"
    # Supabase/Render memberi awalan postgres://, sedangkan SQLAlchemy butuh nama driver.
    for awalan in ("postgres://", "postgresql://"):
        if url.startswith(awalan):
            return "postgresql+psycopg://" + url[len(awalan):]
    return url


DATABASE_URL = _url_db()
# Tanpa SECRET_KEY, sesi masuk hangus setiap server dimulai ulang (aman untuk lokal).
SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_hex(32)
MODE_DEMO = _bool("MODE_DEMO", False)
PRODUKSI = _bool("PRODUKSI", False)  # diaktifkan di Dockerfile
ADMIN_SANDI = os.getenv("ADMIN_SANDI", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-helium").strip()
GEMINI_URL = os.getenv("GEMINI_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
ASAL_CORS = [a.strip() for a in os.getenv("ASAL_CORS", "").split(",") if a.strip()]

MAKS_LANGKAH_AGEN = int(os.getenv("MAKS_LANGKAH_AGEN", "6"))
MAKS_UKURAN_CSV = 5 * 1024 * 1024
MAKS_UKURAN_GAMBAR = 6 * 1024 * 1024
MAKS_BARIS_CSV = 20_000

# Ambang aturan. Dasar tiap angka dijelaskan di README; sesuaikan dengan SOP organisasi.
AMBANG_RASIO_HARGA = 1.30
TOLERANSI_JUMLAH = 1.10
TOLERANSI_RUPIAH = 1_000
TOLERANSI_TRANSFER = 6_500  # setara biaya admin antarbank
BATAS_PERSETUJUAN = int(os.getenv("BATAS_PERSETUJUAN", "5000000"))
JENDELA_PECAH_HARI = 7
JENDELA_NOTA_HARI = 14
JENDELA_PEMBANDING_HARI = 45


def periksa_produksi() -> None:
    """Lebih baik gagal mulai daripada berjalan dengan pengaturan yang menghilangkan data atau sesi."""
    kurang = []
    if PRODUKSI and len(os.getenv("SECRET_KEY", "")) < 32:
        kurang.append("SECRET_KEY minimal 32 karakter")
    if PRODUKSI and not MODE_DEMO and not os.getenv("DATABASE_URL"):
        kurang.append("DATABASE_URL (PostgreSQL); berkas SQLite di dalam container hilang saat diganti")
    if ADMIN_SANDI and len(ADMIN_SANDI) < 12:
        kurang.append("ADMIN_SANDI minimal 12 karakter")
    if kurang:
        raise RuntimeError("Pengaturan belum lengkap: " + "; ".join(kurang) + ".")
