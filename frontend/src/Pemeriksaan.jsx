import { useEffect, useState } from 'react'
import { api } from './api.js'
import Bentang, { Keterangan } from './Bentang.jsx'
import { perluKeputusan } from './Temuan.jsx'
import { Galat, KELUARAN, NAMA_ALAT, NAMA_LOG, NILAI, STATUS, Tanda, jam, rp, useKirim, useMuat } from './umum.jsx'

const BATAS = 3 // halaman transaksi, 50 baris per halaman

/** Transaksi terbaru sampai BATAS halaman, diurutkan dari yang paling lama. */
function useTransaksi(versi) {
  const [d, setD] = useState()
  useEffect(() => {
    let batal = false
    const ambil = async () => {
      const awal = await api('/transaksi?halaman=1')
      const sisa = await Promise.all(Array.from({ length: Math.min(BATAS, Math.ceil(awal.total / 50)) - 1 }, (_, i) => api(`/transaksi?halaman=${i + 2}`)))
      if (!batal) setD({ total: awal.total, baris: [awal, ...sisa].flatMap((h) => h.baris).reverse() })
    }
    ambil().catch(() => {})
    return () => { batal = true }
  }, [versi])
  return d
}

export default function Pemeriksaan({ info }) {
  const [jalan, setJalan] = useState(false)
  const { data: p, galat, muat } = useMuat('/pemeriksaan/terakhir', jalan ? 700 : 0)
  const { data: d, muat: muatData } = useMuat('/data')
  const { data: temuan, muat: muatTemuan } = useMuat('/temuan', jalan ? 1000 : 0)
  const [versi, setVersi] = useState(0)
  const transaksi = useTransaksi(versi)
  const [instruksi, setInstruksi] = useState('Periksa data pengeluaran ini.')
  const [mode, setMode] = useState(info.llm_tersedia ? 'llm' : 'aturan')
  const aksi = useKirim()
  useEffect(() => {
    setJalan(p?.status === 'berjalan')
    if (p && p.status !== 'berjalan') { muatTemuan(); window.dispatchEvent(new Event('tugas-berubah')) }
  }, [p?.id, p?.status])

  const kosong = d && !d.jumlah.transaksi
  const muatDemo = () => (kosong || window.confirm('Semua transaksi, temuan, dan klarifikasi saat ini akan diganti dengan data demo. Lanjutkan?'))
    && aksi.kirim(async () => { await api('/demo/muat', { metode: 'POST' }); await Promise.all([muat(), muatData(), muatTemuan()]); setVersi((v) => v + 1); window.dispatchEvent(new Event('tugas-berubah')) })
  const mulai = (e) => { e.preventDefault(); aksi.kirim(async () => { await api('/pemeriksaan', { badan: { instruksi, mode } }); await muat() }) }
  const lanjut = (m) => aksi.kirim(async () => { await api(`/pemeriksaan/${p.id}/lanjutkan`, { badan: { mode: m } }); await muat() })

  const menunggu = (temuan || []).filter(perluKeputusan).length
  const per = Object.fromEntries((temuan || []).map((t) => [t.transaksi_id, t]))
  const isi = (transaksi?.baris || []).map((t) => ({ ...t, id: per[t.id]?.id, keluaran: per[t.id]?.keluaran, sebab: per[t.id]?.sinyal[0]?.label }))
  const kasus = (temuan || []).filter((t) => t.pemeriksaan_id === p?.id)

  return (
    <>
      <div className="judul"><h1>Pemeriksaan</h1>{info.mode_demo && !kosong && <button className="tautan" onClick={muatDemo} disabled={aksi.sibuk || jalan}>Muat ulang data demo</button>}</div>
      <form className="perintah" onSubmit={mulai}>
        <label htmlFor="ins">Apa yang perlu diperiksa?</label>
        <div className="kolom-perintah">
          <input id="ins" value={instruksi} minLength={3} maxLength={500} required aria-describedby="bantu" onChange={(e) => setInstruksi(e.target.value)} />
          <select aria-label="Mode agen" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="llm" disabled={!info.llm_tersedia}>{info.llm_tersedia ? `AI (${info.model_llm})` : 'AI, belum ada kunci'}</option>
            <option value="aturan">Aturan, tanpa AI</option>
          </select>
          <button className={menunggu ? '' : 'utama'} disabled={aksi.sibuk || jalan || kosong !== false}>{jalan ? 'Memeriksa…' : 'Periksa'}</button>
        </div>
        <p className="kecil" id="bantu">Sebut unit, kategori, atau bulan untuk mempersempit, misalnya “Periksa Divisi Konsumsi bulan Oktober”.</p>
      </form>
      <Galat e={aksi.galat} />
      <Galat e={galat} ulang={muat} />
      {kosong && (
        <div className="hampa"><p><b>Belum ada transaksi.</b> {info.mode_demo ? 'Muat data demo untuk mencoba, atau minta' : 'Minta'} pencatat mengunggah CSV di halaman Data.</p>
          {info.mode_demo && <button className="utama" onClick={muatDemo} disabled={aksi.sibuk}>Muat data demo</button>}</div>
      )}

      {isi.length > 0 && temuan && (
        <section className="ikhtisar">
          <div className="ikhtisar-atas">
            <div>
              <h2>{temuan.length ? `${temuan.length} dari ${d?.jumlah.transaksi ?? transaksi.total} transaksi ditandai` : `${transaksi.total} transaksi belum diperiksa`}</h2>
              <p>{menunggu ? `${menunggu} kasus menunggu keputusan Anda.` : temuan.length ? 'Tidak ada kasus yang menunggu keputusan Anda.' : 'Jalankan pemeriksaan untuk menandai yang perlu dijelaskan.'}</p>
            </div>
            {menunggu > 0 && <a className="tombol utama" href="#/temuan">Tinjau {menunggu} kasus</a>}
          </div>
          <Bentang isi={isi} />
          <Keterangan isi={isi} />
          {transaksi.total > isi.length && <p className="kecil">Grafik memuat {isi.length} transaksi terbaru dari {transaksi.total}.</p>}
        </section>
      )}

      {p && (
        <section>
          <div className="judul"><h2>Yang dikerjakan agen</h2><p className="kecil">{p.mode === 'llm' ? 'Mode AI' : 'Mode aturan'}, {jam(p.mulai)}</p></div>
          <ol className="rencana">
            {p.rencana.map((r) => <li key={r.nama} className={r.status}><b>{r.nama}</b>{r.hasil && <span>{r.hasil}</span>}</li>)}
          </ol>
          {p.status === 'gagal' && (
            <div className="galat" role="alert">
              <p>{p.galat} Kasus yang sudah diselidiki tetap tersimpan.</p>
              <div className="baris">
                <button onClick={() => lanjut(p.mode)} disabled={aksi.sibuk}>Coba lagi</button>
                {p.mode === 'llm' && <button onClick={() => lanjut('aturan')} disabled={aksi.sibuk}>Lanjutkan tanpa AI</button>}
              </div>
            </div>
          )}
          {kasus.length > 0 && (
            <div className="gulir"><table className="kasus">
              <thead><tr><th>Kasus</th><th>Yang dicek</th><th>Hasil</th><th>Status</th><th className="kanan">Nilai</th></tr></thead>
              <tbody>{kasus.map((t) => (
                <tr key={t.id}>
                  <td><a href={`#/temuan/${t.id}`}>{t.transaksi.barang}</a> <span className="kecil">{t.transaksi.kode}</span></td>
                  <td className="lipat">{t.bukti_tes?.length ? t.bukti_tes.map((s, i) => <span key={i} className="cek">{NAMA_ALAT[s.alat]}: {NILAI[s.hasil.nilai]}</span>) : 'Menunggu giliran'}</td>
                  <td><span className="hasil"><Tanda k={t.keluaran} />{KELUARAN[t.keluaran] || 'Belum diselidiki'}</span></td>
                  <td>{STATUS[t.status]}</td>
                  <td className="kanan">{rp(t.transaksi.total)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <details><summary>Catatan teknis ({p.log.length})</summary>
            <ol className="log">{p.log.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}</p></li>)}</ol>
          </details>
        </section>
      )}
    </>
  )
}
