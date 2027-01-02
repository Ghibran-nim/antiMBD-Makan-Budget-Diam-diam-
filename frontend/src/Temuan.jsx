import { useEffect, useState } from 'react'
import { api } from './api.js'
import Banding from './Banding.jsx'
import { AKSI, Galat, KELUARAN, LihatBerkas, STATUS, bil, jam, rp, tampilkanToast, tgl, useKirim, useMuat } from './umum.jsx'
import { NAMA_LOG } from './Pemeriksaan.jsx'

const NILAI = { wajar: 'Wajar', janggal: 'Belum sesuai', data_kurang: 'Data kurang', dijawab: 'Perlu dibaca', informasi: 'Informasi' }
const STATUS_PASAR = { berhasil: 'Dari internet', fallback_lokal: 'Cadangan: data lokal' }
const NAMA_ALAT = {
  kueri_harga_acuan: 'Harga acuan', kueri_kebutuhan_penerima: 'Kebutuhan penerima', hitung_biaya_per_penerima: 'Biaya per penerima',
  cari_nota_serupa: 'Pencarian nota', cocokkan_transfer: 'Pencocokan transfer', kueri_transaksi_vendor: 'Transaksi vendor',
  cek_anggaran: 'Pagu anggaran', cek_kelengkapan_bukti: 'Kelengkapan bukti', cari_harga_pasar_internet: 'Harga pasar di internet',
}

const URUTAN = ['perlu_ditinjau', 'butuh_bukti', 'terjelaskan', null]
const jumlah = (l) => rp(l.reduce((n, t) => n + t.transaksi.total, 0))

export default function Temuan({ param, info }) {
  const { data, galat, muat } = useMuat('/temuan')
  const { data: ev } = useMuat('/evaluasi')
  const [saring, setSaring] = useState(KELUARAN[param] ? param : 'aktif')
  const [pilih, setPilih] = useState(null)
  useEffect(() => { if (KELUARAN[param]) setSaring(param) }, [param])
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  if (!data.length) return <><h1>Temuan</h1><p className="hampa">Belum ada temuan. Jalankan <a href="#/pemeriksaan">pemeriksaan</a> lebih dulu.</p></>
  const cocok = { aktif: (t) => t.status !== 'ditutup', ditutup: (t) => t.status === 'ditutup' }
  const lihat = (s) => data.filter(cocok[s] || ((t) => t.keluaran === s && t.status !== 'ditutup'))
  const daftar = URUTAN.flatMap((k) => lihat(saring).filter((t) => (t.keluaran || null) === k))
  const aktif = daftar.find((t) => t.id === pilih) || data.find((t) => t.id === pilih) || daftar[0]
  const sempit = () => window.matchMedia('(max-width: 900px)').matches
  const buka = (id) => { setPilih(id); if (sempit()) setTimeout(() => document.querySelector('.rinci')?.scrollIntoView(), 50) }
  const kembali = () => document.querySelector('.daftar [aria-current=true]')?.focus()
  return (
    <>
      <div className="kepala-halaman">
        <span className="kicker">Tinjauan Pengawas</span>
        <h1>Temuan</h1>
        <p className="kecil">Periksa bukti penyelidikan agen dan tetapkan tindakan untuk setiap transaksi yang ditandai.</p>
        <ul className="meta-halaman">
          <li>Temuan terbuka: <b>{bil(lihat('aktif').length)} kasus</b></li>
          <li>Nilai pada filter aktif: <b>{jumlah(daftar)}</b></li>
        </ul>
      </div>
      <div className="bilah-saring">
        <div className="saring" role="group" aria-label="Saring temuan">
          {[['aktif', 'Terbuka'], ...URUTAN.filter(Boolean).map((k) => [k, KELUARAN[k]]), ['ditutup', 'Ditutup']].map(([k, n]) => (
            <button key={k} aria-pressed={saring === k} onClick={() => { setSaring(k); setPilih(null) }}>{n} <span>{lihat(k).length}</span></button>
          ))}
        </div>
        <span className="kecil hitung-data">{bil(daftar.length)} temuan · total {jumlah(daftar)}</span>
      </div>
      <div className="temuan">
        <div className="daftar">
          {URUTAN.map((k) => [k, daftar.filter((t) => (t.keluaran || null) === k)]).filter(([, l]) => l.length).map(([k, l]) => (
            <section key={k || 'belum'} aria-label={KELUARAN[k] || 'Belum diselidiki'}>
              <h2 className={k || ''}><span>{KELUARAN[k] || 'Belum diselidiki'}, {l.length}</span><span title="Jumlah nilai transaksi dalam kelompok ini">{jumlah(l)}</span></h2>
              <ul>{l.map((t) => (
                <li key={t.id}>
                  <button aria-current={aktif?.id === t.id} onClick={() => buka(t.id)}>
                    <span className="atas"><b>{t.transaksi.barang}</b><b>{rp(t.transaksi.total)}</b></span>
                    <span>{t.sinyal[0].label}{t.sinyal.length > 1 && ` +${t.sinyal.length - 1}`}</span>
                    <span className="kecil">{[t.transaksi.kode, t.status !== 'menunggu_keputusan' && STATUS[t.status], t.dana_ditahan && 'Dana ditahan'].filter(Boolean).join(', ')}</span>
                  </button>
                </li>
              ))}</ul>
            </section>
          ))}
          {!daftar.length && <p className="hampa">Tidak ada temuan di sini.</p>}
        </div>
        {aktif && <Rinci id={aktif.id} info={info} berubah={muat} kembali={kembali} ambangModel={ev?.deteksi?.ambang} />}
      </div>
    </>
  )
}

