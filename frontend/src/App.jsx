import { useEffect, useState } from 'react'
import { api, token } from './api.js'
import { Galat, Toast, useKirim } from './umum.jsx'
import Pemeriksaan from './Pemeriksaan.jsx'
import Temuan from './Temuan.jsx'
import Data from './Data.jsx'
import Klarifikasi from './Klarifikasi.jsx'
import { Audit, Evaluasi } from './Audit.jsx'
import fotoPembukuan from './assets/pembukuan.jpg'

const HALAMAN = {
  pengawas: [['pemeriksaan', 'Pemeriksaan', Pemeriksaan], ['temuan', 'Temuan', Temuan], ['data', 'Data', Data], ['audit', 'Audit', Audit]],
  pencatat: [['klarifikasi', 'Klarifikasi', Klarifikasi], ['data', 'Data', Data], ['evaluasi', 'Evaluasi', Evaluasi]],
}
const rute = () => window.location.hash.replace(/^#\/?/, '').split('/')

const namaPeran = (p) => (p?.username === 'demo-pengawas' ? 'Pengawas' : p?.username === 'demo-pencatat' ? 'Pencatat' : p?.nama || '')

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
  if (!saya) return <Masuk selesai={(d) => { token.simpan(d.token); window.location.hash = ''; setR(['']); setSaya(d.pengguna) }} />

  const daftar = HALAMAN[saya.peran]
  const [kunci, , Isi] = daftar.find(([k]) => k === r[0]) || daftar[0]
  return (
    <>
      <header className="kepala">
        <span className="merek">antiMBD <span>Audit Pengeluaran</span></span>
        <nav aria-label="Halaman">
          {daftar.map(([k, n]) => <a key={k} href={`#/${k}`} aria-current={k === kunci ? 'page' : undefined}>{n}</a>)}
        </nav>
        <div className="saya">
          <span className="peran-aktif">{namaPeran(saya)}</span>
          <button className="keluar" onClick={() => { token.simpan(null); setSaya(null) }}>Keluar</button>
        </div>
      </header>
      <main className="isi"><Isi info={info} saya={saya} param={r[1]} /></main>
      {info.mode_demo && (
        <footer className="kaki">
          <span>antiMBD · Lingkungan pengujian memakai data sintetis; tidak ada data organisasi nyata yang diproses.</span>
        </footer>
      )}
      <Toast />
    </>
  )
}

function Masuk({ selesai }) {
  const { sibuk, kirim } = useKirim()
  const [f, setF] = useState({ username: '', sandi: '' })
  const [lihatSandi, setLihatSandi] = useState(false)
  const [pesanGalat, setPesanGalat] = useState('')

  const ubah = (kunci) => (e) => {
    setF({ ...f, [kunci]: e.target.value })
    if (pesanGalat) setPesanGalat('')
  }

  const kirimMasuk = (e) => {
    e.preventDefault()
    if (!f.username.trim() || !f.sandi) {
      setPesanGalat('Nama pengguna dan kata sandi wajib diisi.')
      return
    }
    setPesanGalat('')
    kirim(async () => {
      try {
        selesai(await api('/masuk', { badan: { username: f.username.trim(), sandi: f.sandi } }))
      } catch (err) {
        setPesanGalat(err.message?.includes('Server tidak terjangkau') ? err.message : 'Salah password/username')
      }
    })
  }

  return (
    <main className="masuk">
      <section>
        <p className="nama"><b>antiMBD</b> Makan Budget Diam-diam</p>
        <h1>Temukan pengeluaran yang perlu dijelaskan</h1>
        <p className="pengantar">Agen membandingkan setiap transaksi dengan acuan dan mengumpulkan buktinya. Anda yang memutuskan.</p>
        <form className="form-masuk" noValidate onSubmit={kirimMasuk}>
          <label>
            Nama pengguna
            <input autoComplete="username" value={f.username} onChange={ubah('username')} />
          </label>
          <label>
            Kata sandi
            <div className="sandi-bungkus">
              <input
                type={lihatSandi ? 'text' : 'password'}
                autoComplete="current-password"
                value={f.sandi}
                onChange={ubah('sandi')}
              />
              <button
                type="button"
                className="sandi-mata"
                aria-label={lihatSandi ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                aria-pressed={lihatSandi}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setLihatSandi((v) => !v)}
              >
                {lihatSandi ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C7 20 2.73 16.11 1 12c.74-1.76 1.87-3.36 3.31-4.66" />
                    <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c5 0 9.27 3.89 11 8a11.05 11.05 0 0 1-2.16 3.19" />
                    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </label>
          <button className="utama" disabled={sibuk}>{sibuk ? 'Memeriksa akun…' : 'Masuk'}</button>
          {pesanGalat && <div className="galat masuk-galat" role="alert"><p>{pesanGalat}</p></div>}
        </form>
      </section>
      <div className="meja">
        <img className="foto-masuk" src={fotoPembukuan} alt="Petugas melakukan pembukuan pengeluaran dengan buku kas, nota, dan kalkulator" />
      </div>
    </main>
  )
}
