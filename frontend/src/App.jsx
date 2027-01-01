import { useEffect, useState } from 'react'
import { api, token } from './api.js'
import { Galat, useKirim } from './umum.jsx'
import Pemeriksaan from './Pemeriksaan.jsx'
import Temuan from './Temuan.jsx'
import Banding from './Banding.jsx'
import Data from './Data.jsx'
import Klarifikasi from './Klarifikasi.jsx'
import { Audit, Evaluasi } from './Audit.jsx'
import { Akun, GantiSandi, Pengguna } from './Akun.jsx'

const HALAMAN = {
  pengawas: [['pemeriksaan', 'Pemeriksaan', Pemeriksaan], ['temuan', 'Temuan', Temuan], ['data', 'Data', Data], ['audit', 'Jejak audit', Audit], ['evaluasi', 'Evaluasi', Evaluasi]],
  pencatat: [['klarifikasi', 'Klarifikasi', Klarifikasi], ['data', 'Data', Data], ['evaluasi', 'Evaluasi', Evaluasi]],
  admin: [['pengguna', 'Pengguna', Pengguna], ['audit', 'Jejak audit', Audit]],
}
const rute = () => window.location.hash.replace(/^#\/?/, '').split('/')

export default function App() {
  const [info, setInfo] = useState()
  const [saya, setSaya] = useState()
  const [galat, setGalat] = useState('')
  const [r, setR] = useState(rute)
  const mulai = async () => {
    setGalat('')
    try {
      setInfo(await api('/info'))
      setSaya(token.ambil() ? await api('/saya').catch(() => null) : null)
    } catch (e) {
      setGalat(e.message)
    }
  }
  useEffect(() => {
    mulai()
    const ganti = () => setR(rute())
    const habis = () => setSaya(null)
    window.addEventListener('hashchange', ganti)
    window.addEventListener('sesi-habis', habis)
    return () => {
      window.removeEventListener('hashchange', ganti)
      window.removeEventListener('sesi-habis', habis)
    }
  }, [])

  if (galat) return <main className="isi"><Galat e={galat} ulang={mulai} /></main>
  if (!info || saya === undefined) return <main className="isi"><p>Memuat…</p></main>
  if (!saya) return <Masuk info={info} selesai={(d) => { token.simpan(d.token); window.location.hash = ''; setR(['']); setSaya(d.pengguna) }} />

  const keluar = () => { token.simpan(null); setSaya(null) }
  const gantiSesi = (d) => { token.simpan(d.token); setSaya(d.pengguna) }
  if (saya.wajib_ganti) return (
    <main className="isi wajib"><Merek /><h1>Buat kata sandi Anda sendiri</h1><p>Kata sandi awal hanya untuk masuk pertama kali.</p><GantiSandi selesai={gantiSesi} /><button className="tautan" onClick={keluar}>Keluar</button></main>
  )

  const daftar = HALAMAN[saya.peran]
  const [kunci, , Isi] = [...daftar, ['akun', 'Akun', Akun]].find(([k]) => k === r[0]) || daftar[0]
  return (
    <>
      <header className="kepala">
        <a href="#/"><Merek /></a>
        <nav aria-label="Halaman">
          {daftar.map(([k, n]) => <a key={k} href={`#/${k}`} aria-current={k === kunci ? 'page' : undefined}>{n}</a>)}
        </nav>
        <div className="saya">
          <a href="#/akun" aria-current={kunci === 'akun' ? 'page' : undefined}>{saya.nama}</a>
          <button className="tautan" onClick={keluar}>Keluar</button>
        </div>
      </header>
      <main className="isi"><Isi info={info} saya={saya} param={r[1]} gantiSesi={gantiSesi} keluar={keluar} /></main>
    </>
  )
}

const Merek = () => <span className="merek"><img src="/logo.svg" alt="" width="30" height="30" />antinyawit</span>

function Masuk({ info, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [f, setF] = useState({ username: '', sandi: '' })
  return (
    <main className="masuk">
      <section>
        <Merek />
        <h1>Temukan pengeluaran yang perlu dijelaskan</h1>
        <p className="pengantar">Agen membandingkan setiap transaksi dengan acuan dan mengumpulkan buktinya. Anda yang memutuskan.</p>
        {info.mode_demo && (
          <div className="demo">
            <button className="utama" disabled={sibuk} onClick={() => kirim(async () => selesai(await api('/masuk-demo', { badan: { peran: 'pengawas' } })))}>Masuk sebagai pengawas demo</button>
            <button disabled={sibuk} onClick={() => kirim(async () => selesai(await api('/masuk-demo', { badan: { peran: 'pencatat' } })))}>Masuk sebagai pencatat demo</button>
            <p className="kecil">Pengawas memeriksa dan memutuskan. Pencatat mengunggah data dan menjawab klarifikasi. Semua data demo fiktif.</p>
          </div>
        )}
        <details open={!info.mode_demo}>
          <summary>Masuk dengan akun</summary>
          <form onSubmit={(e) => { e.preventDefault(); kirim(async () => selesai(await api('/masuk', { badan: f }))) }}>
            <label>Nama pengguna<input required autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
            <label>Kata sandi<input required type="password" autoComplete="current-password" value={f.sandi} onChange={(e) => setF({ ...f, sandi: e.target.value })} /></label>
            <button disabled={sibuk}>Masuk</button>
          </form>
        </details>
        <Galat e={galat} />
      </section>
      <div className="meja">
        <figure className="rangkap">
          <div className="lembar perlu_ditinjau" aria-hidden="true" /><div className="lembar butuh_bukti" aria-hidden="true" />
          <div className="lembar depan">
            <p className="atas"><b>Nasi kotak</b><b>Rp4.920.000</b></p>
            <p>120 kotak, Divisi Konsumsi</p>
            <Banding alat="kueri_harga_acuan" hasil={{ nilai: 'janggal', data: { harga: 41000, acuan: 25000 } }} />
          </div>
          <figcaption>Contoh dari data demo fiktif</figcaption>
        </figure>
      </div>
    </main>
  )
}