function MeterSkor({ skor, ambang = 0.586 }) {
  if (skor == null) return null
  const min = 0.3
  const maks = 0.85
  const pct = (v) => Math.min(100, Math.max(0, ((v - min) / (maks - min)) * 100))
  const posisiSkor = pct(skor)
  const posisiAmbang = pct(ambang)
  const lewat = skor >= ambang
  const selisih = ambang ? ((skor - ambang) / ambang) * 100 : 0
  return (
    <div className="meter-ml" role="img" aria-label={`Skor anomali model ${bil(skor)} dari ambang ${bil(ambang)}`}>
      <div className="meter-atas">
        <span>Skor Isolation Forest: <b>{bil(skor)}</b></span>
        <span className={lewat ? 'nilai janggal' : 'nilai wajar'}>
          {lewat ? `+${bil(Math.round(selisih * 10) / 10)}% di atas ambang (${bil(ambang)})` : `Di bawah ambang (${bil(ambang)})`}
        </span>
      </div>
      <div className="meter-jalur">
        <i className={lewat ? 'meter-isi lewat' : 'meter-isi'} style={{ width: `${posisiSkor}%` }} />
        <span className="meter-ambang" style={{ left: `${posisiAmbang}%` }} title={`Ambang batas: ${bil(ambang)}`} />
      </div>
    </div>
  )
}

