import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Galat, KELUARAN, bil, jam, rp, useKirim, useMuat } from './umum.jsx'

const labelMode = (m) => (m === 'llm' ? 'Agen AI + Aturan' : 'Aturan saja')

function hitungSelisih(t) {
  let maks = 0
  for (const s of t.bukti_tes || []) {
    const d = s.hasil?.data || {}
    if (s.alat === 'kueri_harga_acuan' && d.harga != null && d.acuan != null && d.harga > d.acuan) {
      maks = Math.max(maks, (d.harga - d.acuan) * (t.transaksi?.jumlah || 1))
    } else if (s.alat === 'kueri_kebutuhan_penerima' && d.jumlah != null && d.kebutuhan != null && d.jumlah > d.kebutuhan) {
      maks = Math.max(maks, (d.jumlah - d.kebutuhan) * (t.transaksi?.harga_satuan || 0))
    } else if (s.alat === 'cocokkan_transfer' && d.selisih) {
      maks = Math.max(maks, Math.abs(d.selisih))
    } else if (s.alat === 'cek_anggaran' && d.terpakai != null && d.pagu != null && d.terpakai > d.pagu) {
      maks = Math.max(maks, d.terpakai - d.pagu)
    }
  }
  return maks
}

export default function Pemeriksaan({ info }) {
  const [jalan, setJalan] = useState(false)
  const [bukaRincian, setBukaRincian] = useState(false)
  const { data: p, galat, muat } = useMuat('/pemeriksaan/terakhir', jalan ? 700 : 0)
  const { data: d } = useMuat('/data')
  const { data: temuan, muat: muatTemuan } = useMuat('/temuan')
  const [instruksi, setInstruksi] = useState('Periksa data pengeluaran ini.')
  const [mode, setMode] = useState(info.llm_tersedia ? 'llm' : 'aturan')
  const aksi = useKirim()
  useEffect(() => {
    setJalan(p?.status === 'berjalan')
    if (p?.status === 'selesai') muatTemuan()
  }, [p?.status, muatTemuan])
  useEffect(() => {
    const tekan = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        setBukaRincian((v) => !v)
      }
    }
    window.addEventListener('keydown', tekan)
    return () => window.removeEventListener('keydown', tekan)
  }, [])

  const kosong = d && !d.jumlah.transaksi
  const mulai = (e) => { e.preventDefault(); aksi.kirim(async () => { await api('/pemeriksaan', { badan: { instruksi, mode } }); await muat() }) }
  const lanjut = (m) => aksi.kirim(async () => { await api(`/pemeriksaan/${p.id}/lanjutkan`, { badan: { mode: m } }); await muat() })

  const langkahAktif = p?.rencana?.find((r) => r.status === 'berjalan')?.nama
  const logTerakhir = p?.log?.at(-1)?.pesan || ''
  const sedangCariInternet = jalan && (logTerakhir.includes('cari_harga_pasar_internet') || (p?.mode === 'llm' && langkahAktif === 'Selidiki tiap kasus'))
  const selesaiRencana = (p?.rencana || []).filter((r) => r.status === 'selesai').length
  const totalRencana = (p?.rencana || []).length || 5
  const logTerbaru = p?.log ? [...p.log].reverse() : []
  const totalKasus = p?.ringkasan?.ditandai || 0
  const kasusSelesai = (p?.log || []).filter((l) => l.jenis === 'usulan').length
  const persenProgres = (() => {
    if (!p || !jalan) return 0
    if (selesaiRencana < 3) return Math.round((selesaiRencana / 3) * 15)
    if (totalKasus > 0) return Math.min(96, Math.round(15 + (Math.min(kasusSelesai, totalKasus) / totalKasus) * 80))
    return Math.min(95, Math.round((selesaiRencana / totalRencana) * 100))
  })()
  const labelProgres = totalKasus > 0 && selesaiRencana >= 3
    ? `Kasus ${Math.min(kasusSelesai, totalKasus)}/${totalKasus} · ${persenProgres}%`
    : `Tahap ${selesaiRencana}/${totalRencana} · ${persenProgres}%`

  return (
    <>
      <div className="kepala-halaman">
        <span className="kicker">Pemeriksaan Pengeluaran</span>
        <h1>Pemeriksaan</h1>
        <p className="kecil">Temukan transaksi yang perlu dijelaskan dan kumpulkan buktinya sebelum keputusan pengawas.</p>
        <ul className="meta-halaman">
          {d && <li>Data tersedia: <b>{bil(d.jumlah.transaksi)} transaksi</b></li>}
          <li>Mode pemeriksaan: <b>{labelMode(mode)}</b></li>
          <li>Sumber data: <b>{info.mode_demo ? 'Paket data sintetis' : 'Data unggahan'}</b></li>
        </ul>
      </div>
      <form className="perintah" onSubmit={mulai}>
        <label htmlFor="ins">Instruksi pemeriksaan</label>
        <div className="baris">
          <input id="ins" value={instruksi} minLength={3} maxLength={500} required onChange={(e) => setInstruksi(e.target.value)} />
          <button className="utama" disabled={aksi.sibuk || jalan || kosong !== false}>{jalan ? 'Memeriksa…' : 'Jalankan pemeriksaan'}</button>
        </div>
        <p className="kecil">Sebut nama unit, kategori, atau bulan untuk mempersempit cakupan, misalnya “Periksa Divisi Konsumsi bulan Oktober”.</p>
        <div className="baris rapat">
          <label className="sebaris">Mode pemeriksaan
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="llm" disabled={!info.llm_tersedia}>Agen AI + Aturan{!info.llm_tersedia ? ' (kunci API belum aktif)' : ''}</option>
              <option value="aturan">Aturan saja</option>
            </select>
          </label>
        </div>
      </form>
      <Galat e={aksi.galat} />
      <Galat e={galat} ulang={muat} />
      {jalan && (
        <div className="progres-agen" role="status" aria-live="polite">
          <div className="progres-atas">
            <b><span className="putar-mini" aria-hidden="true" /> {langkahAktif || 'Menyiapkan pemeriksaan'}…</b>
            <span className="kecil hitung-data">{labelProgres}{sedangCariInternet ? ' · cek harga pasar' : ''}</span>
          </div>
          <div className="progres-jalur" aria-hidden="true">
            <i className={persenProgres === 0 ? 'awal' : ''} style={{ width: `${Math.max(4, persenProgres)}%` }} />
          </div>
          {logTerakhir && <p className="kecil">{logTerakhir}</p>}
        </div>
      )}
      {p?.status === 'gagal' && (
        <div className="galat" role="alert">
          <p>{p.galat} Kasus yang sudah selesai tetap tersimpan.</p>
          <div className="baris rapat">
            <button onClick={() => lanjut(p.mode)} disabled={aksi.sibuk}>Coba lagi</button>
            {p.mode === 'llm' && <button onClick={() => lanjut('aturan')} disabled={aksi.sibuk}>Lanjutkan dengan Aturan saja</button>}
          </div>
        </div>
      )}
      {kosong && <p className="hampa">Belum ada transaksi. Siapkan data transaksi terlebih dulu di halaman <a href="#/data">Data</a>.</p>}
      {p?.status === 'selesai' && <Hasil p={p} temuan={temuan || []} />}
      {p && bukaRincian && (
        <section className="perforasi" aria-label="Rincian proses pemeriksaan">
          <p className="kecil rincian-petunjuk">Rincian proses pemeriksaan ({totalRencana} tahap · {bil(logTerbaru.length)} log) · tekan Alt+Shift+L untuk menutup</p>
          <div className="dua rincian-proses-isi">
            <section className="panel-bagian">
              <h2>Rencana agen</h2>
              <p className="kecil">{labelMode(p.mode)} · dimulai {jam(p.mulai)}</p>
              <ol className="rencana">
                {p.rencana.map((r) => <li key={r.nama} className={r.status}><b>{r.nama}</b>{r.hasil && <span>{r.hasil}</span>}</li>)}
              </ol>
            </section>
            <section className="panel-bagian">
              <h2>Langkah agen</h2>
              <p className="kecil">Diurutkan dari langkah terbaru di atas.</p>
              <ol className="log" tabIndex={0} aria-label="Langkah agen">
                {logTerbaru.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}</p></li>)}
              </ol>
            </section>
          </div>
        </section>
      )}
    </>
  )
}

