import { useEffect, useState } from 'react'
import { api, token } from './api.js'
import { Galat, Toast, tampilkanToast, useKirim } from './umum.jsx'
import Pemeriksaan from './Pemeriksaan.jsx'
import Temuan from './Temuan.jsx'
import Banding from './Banding.jsx'
import Data from './Data.jsx'
import Klarifikasi from './Klarifikasi.jsx'
import { Audit, Evaluasi } from './Audit.jsx'

const HALAMAN = {
  pengawas: [['pemeriksaan', 'Pemeriksaan', Pemeriksaan], ['temuan', 'Temuan', Temuan], ['data', 'Data', Data], ['audit', 'Jejak audit', Audit], ['evaluasi', 'Evaluasi', Evaluasi]],
  pencatat: [['klarifikasi', 'Klarifikasi', Klarifikasi], ['data', 'Data', Data], ['evaluasi', 'Evaluasi', Evaluasi]],
}
const rute = () => window.location.hash.replace(/^#\/?/, '').split('/')

export default function App() {
  const [info, setInfo] = useState()
  const [saya, setSaya] = useState()
  const [galat, setGalat] = useState('')
  const [r, setR] = useState(rute)
  const gantiPeran = useKirim()
  const beralihDemo = (peran) => gantiPeran.kirim(async () => {
    const d = await api('/masuk-demo', { badan: { peran } })
    token.simpan(d.token)
    window.location.hash = ''
    setR([''])
    setSaya(d.pengguna)
    tampilkanToast(`Beralih ke ${d.pengguna.nama}.`)
  })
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

  const daftar = HALAMAN[saya.peran]
  const [kunci, , Isi] = daftar.find(([k]) => k === r[0]) || daftar[0]
  return (
    <>
      <header className="kepala">
        <a className="merek" href="#/">antiMBD</a>
        <nav aria-label="Halaman">
          {daftar.map(([k, n]) => <a key={k} href={`#/${k}`} aria-current={k === kunci ? 'page' : undefined}>{n}</a>)}
        </nav>
        <div className="saya">
          {info.mode_demo && (
            <button
              className="ganti-peran"
              disabled={gantiPeran.sibuk}
              onClick={() => beralihDemo(saya.peran === 'pengawas' ? 'pencatat' : 'pengawas')}
              title="Ganti peran demo secara instan tanpa keluar"
            >
              {saya.peran === 'pengawas' ? 'Ganti ke Pencatat ⇄' : 'Ganti ke Pengawas ⇄'}
            </button>
          )}
          <span>{saya.nama}</span>
          <button className="tautan" onClick={() => { token.simpan(null); setSaya(null) }}>Keluar</button>
        </div>
      </header>
      <main className="isi"><Isi info={info} saya={saya} param={r[1]} /></main>
      <Toast />
    </>
  )
}

function Masuk({ info, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [f, setF] = useState({ username: '', sandi: '' })
  return (
    <main className="masuk">
      <section>
        <p className="nama"><b>antiMBD</b> Makan Budget Diam-diam</p>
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
