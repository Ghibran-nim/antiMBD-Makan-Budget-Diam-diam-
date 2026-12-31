import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Galat, KELUARAN, jam, rp, tampilkanToast, useKirim, useMuat } from './umum.jsx'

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
  const { data: p, galat, muat } = useMuat('/pemeriksaan/terakhir', jalan ? 700 : 0)
  const { data: d, muat: muatData } = useMuat('/data')
  const { data: temuan, muat: muatTemuan } = useMuat('/temuan')
  const [instruksi, setInstruksi] = useState('Periksa data pengeluaran ini.')
  const [mode, setMode] = useState(info.llm_tersedia ? 'llm' : 'aturan')
  const aksi = useKirim()
  const ujung = useRef()
  useEffect(() => {
    setJalan(p?.status === 'berjalan')
    if (p?.status === 'selesai') muatTemuan()
  }, [p?.status, muatTemuan])
  useEffect(() => { ujung.current?.scrollTo(0, ujung.current.scrollHeight) }, [p?.log?.length])

  const kosong = d && !d.jumlah.transaksi
  const muatDemo = () => (kosong || window.confirm('Semua transaksi, temuan, dan klarifikasi saat ini akan diganti dengan data demo. Lanjutkan?'))
    && aksi.kirim(async () => {
      await api('/demo/muat', { metode: 'POST' })
      tampilkanToast('Data demo berhasil dimuat. Siap menjalankan pemeriksaan.')
      await Promise.all([muat(), muatData(), muatTemuan()])
    })
  const mulai = (e) => { e.preventDefault(); aksi.kirim(async () => { await api('/pemeriksaan', { badan: { instruksi, mode } }); await muat() }) }
  const lanjut = (m) => aksi.kirim(async () => { await api(`/pemeriksaan/${p.id}/lanjutkan`, { badan: { mode: m } }); await muat() })

  const langkahAktif = p?.rencana?.find((r) => r.status === 'berjalan')?.nama
  const logTerakhir = p?.log?.at(-1)?.pesan || ''
  const sedangCariInternet = jalan && (logTerakhir.includes('cari_harga_pasar_internet') || (p?.mode === 'llm' && langkahAktif === 'Selidiki tiap kasus'))
  const selesaiRencana = (p?.rencana || []).filter((r) => r.status === 'selesai').length
  const totalRencana = (p?.rencana || []).length || 5

  return (
    <>
      <h1>Pemeriksaan</h1>
      <form className="perintah" onSubmit={mulai}>
        <label htmlFor="ins">Instruksi untuk agen</label>
        <div className="baris">
          <input id="ins" value={instruksi} minLength={3} maxLength={500} required onChange={(e) => setInstruksi(e.target.value)} />
          <button className="utama" disabled={aksi.sibuk || jalan || kosong !== false}>{jalan ? 'Memeriksa…' : 'Periksa transaksi'}</button>
        </div>
        <p className="kecil">Sebut nama unit, kategori, atau bulan untuk mempersempit cakupan, misalnya “Periksa Divisi Konsumsi bulan Oktober”.</p>
        <div className="baris rapat">
          <label className="sebaris">Mode agen
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="llm" disabled={!info.llm_tersedia}>AI ({info.model_llm || 'belum ada kunci API'})</option>
              <option value="aturan">Aturan, tanpa AI</option>
            </select>
          </label>
          {info.mode_demo && <button type="button" onClick={muatDemo} disabled={aksi.sibuk || jalan}>Muat data demo</button>}
          {d && <span className="kecil">{d.jumlah.transaksi} transaksi tersedia</span>}
        </div>
      </form>
      <Galat e={aksi.galat} />
      <Galat e={galat} ulang={muat} />
      {jalan && (
        <div className="progres-agen" role="status" aria-live="polite">
          <div className="progres-atas">
            <b><span className="putar-mini" aria-hidden="true" /> {langkahAktif || 'Menjalankan pemeriksaan'}…</b>
            <span className="kecil">{selesaiRencana}/{totalRencana} tahap{sedangCariInternet ? ' · memanggil alat & pencarian pasar internet' : ''}</span>
          </div>
          <div className="progres-jalur"><i style={{ width: `${Math.max(12, Math.round((selesaiRencana / totalRencana) * 100))}%` }} /></div>
          {logTerakhir && <p className="kecil">{logTerakhir}</p>}
        </div>
      )}
      {kosong && <p className="hampa">Belum ada transaksi. {info.mode_demo ? 'Muat data demo, atau minta' : 'Minta'} pencatat mengunggah CSV di halaman Data.</p>}
      {p?.status === 'selesai' && <Hasil p={p} temuan={temuan || []} />}
      {p && (
        <div className="dua">
          <section>
            <h2>Rencana agen</h2>
            <ol className="rencana">
              {p.rencana.map((r) => <li key={r.nama} className={r.status}><b>{r.nama}</b>{r.hasil && <span>{r.hasil}</span>}</li>)}
            </ol>
            {p.status === 'gagal' && (
              <div className="galat" role="alert">
                <p>{p.galat} Kasus yang sudah diselidiki tetap tersimpan.</p>
                <button onClick={() => lanjut(p.mode)} disabled={aksi.sibuk}>Coba lagi</button>
                {p.mode === 'llm' && <button onClick={() => lanjut('aturan')} disabled={aksi.sibuk}>Lanjutkan tanpa AI</button>}
              </div>
            )}
          </section>
          <section>
            <h2>Langkah agen</h2>
            <p className="kecil">Mode {p.mode === 'llm' ? 'AI' : 'aturan'}, dimulai {jam(p.mulai)}</p>
            <ol className="log" ref={ujung} tabIndex={0} aria-label="Langkah agen">
              {p.log.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}</p></li>)}
            </ol>
          </section>
        </div>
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
    <section className="hasil">
      <div className="hasil-kepala">
        <h2>{r.ditandai ? `${r.ditandai} dari ${r.transaksi} transaksi ditandai` : `Tidak ada kasus baru dari ${r.transaksi} transaksi`}</h2>
        {aktif.length > 0 && <a className="cta" href="#/temuan">Lihat Temuan →</a>}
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

export const NAMA_LOG = { rencana: 'Rencana', alat: 'Alat', usulan: 'Usulan', pagar: 'Pagar', galat: 'Galat', aksi: 'Aksi', keputusan: 'Keputusan', jawaban: 'Jawaban', instruksi: 'Instruksi', data: 'Data' }
