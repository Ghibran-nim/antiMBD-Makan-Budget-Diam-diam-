from datetime import date, datetime, timezone

from sqlalchemy import (JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, LargeBinary,
                        String, Text, create_engine, event, inspect, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, deferred, mapped_column, relationship, sessionmaker

from . import konfigurasi as k


def buat_mesin(url: str):
    sqlite = url.startswith("sqlite")
    # prepare_threshold=None: prepared statement tidak cocok dengan pooler Supabase mode transaksi.
    arg = {"check_same_thread": False, "timeout": 30} if sqlite else {"prepare_threshold": None, "connect_timeout": 15}
    mesin = create_engine(url, pool_pre_ping=True, connect_args=arg)
    if sqlite:
        @event.listens_for(mesin, "connect")
        def _pragma(kon, _):
            kon.execute("PRAGMA foreign_keys=ON")
            kon.execute("PRAGMA journal_mode=WAL")
    return mesin


mesin = buat_mesin(k.DATABASE_URL)
Sesi = sessionmaker(mesin, expire_on_commit=False)


def sekarang() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Dasar(DeclarativeBase):
    pass


class Pengguna(Dasar):
    __tablename__ = "pengguna"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(60), unique=True)
    nama: Mapped[str] = mapped_column(String(120))
    peran: Mapped[str] = mapped_column(String(20))  # pencatat | pengawas | admin
    sandi_hash: Mapped[str | None] = mapped_column(String(255))  # kosong = hanya masuk demo
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    wajib_ganti: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    versi_sesi: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))  # naik = semua sesi lama hangus


class UnitKerja(Dasar):
    __tablename__ = "unit_kerja"
    id: Mapped[int] = mapped_column(primary_key=True)
    nama: Mapped[str] = mapped_column(String(120), unique=True)


class Anggaran(Dasar):
    __tablename__ = "anggaran"
    id: Mapped[int] = mapped_column(primary_key=True)
    unit_id: Mapped[int] = mapped_column(ForeignKey("unit_kerja.id"), index=True)
    kategori: Mapped[str] = mapped_column(String(80))
    nominal: Mapped[float] = mapped_column(Float)


class HargaAcuan(Dasar):
    __tablename__ = "harga_acuan"
    id: Mapped[int] = mapped_column(primary_key=True)
    barang: Mapped[str] = mapped_column(String(160), index=True)
    satuan: Mapped[str] = mapped_column(String(40))
    harga: Mapped[float] = mapped_column(Float)
    kebutuhan_per_orang: Mapped[float | None] = mapped_column(Float)
    sumber: Mapped[str] = mapped_column(String(200), default="")


class Penerima(Dasar):
    __tablename__ = "penerima"
    id: Mapped[int] = mapped_column(primary_key=True)
    unit_id: Mapped[int] = mapped_column(ForeignKey("unit_kerja.id"), index=True)
    jumlah_terdaftar: Mapped[int] = mapped_column(Integer)
    keterangan: Mapped[str] = mapped_column(String(200), default="")


class Bukti(Dasar):
    __tablename__ = "bukti"
    id: Mapped[int] = mapped_column(primary_key=True)
    kode: Mapped[str] = mapped_column(String(60), unique=True)
    nomor_nota: Mapped[str] = mapped_column(String(80), default="", index=True)
    vendor: Mapped[str] = mapped_column(String(160), default="")
    tanggal: Mapped[date | None] = mapped_column(Date)
    total_nota: Mapped[float | None] = mapped_column(Float)
    nominal_transfer: Mapped[float | None] = mapped_column(Float)
    nominal_pengembalian: Mapped[float] = mapped_column(Float, default=0)
    # dikonfirmasi: boleh dipakai aturan. perlu_konfirmasi: hasil baca gambar belum dicek orang.
    status_baca: Mapped[str] = mapped_column(String(30), default="dikonfirmasi")
    hasil_baca: Mapped[dict | None] = mapped_column(JSON)
    nama_berkas: Mapped[str | None] = mapped_column(String(200))
    tipe_berkas: Mapped[str | None] = mapped_column(String(60))
    isi_berkas: Mapped[bytes | None] = deferred(mapped_column(LargeBinary))


