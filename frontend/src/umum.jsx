import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

const angkaId = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
export const bil = (n) => (n == null ? '–' : angkaId.format(n))
export const rp = (n) => (n == null ? '–' : `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n)}`)
export const tgl = (s) => (s ? new Date(`${s}T00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '–')
export const jam = (s) => (s ? new Date(`${s}Z`).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–')

export const KELUARAN = { terjelaskan: 'Terjelaskan', butuh_bukti: 'Butuh bukti', perlu_ditinjau: 'Perlu ditinjau' }
export const STATUS = {
  antre: 'Antre', menunggu_keputusan: 'Menunggu keputusan', menunggu_jawaban: 'Menunggu jawaban', diperiksa_ulang: 'Diperiksa ulang',
  gagal: 'Terhenti', diteruskan: 'Diteruskan', ditutup: 'Ditutup',
}
export const AKSI = { kirim_klarifikasi: 'Kirim klarifikasi', tahan_dana: 'Tandai dana ditahan', teruskan: 'Teruskan kasus', tutup_kasus: 'Tutup kasus' }

export function tampilkanToast(pesan, jenis = 'sukses') {
  window.dispatchEvent(new CustomEvent('antimbd-toast', { detail: { id: Date.now() + Math.random(), pesan, jenis } }))
}

export function Toast() {
  const [daftar, setDaftar] = useState([])
  useEffect(() => {
    const terima = (e) => {
      const item = e.detail
      setDaftar((l) => [...l.slice(-2), item])
      setTimeout(() => setDaftar((l) => l.filter((x) => x.id !== item.id)), 3000)
    }
    window.addEventListener('antimbd-toast', terima)
    return () => window.removeEventListener('antimbd-toast', terima)
  }, [])
  if (!daftar.length) return null
  return (
    <div className="toast-wadah" role="status" aria-live="polite">
      {daftar.map((t) => <div key={t.id} className={`toast ${t.jenis}`}>{t.pesan}</div>)}
    </div>
  )
}

/** Memuat data, dengan pembaruan berkala selama `jeda` diisi. Data lama dipertahankan saat memuat ulang agar posisi scroll tidak melompat. */
export function useMuat(jalur, jeda) {
  const [data, setData] = useState()
  const [galat, setGalat] = useState('')
  const urutan = useRef(0)
  const muat = useCallback(async () => {
    if (!jalur) return
    const id = ++urutan.current
    try {
      const hasil = await api(jalur)
      if (id === urutan.current) {
        setData(hasil)
        setGalat('')
      }
    } catch (e) {
      if (id === urutan.current) setGalat(e.message)
    }
  }, [jalur])
  useEffect(() => {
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
