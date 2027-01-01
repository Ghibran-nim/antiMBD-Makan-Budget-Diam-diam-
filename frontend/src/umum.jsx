import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

const angkaId = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
export const bil = (n) => (n == null ? '–' : angkaId.format(n))
export const rp = (n) => (n == null ? '–' : `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n)}`)
export const tgl = (s) => (s ? new Date(`${s}T00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '–')
export const jam = (s) => (s ? new Date(`${s}Z`).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–')

export const KELUARAN = { perlu_ditinjau: 'Perlu ditinjau', butuh_bukti: 'Butuh bukti', terjelaskan: 'Terjelaskan' }
/** Bentuk dan warna sama-sama membedakan hasil, jadi tidak bergantung pada warna saja. */
export function Tanda({ k }) {
  return (
    <svg className={`tanda ${k || 'belum'}`} viewBox="0 0 12 12" aria-hidden="true">
      {k === 'perlu_ditinjau' && <path d="M6 .4 11.6 6 6 11.6.4 6z" />}
      {k === 'butuh_bukti' && <><circle cx="6" cy="6" r="4.6" fill="none" strokeWidth="1.8" /><path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" /></>}
      {k === 'terjelaskan' && <path d="M1.6 6.4 4.7 9.4 10.4 2.9" fill="none" strokeWidth="1.9" />}
      {!k && <circle cx="6" cy="6" r="4.6" fill="none" strokeWidth="1.6" strokeDasharray="2.4 2.4" />}
    </svg>
  )
}

export const NAMA_ALAT = {
  kueri_harga_acuan: 'Harga acuan', kueri_kebutuhan_penerima: 'Kebutuhan penerima', hitung_biaya_per_penerima: 'Biaya per penerima',
  cari_nota_serupa: 'Nota serupa', cocokkan_transfer: 'Kecocokan transfer', kueri_transaksi_vendor: 'Transaksi vendor',
  cek_anggaran: 'Pagu anggaran', cek_kelengkapan_bukti: 'Kelengkapan bukti',
}
export const NILAI = { wajar: 'wajar', janggal: 'belum sesuai', data_kurang: 'data kurang', dijawab: 'perlu dibaca' }
export const STATUS = {
  antre: 'Antre', menunggu_keputusan: 'Menunggu keputusan', menunggu_jawaban: 'Menunggu jawaban', diperiksa_ulang: 'Diperiksa ulang',
  gagal: 'Terhenti', diteruskan: 'Diteruskan', ditutup: 'Ditutup',
}
export const AKSI = { kirim_klarifikasi: 'Kirim klarifikasi', tahan_dana: 'Tandai dana ditahan', teruskan: 'Teruskan kasus', tutup_kasus: 'Tutup kasus' }

/** Memuat data, dengan pembaruan berkala selama `jeda` diisi. `tahan` membiarkan isi lama tampil saat jalur berganti. */
export function useMuat(jalur, jeda, tahan) {
  const kini = useRef(jalur)
  kini.current = jalur
  const [data, setData] = useState()
  const [galat, setGalat] = useState('')
  const muat = useCallback(async () => {
    if (!jalur) return
    try {
      const d = await api(jalur)
      if (kini.current !== jalur) return
      setData(d)
      setGalat('')
    } catch (e) {
      if (kini.current === jalur) setGalat(e.message)
    }
  }, [jalur])
  useEffect(() => {
    if (!tahan) setData(undefined)
    muat()
  }, [muat])
  useEffect(() => {
    if (!jeda) return
    const i = setInterval(muat, jeda)
    return () => clearInterval(i)
  }, [muat, jeda])
  return { data, galat, muat }
}

export function useKirim() {
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState(null)
  const kirim = async (fn) => {
    setSibuk(true)
    setGalat(null)
    try {
      await fn()
      return true
    } catch (e) {
      setGalat(e)
      return false
    } finally {
      setSibuk(false)
    }
  }
  return { sibuk, galat, kirim }
}

export function Galat({ e, ulang }) {
  if (!e) return null
  return (
    <div className="galat" role="alert">
      <p>{e.message || e}</p>
      {e.daftar?.length > 0 && <ul>{e.daftar.map((d) => <li key={d}>{d}</li>)}</ul>}
      {e.jumlah > (e.daftar?.length || 0) && <p>Dan {e.jumlah - e.daftar.length} galat lain.</p>}
      {ulang && <button onClick={ulang}>Coba lagi</button>}
    </div>
  )
}

export function LihatBerkas({ jalur, nama }) {
  const { sibuk, galat, kirim } = useKirim()
  const [url, setUrl] = useState()
  const buka = () => kirim(async () => {
    const b = await api(jalur, { mentah: true })
    const u = URL.createObjectURL(b)
    if (b.type.startsWith('image/')) return setUrl(u)
    Object.assign(document.createElement('a'), { href: u, download: nama || 'lampiran.pdf' }).click()
    setTimeout(() => URL.revokeObjectURL(u), 1000)
  })
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])
  return (
    <>
      <button className="tautan" onClick={buka} disabled={sibuk}>Lihat {nama || 'lampiran'}</button>
      <Galat e={galat} />
      {url && <img className="lampiran" src={url} alt={`Lampiran ${nama || ''}`} />}
    </>
  )
}

export const NAMA_LOG = { rencana: 'Rencana', alat: 'Alat', usulan: 'Usulan', pagar: 'Pagar', galat: 'Galat', aksi: 'Aksi', keputusan: 'Keputusan', jawaban: 'Jawaban', instruksi: 'Instruksi', data: 'Data', akun: 'Akun' }

/** Mengunduh CSV dari server; tautan biasa tidak membawa token masuk. */
export function Ekspor({ jalur, nama, children, className }) {
  const { sibuk, galat, kirim } = useKirim()
  const unduh = () => kirim(async () => simpanBerkas(await api(jalur, { mentah: true }), `${nama}-${new Date().toLocaleDateString('sv')}.csv`))
  return <><button className={className} disabled={sibuk} onClick={unduh}>{sibuk ? 'Menyiapkan…' : children}</button><Galat e={galat} /></>
}

export function simpanBerkas(blob, nama) {
  const u = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: u, download: nama }).click()
  setTimeout(() => URL.revokeObjectURL(u), 1000)
}

export function Dialog({ judul, tutup, children }) {
  const el = useRef()
  useEffect(() => { el.current.showModal() }, [])
  return (
    <dialog ref={el} onClose={tutup} aria-label={judul}>
      <div className="judul"><h2>{judul}</h2><button className="tautan" onClick={() => el.current.close()}>Tutup</button></div>
      {children}
    </dialog>
  )
}
