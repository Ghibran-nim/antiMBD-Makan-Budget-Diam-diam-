import { useState } from 'react'
import { api } from './api.js'
import { Dialog, Galat, useKirim, useMuat } from './umum.jsx'

const PERAN = {
  pencatat: ['Pencatat', 'mengunggah data dan menjawab klarifikasi'],
  pengawas: ['Pengawas', 'memeriksa dan mengambil keputusan'],
  admin: ['Admin', 'mengelola akun, tanpa akses ke kasus'],
}

export function GantiSandi({ selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [beda, setBeda] = useState(false)
  const simpan = (e) => {
    e.preventDefault()
    const el = e.currentTarget
    const f = Object.fromEntries(new FormData(el))
    setBeda(f.baru !== f.ulang)
    if (f.baru === f.ulang) kirim(async () => { const d = await api('/saya/sandi', { badan: { lama: f.lama, baru: f.baru } }); el.reset(); selesai(d) })
  }
  return (
    <form onSubmit={simpan}>
      <label>Kata sandi sekarang<input name="lama" type="password" required autoComplete="current-password" /></label>
      <label>Kata sandi baru, minimal 10 karakter<input name="baru" type="password" required minLength={10} maxLength={200} autoComplete="new-password" /></label>
      <label>Ulangi kata sandi baru<input name="ulang" type="password" required autoComplete="new-password" /></label>
      <button className="utama" disabled={sibuk}>Simpan kata sandi</button>
      <Galat e={beda ? 'Kedua kata sandi baru tidak sama.' : galat} />
    </form>
  )
}

export function Akun({ saya, gantiSesi, keluar }) {
  const [pesan, setPesan] = useState('')
  const { sibuk, galat, kirim } = useKirim()
  return (
    <>
      <div className="judul"><div><h1>{saya.nama}</h1><p>{saya.username}, {PERAN[saya.peran][0].toLowerCase()}. Peran ini {PERAN[saya.peran][1]}.</p></div></div>
      {saya.demo ? <p>Akun demo tidak memakai kata sandi dan dipakai bersama.</p> : (
        <>
          <section className="sandi"><h2>Ganti kata sandi</h2><p>Perangkat lain yang memakai akun ini akan keluar.</p>
            <GantiSandi selesai={(d) => { gantiSesi(d); setPesan('Kata sandi tersimpan.') }} />{pesan && <p className="berhasil" role="status">{pesan}</p>}</section>
          <section><h2>Sesi</h2><p>Akhiri semua sesi bila Anda pernah masuk di perangkat bersama.</p>
            <div className="baris"><button disabled={sibuk} onClick={() => kirim(async () => { await api('/saya/keluar-semua', { metode: 'POST' }); keluar() })}>Keluar dari semua perangkat</button></div><Galat e={galat} /></section>
        </>
      )}
    </>
  )
}

export function Pengguna({ saya }) {
  const { data, galat, muat } = useMuat('/pengguna')
  const [dialog, setDialog] = useState(null)
  const aksi = useKirim()
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const ubah = (p, badan) => aksi.kirim(async () => { await api(`/pengguna/${p.id}`, { metode: 'PATCH', badan }); await muat() })
  const ulang = (p) => aksi.kirim(async () => { setDialog(await api(`/pengguna/${p.id}/atur-ulang-sandi`, { metode: 'POST' })); await muat() })
  const kosong = ['pengawas', 'pencatat'].filter((x) => !data.some((p) => p.peran === x && p.aktif))
  return (
    <>
      <div className="judul"><div><h1>Pengguna</h1><p>Pencatat dan pengawas sebaiknya dua orang yang berbeda.</p></div><button className="utama" onClick={() => setDialog('tambah')}>Tambah pengguna</button></div>
      {kosong.length > 0 && <p>Tambahkan {kosong.join(' dan ')} agar pemeriksaan bisa dimulai.</p>}
      <Galat e={aksi.galat} />
      <div className="gulir" tabIndex={0} role="region" aria-label="Tabel pengguna"><table>
        <thead><tr><th>Nama</th><th>Nama pengguna</th><th>Peran</th><th>Status</th><th><span className="sembunyi">Tindakan</span></th></tr></thead>
        <tbody>{data.map((p) => {
          const tetap = p.demo || p.id === saya.id
          return (
            <tr key={p.id} className={p.aktif ? '' : 'mati'}><td><b>{p.nama}</b></td><td>{p.username}</td>
              <td>{tetap ? PERAN[p.peran][0] : <select aria-label={`Peran ${p.nama}`} value={p.peran} disabled={aksi.sibuk} onChange={(e) => ubah(p, { peran: e.target.value })}>{Object.entries(PERAN).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>}</td>
              <td>{!p.aktif ? 'Nonaktif' : p.demo ? 'Akun demo' : p.wajib_ganti ? 'Belum ganti kata sandi' : 'Aktif'}</td>
              <td>{p.id === saya.id ? <span className="redup">Anda</span> : !tetap && <span className="baris"><button className="tautan" disabled={aksi.sibuk} onClick={() => ulang(p)}>Atur ulang kata sandi</button><button className="tautan" disabled={aksi.sibuk} onClick={() => ubah(p, { aktif: !p.aktif })}>{p.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button></span>}</td></tr>
          )
        })}</tbody>
      </table></div>
      {dialog && <Dialog key={dialog.sandi_awal || 'tambah'} judul={dialog === 'tambah' ? 'Tambah pengguna' : `Kata sandi awal ${dialog.nama}`} tutup={() => setDialog(null)}>
        {dialog === 'tambah' ? <Tambah selesai={async (p) => { setDialog(p); await muat() }} /> : (
          <div className="sandi-awal"><output>{dialog.sandi_awal}</output><p>Berikan kepada {dialog.nama} bersama nama pengguna <b>{dialog.username}</b>. Kata sandi ini hanya tampil sekali dan harus diganti saat masuk.</p></div>
        )}
      </Dialog>}
    </>
  )
}

function Tambah({ selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const simpan = (e) => {
    e.preventDefault()
    const badan = Object.fromEntries(new FormData(e.currentTarget))
    kirim(async () => selesai(await api('/pengguna', { badan })))
  }
  return (
    <form onSubmit={simpan}>
      <label>Nama lengkap<input name="nama" required minLength={2} maxLength={120} autoComplete="off" /></label>
      <label>Nama pengguna<input name="username" required minLength={3} maxLength={60} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,59}" title="Huruf, angka, titik, garis bawah, atau tanda hubung" autoComplete="off" /></label>
      <label>Peran<select name="peran">{Object.entries(PERAN).map(([k, [n, guna]]) => <option key={k} value={k}>{n}: {guna}</option>)}</select></label>
      <button className="utama" disabled={sibuk}>Tambah pengguna</button>
      <Galat e={galat} />
    </form>
  )
}