function Rinci({ id, info, berubah, kembali, ambangModel }) {
  const [tunggu, setTunggu] = useState(false)
  const { data: t, galat, muat } = useMuat(`/temuan/${id}`, tunggu ? 1000 : 5000)
  const ulang = useKirim()
  useEffect(() => { setTunggu(t?.status === 'diperiksa_ulang'); if (t) berubah() }, [t?.status, t?.keluaran, t?.dana_ditahan])
  if (galat && !t) return <Galat e={galat} ulang={muat} />
  if (!t) return <p>Memuat…</p>
  const x = t.transaksi
  const segarkan = async () => { await muat(); await berubah(); document.querySelector('.putusan h3')?.focus({ preventScroll: true }) }
  const menunggu = t.persetujuan.filter((p) => p.status === 'menunggu')
  const bisaBertindak = !['ditutup', 'antre', 'diperiksa_ulang'].includes(t.status)
  return (
    <article className="rinci">
      <button className="tautan kembali" onClick={kembali}>Kembali ke daftar</button>
      <header className={`lembar ${t.keluaran || ''}`}>
        <p className="atas"><b>{KELUARAN[t.keluaran] || 'Belum diselidiki'}</b><span>{STATUS[t.status]}{t.dana_ditahan && ', dana ditandai ditahan'}</span></p>
        <div className="atas"><h2>{x.barang}</h2><strong>{rp(x.total)}</strong></div>
        <p>{t.ringkasan || 'Kasus ini masih menunggu giliran diselidiki.'}</p>
      </header>

      {t.bukti_tes.length > 0 && (
        <section className="bukti" aria-labelledby="jejak-judul">
          <div>
            <h3 id="jejak-judul">Jejak eksekusi agen (Agent Trace)</h3>
            <p className="kecil">{t.bukti_tes.length} alat dipanggil berurutan. Agen hanya membaca dan menilai; keputusan tetap di tangan pengawas.</p>
          </div>
          <ol className="jejak">
            {t.bukti_tes.map((s, i) => {
              const info = s.alat === 'cari_harga_pasar_internet'
              const status = info ? s.hasil.data?.status : s.hasil.nilai
              return (
                <li key={i} className={info ? 'langkah internet' : 'langkah'}>
                  <span className="no" aria-hidden="true">{i + 1}</span>
                  <div className="langkah-isi">
                    <p className="langkah-kepala">
                      <b>{NAMA_ALAT[s.alat]}{s.transaksi !== x.kode && ` (${s.transaksi})`}</b>
                      <code className="alat-kode">{s.alat}</code>
                      <i className={`nilai ${info ? (status === 'berhasil' ? 'wajar' : 'data_kurang') : s.hasil.nilai}`}>{info ? STATUS_PASAR[status] : NILAI[s.hasil.nilai]}</i>
                    </p>
                    {s.hasil.ringkas !== t.ringkasan && <p>{s.hasil.ringkas}</p>}
                    <Banding alat={s.alat} hasil={s.hasil} x={s.transaksi === x.kode ? x : null} />
                  </div>
                </li>
              )
            })}
            <li className="langkah akhir">
              <span className="no" aria-hidden="true">✓</span>
              <div className="langkah-isi">
                <p className="langkah-kepala"><b>Kesimpulan agen</b><i className={`nilai ${{ terjelaskan: 'wajar', butuh_bukti: 'data_kurang', perlu_ditinjau: 'janggal' }[t.keluaran] || ''}`}>{KELUARAN[t.keluaran] || 'Belum selesai'}</i></p>
                <p className="kecil">{menunggu.length ? `Tahap penyelidikan selesai · ${menunggu.length} usulan diteruskan ke panel keputusan pengawas.` : 'Tahap penyelidikan selesai.'}</p>
              </div>
            </li>
          </ol>
        </section>
      )}

      <aside className="putusan">
        <h3 tabIndex={-1}>Keputusan Pengawas</h3>
        {menunggu.length > 0 && (
          <div className="inset-panel" role="status">
            <p className="inset-judul">Menunggu persetujuan pengawas</p>
            <p>Agen hanya mengusulkan. Tidak ada aksi yang dijalankan sebelum Anda menyetujui, mengubah, atau menolak.</p>
          </div>
        )}
        {menunggu.map((p) => <Usulan key={p.id} p={p} selesai={segarkan} />)}
        {bisaBertindak && !menunggu.length && <Tindakan t={t} selesai={segarkan} />}
        {t.status === 'ditutup' && <p>Kasus ini sudah ditutup.</p>}
        {t.status === 'antre' && <p>Tunggu agen selesai menyelidiki kasus ini.</p>}
        {t.status === 'diperiksa_ulang' && <p role="status">Agen sedang memeriksa jawaban…</p>}
      </aside>

      <div className="berkas">
      {t.status === 'gagal' && (
        <div className="galat" role="alert"><p>{t.galat} Jawaban pencatat tetap tersimpan.</p>
          {info.llm_tersedia && <button disabled={ulang.sibuk} onClick={() => ulang.kirim(async () => { await api(`/temuan/${id}/coba-lagi`, { badan: { mode: 'llm' } }); await segarkan() })}>Coba lagi dengan AI</button>}
          <button disabled={ulang.sibuk} onClick={() => ulang.kirim(async () => { await api(`/temuan/${id}/coba-lagi`, { badan: { mode: 'aturan' } }); await segarkan() })}>Coba lagi tanpa AI</button>
          <Galat e={ulang.galat} />
        </div>
      )}
      <section>
        <h3>Transaksi</h3>
        <dl className="rincian">
          {[['Kode', x.kode], ['Tanggal', tgl(x.tanggal)], ['Unit kerja', x.unit_kerja], ['Vendor', x.vendor], ['Jumlah', `${bil(x.jumlah)} ${x.satuan} × ${rp(x.harga_satuan)}`], ['Penerima', x.jumlah_penerima ?? 'Tidak dicatat'],
            ['Nota', t.bukti?.nomor_nota || x.kode_bukti || 'Tidak ada'], ['Terkait', t.terkait.join(', ')], ['Keterangan', x.keterangan]].filter(([, v]) => v !== '' && v != null).map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}
        </dl>
        {t.bukti?.nama_berkas && <LihatBerkas jalur={`/bukti/${t.bukti.id}/berkas`} nama={t.bukti.nama_berkas} />}
      </section>
      <section>
        <h3>Alasan ditandai</h3>
        <ul className="tes">{t.sinyal.map((s) => (
          <li key={s.kode}>
            <b>{s.label}</b>
            <span>{s.pesan}</span>
            {s.sumber === 'model' && <MeterSkor skor={t.skor_model} ambang={ambangModel} />}
          </li>
        ))}</ul>
        {t.skor_model != null && !t.sinyal.some((s) => s.sumber === 'model') && (
          <MeterSkor skor={t.skor_model} ambang={ambangModel} />
        )}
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
      </div>
    </article>
  )
}

