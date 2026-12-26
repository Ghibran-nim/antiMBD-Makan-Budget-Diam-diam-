import { useEffect, useState } from 'react'
import { api } from './api.js'
import { AKSI, Cap, Galat, KELUARAN, LihatBerkas, STATUS, bil, jam, rp, tgl, useKirim, useMuat } from './umum.jsx'
import { NAMA_LOG } from './Pemeriksaan.jsx'

const NILAI = { wajar: 'Wajar', janggal: 'Belum sesuai', data_kurang: 'Data kurang', dijawab: 'Perlu dibaca' }
const NAMA_ALAT = {
  kueri_harga_acuan: 'Harga acuan', kueri_kebutuhan_penerima: 'Kebutuhan penerima', hitung_biaya_per_penerima: 'Biaya per penerima',
  cari_nota_serupa: 'Pencarian nota', cocokkan_transfer: 'Pencocokan transfer', kueri_transaksi_vendor: 'Transaksi vendor',
  cek_anggaran: 'Pagu anggaran', cek_kelengkapan_bukti: 'Kelengkapan bukti',
}

export default function Temuan({ param, info }) {
  const { data, galat, muat } = useMuat('/temuan')
  const [saring, setSaring] = useState(KELUARAN[param] ? param : 'aktif')
  const [pilih, setPilih] = useState(null)
  useEffect(() => { if (KELUARAN[param]) setSaring(param) }, [param])
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  if (!data.length) return <><h1>Temuan</h1><p className="hampa">Belum ada temuan. Jalankan <a href="#/pemeriksaan">pemeriksaan</a> lebih dulu.</p></>
  const cocok = { aktif: (t) => t.status !== 'ditutup', ditutup: (t) => t.status === 'ditutup' }
  const lihat = (s) => data.filter(cocok[s] || ((t) => t.keluaran === s && t.status !== 'ditutup'))
  const daftar = lihat(saring)
  const aktif = daftar.find((t) => t.id === pilih) || data.find((t) => t.id === pilih) || daftar[0]
  return (
    <>
      <h1>Temuan</h1>
      <div className="saring" role="group" aria-label="Saring temuan">
        {[['aktif', 'Semua yang terbuka'], ...Object.entries(KELUARAN), ['ditutup', 'Ditutup']].map(([k, n]) => (
          <button key={k} aria-pressed={saring === k} onClick={() => { setSaring(k); setPilih(null) }}>{n} {lihat(k).length}</button>
        ))}
      </div>
      <div className="temuan">
        <ul className="daftar">
          {daftar.map((t) => (
            <li key={t.id}>
              <button className={`lembar ${t.keluaran || ''}`} aria-current={aktif?.id === t.id} onClick={() => { setPilih(t.id); if (window.innerWidth < 900) setTimeout(() => document.querySelector('.rinci')?.scrollIntoView(), 50) }}>
                <span className="atas"><b>{t.transaksi.barang}</b><b>{rp(t.transaksi.total)}</b></span>
                <span>{t.sinyal[0].label}{t.sinyal.length > 1 && ` +${t.sinyal.length - 1}`}</span>
                <span className="kecil">{t.transaksi.kode} · {STATUS[t.status]}{t.dana_ditahan && ' · Dana ditahan'}</span>
              </button>
            </li>
          ))}
          {!daftar.length && <li className="hampa">Tidak ada temuan di sini.</li>}
        </ul>
        {aktif && <Rinci key={aktif.id} id={aktif.id} info={info} berubah={muat} />}
      </div>
    </>
  )
}