class Transaksi(Dasar):
    __tablename__ = "transaksi"
    id: Mapped[int] = mapped_column(primary_key=True)
    kode: Mapped[str] = mapped_column(String(60), unique=True)
    tanggal: Mapped[date] = mapped_column(Date, index=True)
    unit_id: Mapped[int] = mapped_column(ForeignKey("unit_kerja.id"), index=True)
    kategori: Mapped[str] = mapped_column(String(80))
    barang: Mapped[str] = mapped_column(String(160))
    jumlah: Mapped[float] = mapped_column(Float)
    satuan: Mapped[str] = mapped_column(String(40))
    harga_satuan: Mapped[float] = mapped_column(Float)
    total: Mapped[float] = mapped_column(Float)
    vendor: Mapped[str] = mapped_column(String(160), index=True)
    jumlah_penerima: Mapped[int | None] = mapped_column(Integer)
    metode_bayar: Mapped[str] = mapped_column(String(40))
    kode_bukti: Mapped[str] = mapped_column(String(60), default="", index=True)
    keterangan: Mapped[str] = mapped_column(String(300), default="")
    unit: Mapped[UnitKerja] = relationship(lazy="joined")


class Unggahan(Dasar):
    __tablename__ = "unggahan"
    id: Mapped[int] = mapped_column(primary_key=True)
    jenis: Mapped[str] = mapped_column(String(30))
    sidik: Mapped[str] = mapped_column(String(64), index=True)
    nama_berkas: Mapped[str] = mapped_column(String(200))
    baris: Mapped[int] = mapped_column(Integer)
    waktu: Mapped[datetime] = mapped_column(DateTime, default=sekarang)


class Pemeriksaan(Dasar):
    __tablename__ = "pemeriksaan"
    id: Mapped[int] = mapped_column(primary_key=True)
    instruksi: Mapped[str] = mapped_column(String(500))
    mode: Mapped[str] = mapped_column(String(20))  # llm | aturan
    status: Mapped[str] = mapped_column(String(20), default="berjalan")  # berjalan | selesai | gagal
    rencana: Mapped[list] = mapped_column(JSON, default=list)
    ringkasan: Mapped[dict] = mapped_column(JSON, default=dict)
    galat: Mapped[str | None] = mapped_column(Text)
    mulai: Mapped[datetime] = mapped_column(DateTime, default=sekarang)
    selesai: Mapped[datetime | None] = mapped_column(DateTime)


class Temuan(Dasar):
    __tablename__ = "temuan"
    id: Mapped[int] = mapped_column(primary_key=True)
    pemeriksaan_id: Mapped[int] = mapped_column(ForeignKey("pemeriksaan.id"), index=True)
    transaksi_id: Mapped[int] = mapped_column(ForeignKey("transaksi.id"), index=True)
    terkait: Mapped[list] = mapped_column(JSON, default=list)  # kode transaksi lain
    sinyal: Mapped[list] = mapped_column(JSON, default=list)
    skor_model: Mapped[float | None] = mapped_column(Float)
    prioritas: Mapped[int] = mapped_column(Integer, default=1)
    # Penilaian agen: terjelaskan | butuh_bukti | perlu_ditinjau
    keluaran: Mapped[str | None] = mapped_column(String(20))
    ringkasan: Mapped[str] = mapped_column(Text, default="")
    pertanyaan: Mapped[str] = mapped_column(Text, default="")
    bukti_tes: Mapped[list] = mapped_column(JSON, default=list)
    # antre | menunggu_keputusan | menunggu_jawaban | diperiksa_ulang | gagal | diteruskan | ditutup
    status: Mapped[str] = mapped_column(String(30), default="antre", index=True)
    dana_ditahan: Mapped[bool] = mapped_column(Boolean, default=False)
    galat: Mapped[str | None] = mapped_column(Text)
    dibuat: Mapped[datetime] = mapped_column(DateTime, default=sekarang)
    transaksi: Mapped[Transaksi] = relationship(lazy="joined")