const SETUJU = { kirim_klarifikasi: 'Setujui dan kirim', tahan_dana: 'Setujui penahanan', teruskan: 'Setujui penerusan', tutup_kasus: 'Setujui penutupan' }

function Usulan({ p, selesai }) {
  const [ubah, setUbah] = useState(false)
  const [tolak, setTolak] = useState(false)
  const [aksi, setAksi] = useState(p.aksi)
  const [isi, setIsi] = useState(p.isi)
  const [catatan, setCatatan] = useState('')
  const k = useKirim()
  const kirim = (badan, pesanToast) => k.kirim(async () => { await api(`/persetujuan/${p.id}/putuskan`, { badan }); tampilkanToast(pesanToast); await selesai() })
  return (
    <div className="usulan">
      <h4>{AKSI[ubah ? aksi : p.aksi]} <span className="belum">Belum dijalankan</span></h4>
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
          <><button className="utama" disabled={k.sibuk || !catatan.trim()} onClick={() => kirim({ keputusan: 'tolak', catatan }, 'Usulan agen ditolak.')}>Kirim penolakan</button><button onClick={() => setTolak(false)}>Batal</button></>
        ) : ubah ? (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui', aksi, isi }, 'Perubahan disetujui dan dijalankan.')}>Setujui perubahan</button><button onClick={() => { setUbah(false); setIsi(p.isi); setAksi(p.aksi) }}>Batal</button></>
        ) : (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui' }, `${AKSI[p.aksi]} berhasil disetujui.`)}>{SETUJU[p.aksi]}</button><button onClick={() => setUbah(true)}>Ubah usulan</button><button onClick={() => setTolak(true)}>Tolak usulan</button></>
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
    <details open={t.status === 'menunggu_keputusan'}>
      <summary>Ambil keputusan sendiri</summary>
      {t.status === 'menunggu_keputusan' && <p className="kecil">Tidak ada usulan agen yang menunggu. Periksa bukti dan jawaban, lalu tentukan langkahnya.</p>}
      <form className="usulan" onSubmit={(e) => { e.preventDefault(); k.kirim(async () => { await api(`/temuan/${t.id}/tindakan`, { badan: { aksi, isi } }); tampilkanToast(`${AKSI[aksi]} berhasil dicatat.`); setIsi(''); await selesai() }) }}>
        <label>Aksi<select value={aksi} onChange={(e) => setAksi(e.target.value)}>{pilihan.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></label>
        <label>{aksi === 'kirim_klarifikasi' ? 'Pertanyaan' : 'Alasan'}<textarea rows={3} maxLength={2000} required={aksi !== 'tahan_dana'} value={isi} onChange={(e) => setIsi(e.target.value)} /></label>
        <div className="baris rapat"><button className="utama" disabled={k.sibuk}>{AKSI[aksi]}</button></div>
        <Galat e={k.galat} />
      </form>
    </details>
  )
}