function Rinci({ id, info, berubah }) {
  const [tunggu, setTunggu] = useState(false)
  const { data: t, galat, muat } = useMuat(`/temuan/${id}`, tunggu ? 1000 : 5000)
  const ulang = useKirim()
  useEffect(() => { setTunggu(t?.status === 'diperiksa_ulang'); if (t) berubah() }, [t?.status, t?.keluaran, t?.dana_ditahan])
  if (galat && !t) return <Galat e={galat} ulang={muat} />
  if (!t) return <p>Memuat…</p>
  const x = t.transaksi
  const segarkan = async () => { await muat(); await berubah() }
  const menunggu = t.persetujuan.filter((p) => p.status === 'menunggu')
  const bisaBertindak = !['ditutup', 'antre', 'diperiksa_ulang'].includes(t.status)
  return (
    <article className="rinci">
      <header className={`lembar ${t.keluaran || ''}`}>
        <div className="atas"><h2>{x.barang}</h2><Cap k={t.keluaran} /></div>
        <p>{t.ringkasan || 'Kasus ini masih menunggu giliran diselidiki.'}</p>
        <dl>
          <dt>Kode</dt><dd>{x.kode}</dd><dt>Tanggal</dt><dd>{tgl(x.tanggal)}</dd>
          <dt>Unit kerja</dt><dd>{x.unit_kerja}</dd><dt>Vendor</dt><dd>{x.vendor}</dd>
          <dt>Jumlah</dt><dd>{bil(x.jumlah)} {x.satuan} × {rp(x.harga_satuan)}</dd><dt>Total</dt><dd><b>{rp(x.total)}</b></dd>
          <dt>Penerima</dt><dd>{x.jumlah_penerima ?? '–'}</dd><dt>Nota</dt><dd>{t.bukti?.nomor_nota || x.kode_bukti || 'Tidak ada'}</dd>
          {t.terkait.length > 0 && <><dt>Terkait</dt><dd>{t.terkait.join(', ')}</dd></>}
          {x.keterangan && <><dt>Keterangan</dt><dd>{x.keterangan}</dd></>}
        </dl>
        {t.bukti?.nama_berkas && <LihatBerkas jalur={`/bukti/${t.bukti.id}/berkas`} nama={t.bukti.nama_berkas} />}
        <p className="kecil">Status: {STATUS[t.status]}{t.dana_ditahan && '. Dana ditandai ditahan'}</p>
      </header>

      {t.status === 'gagal' && (
        <div className="galat" role="alert"><p>{t.galat} Jawaban pencatat tetap tersimpan.</p>
          {info.llm_tersedia && <button disabled={ulang.sibuk} onClick={() => ulang.kirim(async () => { await api(`/temuan/${id}/coba-lagi`, { badan: { mode: 'llm' } }); await segarkan() })}>Coba lagi dengan AI</button>}
          <button disabled={ulang.sibuk} onClick={() => ulang.kirim(async () => { await api(`/temuan/${id}/coba-lagi`, { badan: { mode: 'aturan' } }); await segarkan() })}>Coba lagi tanpa AI</button>
          <Galat e={ulang.galat} />
        </div>
      )}
      {t.status === 'diperiksa_ulang' && <p className="hampa" role="status">Agen sedang memeriksa jawaban…</p>}

      {menunggu.length > 0 && <section className="gerbang"><h3>Perlu persetujuan Anda</h3>{menunggu.map((p) => <Usulan key={p.id} p={p} selesai={segarkan} />)}</section>}
      {bisaBertindak && !menunggu.length && <Tindakan t={t} selesai={segarkan} />}

      <section>
        <h3>Alasan ditandai</h3>
        <ul className="tes">{t.sinyal.map((s) => <li key={s.kode}><b>{s.label}</b><span>{s.pesan}</span>{s.sumber === 'model' && <span className="kecil">Ditandai model, skor {bil(t.skor_model)}</span>}</li>)}</ul>
      </section>
      <section>
        <h3>Tes yang dijalankan agen</h3>
        <ul className="tes">{t.bukti_tes.map((s, i) => <li key={i}><b>{NAMA_ALAT[s.alat]}{s.transaksi !== x.kode && ` (${s.transaksi})`}</b><i className={`nilai ${s.hasil.nilai}`}>{NILAI[s.hasil.nilai]}</i><span>{s.hasil.ringkas}</span></li>)}</ul>
      </section>
      {t.klarifikasi.length > 0 && (
        <section><h3>Klarifikasi</h3>
          {t.klarifikasi.map((c) => (
            <div key={c.id} className="percakapan">
              <p><span className="kecil">Pertanyaan, {jam(c.dikirim)}</span>{c.pertanyaan}</p>
              {c.dijawab ? <p><span className="kecil">Jawaban {c.dijawab_oleh}, {jam(c.dijawab)}</span>{c.jawaban}{Object.entries(c.data_jawaban).map(([k, v]) => <span key={k} className="kecil">{k.replaceAll('_', ' ')}: {typeof v === 'number' ? bil(v) : v}</span>)}</p> : <p className="kecil">Belum dijawab.</p>}
              {c.nama_berkas ? <LihatBerkas jalur={`/klarifikasi/${c.id}/berkas`} nama={c.nama_berkas} /> : c.dijawab && <span className="kecil">Tanpa lampiran</span>}
            </div>
          ))}
        </section>
      )}
      <details>
        <summary>Riwayat kasus ({t.log.length})</summary>
        <ol className="log">{t.log.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}<span className="kecil">{l.aktor}, {jam(l.waktu)}</span></p></li>)}</ol>
      </details>
    </article>
  )
}