class Persetujuan(Dasar):
    """Setiap aksi berdampak harus punya baris berstatus 'disetujui' di sini."""
    __tablename__ = "persetujuan"
    id: Mapped[int] = mapped_column(primary_key=True)
    temuan_id: Mapped[int] = mapped_column(ForeignKey("temuan.id"), index=True)
    aksi: Mapped[str] = mapped_column(String(30))
    isi: Mapped[str] = mapped_column(Text, default="")
    isi_awal: Mapped[str] = mapped_column(Text, default="")
    alasan: Mapped[str] = mapped_column(Text, default="")
    diusulkan_oleh: Mapped[str] = mapped_column(String(60), default="agen")
    # menunggu | disetujui | ditolak | kedaluwarsa
    status: Mapped[str] = mapped_column(String(20), default="menunggu", index=True)
    diubah: Mapped[bool] = mapped_column(Boolean, default=False)
    diputuskan_oleh: Mapped[str | None] = mapped_column(String(60))
    catatan: Mapped[str] = mapped_column(Text, default="")
    dibuat: Mapped[datetime] = mapped_column(DateTime, default=sekarang)
    diputuskan: Mapped[datetime | None] = mapped_column(DateTime)
    dijalankan: Mapped[datetime | None] = mapped_column(DateTime)


class Klarifikasi(Dasar):
    __tablename__ = "klarifikasi"
    id: Mapped[int] = mapped_column(primary_key=True)
    temuan_id: Mapped[int] = mapped_column(ForeignKey("temuan.id"), index=True)
    persetujuan_id: Mapped[int] = mapped_column(ForeignKey("persetujuan.id"), index=True)
    pertanyaan: Mapped[str] = mapped_column(Text)
    jawaban: Mapped[str | None] = mapped_column(Text)
    data_jawaban: Mapped[dict] = mapped_column(JSON, default=dict)
    nama_berkas: Mapped[str | None] = mapped_column(String(200))
    tipe_berkas: Mapped[str | None] = mapped_column(String(60))
    isi_berkas: Mapped[bytes | None] = deferred(mapped_column(LargeBinary))
    dijawab_oleh: Mapped[str | None] = mapped_column(String(60))
    dikirim: Mapped[datetime] = mapped_column(DateTime, default=sekarang)
    dijawab: Mapped[datetime | None] = mapped_column(DateTime)


class LogAgen(Dasar):
    """Jejak audit yang hanya bertambah. Tiap baris mengunci baris sebelumnya lewat hash."""
    __tablename__ = "log_agen"
    id: Mapped[int] = mapped_column(primary_key=True)
    waktu: Mapped[str] = mapped_column(String(32))
    aktor: Mapped[str] = mapped_column(String(80))
    jenis: Mapped[str] = mapped_column(String(40), index=True)
    pesan: Mapped[str] = mapped_column(Text)
    pemeriksaan_id: Mapped[int | None] = mapped_column(Integer, index=True)
    temuan_id: Mapped[int | None] = mapped_column(Integer, index=True)
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    hash_sebelum: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


def siapkan_tabel(m=mesin) -> None:
    Dasar.metadata.create_all(m)
    # create_all tidak menambah kolom pada tabel lama, jadi basis data versi sebelumnya dilengkapi di sini.
    ada = {c["name"] for c in inspect(m).get_columns("pengguna")}
    with m.begin() as kon:
        for nama, jenis in (("aktif", "BOOLEAN DEFAULT true"), ("wajib_ganti", "BOOLEAN DEFAULT false"), ("versi_sesi", "INTEGER DEFAULT 0")):
            if nama not in ada:
                kon.execute(text(f"ALTER TABLE pengguna ADD COLUMN {nama} {jenis} NOT NULL"))
    if m.dialect.name == "postgresql":
        # Supabase membuka skema public lewat API-nya. RLS tanpa kebijakan dan pencabutan hak menutup
        # akses itu; aplikasi tetap bisa membaca karena masuk sebagai pemilik tabel.
        with m.begin() as kon:
            peran = kon.scalars(text("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')")).all()
            for t in Dasar.metadata.sorted_tables:
                kon.execute(text(f'ALTER TABLE "{t.name}" ENABLE ROW LEVEL SECURITY'))
                for r in peran:
                    kon.execute(text(f'REVOKE ALL ON "{t.name}" FROM {r}'))
