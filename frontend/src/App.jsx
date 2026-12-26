import { useEffect, useState } from 'react'
import { api, token } from './api.js'
import { Galat, useKirim } from './umum.jsx'
import Pemeriksaan from './Pemeriksaan.jsx'
import Temuan from './Temuan.jsx'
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
          <span>{saya.nama}</span>
          <button className="tautan" onClick={() => { token.simpan(null); setSaya(null) }}>Keluar</button>
        </div>
      </header>
      <main className="isi"><Isi info={info} saya={saya} param={r[1]} /></main>
    </>
  )
}

function Masuk({ info, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [f, setF] = useState({ username: '', sandi: '' })
  return (
    <main className="masuk">
      <section>
        <h1>antiMBD</h1>
        <p className="kepanjangan">Makan Budget Diam-diam</p>
        <p className="pengantar">Menemukan pengeluaran yang perlu dijelaskan, mengumpulkan buktinya, lalu menyerahkan keputusan kepada Anda.</p>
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
      <div className="rangkap" aria-hidden="true">
        <div className="lembar perlu_ditinjau" /><div className="lembar butuh_bukti" />
        <div className="lembar depan">
          <b>NOTA</b>
          <dl><dt>Nasi kotak</dt><dd>120</dd><dt>Harga satuan</dt><dd>Rp41.000</dd><dt>Harga acuan</dt><dd>Rp25.000</dd><dt>Selisih</dt><dd>Rp1.920.000</dd></dl>
          <span className="cap butuh_bukti">Butuh bukti</span>
        </div>
      </div>
    </main>
  )
}
