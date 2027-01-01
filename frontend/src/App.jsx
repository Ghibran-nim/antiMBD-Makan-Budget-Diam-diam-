import { useEffect, useState } from 'react'
import { api, token } from './api.js'
import { Galat, useKirim, useMuat } from './umum.jsx'
import { CONTOH } from './contoh.js'
import Bentang, { Keterangan } from './Bentang.jsx'
import Pemeriksaan from './Pemeriksaan.jsx'
import Temuan, { perluKeputusan } from './Temuan.jsx'
import Data from './Data.jsx'
import Klarifikasi from './Klarifikasi.jsx'
import { Audit, Evaluasi } from './Audit.jsx'
import { Akun, GantiSandi, Pengguna } from './Akun.jsx'

const HALAMAN = {
  pengawas: [['pemeriksaan', 'Pemeriksaan', Pemeriksaan], ['temuan', 'Temuan', Temuan], ['data', 'Data', Data], ['audit', 'Jejak audit', Audit], ['evaluasi', 'Evaluasi', Evaluasi]],
  pencatat: [['klarifikasi', 'Klarifikasi', Klarifikasi], ['data', 'Data', Data], ['evaluasi', 'Evaluasi', Evaluasi]],
  admin: [['pengguna', 'Pengguna', Pengguna], ['audit', 'Jejak audit', Audit]],
}
// Jumlah pekerjaan yang menunggu pengguna, ditampilkan di samping nama halaman.
const TUGAS = {
  pengawas: ['temuan', '/temuan', perluKeputusan],
  pencatat: ['klarifikasi', '/klarifikasi', (k) => !k.dijawab && !k.ditutup],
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
    <div className="rangka">
      <Samping daftar={daftar} kunci={kunci} saya={saya} keluar={keluar} />
      <main className={`isi hal-${kunci}`}><Isi info={info} saya={saya} param={r[1]} gantiSesi={gantiSesi} keluar={keluar} /></main>
    </div>
  )
}

const Merek = () => (
  <span className="merek">
    <img src="/logo.svg" alt="" width="26" height="26" />
    antinyawit
  </span>
)

function Samping({ daftar, kunci, saya, keluar }) {
  const [halaman, jalur, saring] = TUGAS[saya.peran] || []
  const { data, muat } = useMuat(jalur, 15000)
  useEffect(() => {
    window.addEventListener('tugas-berubah', muat)
    return () => window.removeEventListener('tugas-berubah', muat)
  }, [muat])
  const n = data?.filter(saring).length
  return (
    <header className="samping">
      <a href="#/" aria-label="antinyawit, halaman utama"><Merek /></a>
      <nav aria-label="Halaman">
        {daftar.map(([k, nama]) => (
          <a key={k} href={`#/${k}`} aria-current={k === kunci ? 'page' : undefined}>{nama}{k === halaman && n > 0 && <span aria-label={`${n} menunggu Anda`}>{n}</span>}</a>
        ))}
      </nav>
      <div className="saya"><a href="#/akun" aria-current={kunci === 'akun' ? 'page' : undefined}>{saya.nama}</a><button className="tautan" onClick={keluar}>Keluar</button></div>
    </header>
  )
}

const PERAN = [['pengawas', 'Masuk sebagai pengawas', 'Memeriksa temuan dan mengambil keputusan'], ['pencatat', 'Masuk sebagai pencatat', 'Mengunggah data dan menjawab klarifikasi']]

function Masuk({ info, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [f, setF] = useState({ username: '', sandi: '' })
  return (
    <main className="masuk">
      <Merek />
      <div className="pembuka">
        <div>
          <h1>Lihat pengeluaran mana yang perlu dijelaskan</h1>
          <p>Agen membandingkan setiap transaksi dengan harga acuan, jumlah penerima, nota, dan anggaran. Keputusan tetap di tangan Anda.</p>
        </div>
        <div className="pintu">
          {info.mode_demo && PERAN.map(([peran, nama, guna]) => (
            <button key={peran} className={peran === 'pengawas' ? 'utama' : ''} disabled={sibuk} onClick={() => kirim(async () => selesai(await api('/masuk-demo', { badan: { peran } })))}><b>{nama}</b><span>{guna}</span></button>
          ))}
          <details open={!info.mode_demo}>
            <summary>Masuk dengan akun</summary>
            <form onSubmit={(e) => { e.preventDefault(); kirim(async () => selesai(await api('/masuk', { badan: f }))) }}>
              <label>Nama pengguna<input required autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
              <label>Kata sandi<input required type="password" autoComplete="current-password" value={f.sandi} onChange={(e) => setF({ ...f, sandi: e.target.value })} /></label>
              <button disabled={sibuk}>Masuk</button>
            </form>
          </details>
          <Galat e={galat} />
        </div>
      </div>
      <section className="contoh" aria-label="Contoh hasil pemeriksaan">
        <div className="contoh-atas"><p>62 transaksi kegiatan, September sampai Desember. Data contoh, seluruhnya fiktif.</p><Keterangan isi={CONTOH} /></div>
        <Bentang isi={CONTOH} sorot="TRX-050" />
      </section>
    </main>
  )
}