function Usulan({ p, selesai }) {
  const [ubah, setUbah] = useState(false)
  const [tolak, setTolak] = useState(false)
  const [aksi, setAksi] = useState(p.aksi)
  const [isi, setIsi] = useState(p.isi)
  const [catatan, setCatatan] = useState('')
  const k = useKirim()
  const kirim = (badan) => k.kirim(async () => { await api(`/persetujuan/${p.id}/putuskan`, { badan }); await selesai() })
  return (
    <div className="usulan">
      <h4>{AKSI[ubah ? aksi : p.aksi]}</h4>
      <p className="kecil">{p.alasan}</p>
      {ubah ? (
        <>
          <label>Aksi<select value={aksi} onChange={(e) => setAksi(e.target.value)}>{Object.entries(AKSI).map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></label>
          <label>Isi<textarea rows={4} maxLength={2000} value={isi} onChange={(e) => setIsi(e.target.value)} /></label>
        </>
      ) : <blockquote>{p.isi}</blockquote>}
      {tolak && <label>Alasan penolakan<textarea autoFocus rows={2} maxLength={1000} value={catatan} onChange={(e) => setCatatan(e.target.value)} /></label>}
      <div className="baris rapat">
        {tolak ? (
          <><button className="utama" disabled={k.sibuk || !catatan.trim()} onClick={() => kirim({ keputusan: 'tolak', catatan })}>Tolak usulan</button><button onClick={() => setTolak(false)}>Batal</button></>
        ) : ubah ? (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui', aksi, isi })}>Setujui perubahan</button><button onClick={() => { setUbah(false); setIsi(p.isi); setAksi(p.aksi) }}>Batal</button></>
        ) : (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui' })}>Setujui</button><button onClick={() => setUbah(true)}>Ubah</button><button onClick={() => setTolak(true)}>Tolak</button></>
        )}
      </div>
      <Galat e={k.galat} />
    </div>
  )
}

function Tindakan({ t, selesai }) {
  const pilihan = Object.entries(AKSI).filter(([a]) => !(a === 'tahan_dana' && t.dana_ditahan) && !(a === 'teruskan' && t.status === 'diteruskan') && !(a === 'kirim_klarifikasi' && t.status === 'menunggu_jawaban'))
  const [aksi, setAksi] = useState('tutup_kasus')
  const [isi, setIsi] = useState('')
  const k = useKirim()
  return (
    <details className="gerbang" open={t.status === 'menunggu_keputusan'}>
      <summary>Ambil keputusan sendiri</summary>
      {t.status === 'menunggu_keputusan' && <p className="kecil">Tidak ada usulan agen yang menunggu. Periksa bukti dan jawaban, lalu tentukan langkahnya.</p>}
      <form className="usulan" onSubmit={(e) => { e.preventDefault(); k.kirim(async () => { await api(`/temuan/${t.id}/tindakan`, { badan: { aksi, isi } }); setIsi(''); await selesai() }) }}>
        <label>Aksi<select value={aksi} onChange={(e) => setAksi(e.target.value)}>{pilihan.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></label>
        <label>{aksi === 'kirim_klarifikasi' ? 'Pertanyaan' : 'Alasan'}<textarea rows={3} maxLength={2000} required={aksi !== 'tahan_dana'} value={isi} onChange={(e) => setIsi(e.target.value)} /></label>
        <div className="baris rapat"><button className="utama" disabled={k.sibuk}>{AKSI[aksi]}</button></div>
        <Galat e={k.galat} />
      </form>
    </details>
  )
}