function Hasil({ p, temuan }) {
  const r = p.ringkasan
  const ada = ['perlu_ditinjau', 'butuh_bukti', 'terjelaskan'].filter((k) => r[k] > 0)
  const daftar = temuan.filter((t) => t.pemeriksaan_id === p.id)
  const aktif = daftar.length ? daftar : temuan.filter((t) => t.status !== 'ditutup')
  const totalTerindikasi = aktif.filter((t) => t.keluaran !== 'terjelaskan').reduce((n, t) => n + t.transaksi.total, 0)
  const totalSemua = aktif.reduce((n, t) => n + t.transaksi.total, 0)
  const potensiSelisih = aktif.filter((t) => t.keluaran !== 'terjelaskan').reduce((n, t) => n + hitungSelisih(t), 0)
  const perKategori = (k) => aktif.filter((t) => t.keluaran === k).reduce((n, t) => n + t.transaksi.total, 0)

  return (
    <section className="hasil panel-bagian">
      <div className="hasil-kepala">
        <div>
          <span className="kicker">Ringkasan Hasil</span>
          <h2>{r.ditandai ? `${r.ditandai} dari ${r.transaksi} transaksi ditandai` : `Tidak ada kasus baru dari ${r.transaksi} transaksi`}</h2>
        </div>
        {aktif.length > 0 && <a className="cta" href="#/temuan">Tinjau temuan →</a>}
      </div>
      {aktif.length > 0 && (
        <dl className="kpi-ringkas">
          <div><dt>Total transaksi ditandai</dt><dd><b>{rp(totalSemua)}</b></dd></div>
          <div><dt>Nominal perlu tindak lanjut</dt><dd><b className="nilai janggal">{rp(totalTerindikasi)}</b></dd></div>
          {potensiSelisih > 0 && <div><dt>Estimasi potensi selisih</dt><dd><b className="nilai janggal">{rp(potensiSelisih)}</b></dd></div>}
        </dl>
      )}
      {ada.length > 0 && (
        <div className="hasil-bar">
          {ada.map((k) => (
            <a key={k} className={`lembar ${k}`} style={{ flexGrow: r[k] }} href={`#/temuan/${k}`}>
              <span><b>{r[k]}</b> {KELUARAN[k]}</span>
              {aktif.length > 0 && <span className="kecil">{rp(perKategori(k))}</span>}
            </a>
          ))}
        </div>
      )}
      {r.sudah_ada > 0 && <p className="kecil">{r.sudah_ada} kasus lama tidak diperiksa ulang.</p>}
    </section>
  )
}

export const NAMA_LOG = { rencana: 'Tahap', alat: 'Alat', usulan: 'Usulan', pagar: 'Pagar', galat: 'Galat', aksi: 'Aksi', keputusan: 'Keputusan', jawaban: 'Jawaban', instruksi: 'Instruksi', data: 'Data' }
