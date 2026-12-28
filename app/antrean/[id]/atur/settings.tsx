'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { messages, type Result } from '@/lib/errors'
import type { OwnerSettings } from '@/lib/types'
import { addCounter, deleteQueue, updateCounter, updateQueue, type SettingsState } from '../../actions'

type Counter = OwnerSettings['counters'][number]
const unavailable = () => ({ ok: false, error: 'unavailable' }) as const

export function Settings({ queue }: { queue: OwnerSettings }) {
  return (
    <div className="settings">
      <header>
        <h1>{queue.name}</h1>
        <p className="links">
          <Link href={`/antrean/${queue.id}`}>Panel panggil</Link>
          <Link href={`/antrean/${queue.id}/poster`}>Poster QR</Link>
        </p>
      </header>
      <DetailsForm queue={queue} />
      <Counters queue={queue} />
      <DeleteQueue queue={queue} />
    </div>
  )
}

function DetailsForm({ queue }: { queue: OwnerSettings }) {
  const router = useRouter()
  const [prefix, setPrefix] = useState(queue.prefix)
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateQueue.bind(null, queue.id), {
    error: null, saved: 0,
    values: { name: queue.name, prefix: queue.prefix, minutes: String(queue.est_minutes), max: String(queue.max_waiting) },
  })
  const { error, saved, values } = state
  useEffect(() => { if (saved) router.refresh() }, [saved, router])
  const renumbered = queue.in_line > 0 && prefix.trim().toUpperCase() !== queue.prefix

  return (
    <section className="stack" aria-labelledby="details-title">
      <h2 id="details-title">Data antrean</h2>
      <form action={action} className="stack">
        <div className="field">
          <label htmlFor="name">Nama tempat</label>
          <input id="name" name="name" required maxLength={60} defaultValue={values.name} autoComplete="organization" />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="prefix">Huruf awal nomor</label>
            <input id="prefix" name="prefix" required maxLength={2} pattern="[A-Za-z]{1,2}" title="Satu atau dua huruf" defaultValue={values.prefix} onChange={(e) => setPrefix(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="minutes">Menit per orang</label>
            <input id="minutes" name="minutes" type="number" inputMode="numeric" required min={1} max={240} defaultValue={values.minutes} />
          </div>
          <div className="field">
            <label htmlFor="max">Maksimal menunggu</label>
            <input id="max" name="max" type="number" inputMode="numeric" required min={1} max={500} defaultValue={values.max} aria-describedby="max-hint" />
          </div>
        </div>
        <p id="max-hint" className="hint">Kalau yang menunggu sudah sebanyak itu, pengunjung baru diminta mencoba lagi nanti.</p>
        {renumbered && <p className="notice" role="status">Masih ada {queue.in_line} orang di antrean. Huruf awal nomor mereka ikut berubah.</p>}
        <button className="button" disabled={pending}>{pending ? 'Menyimpan' : 'Simpan'}</button>
        <p role="status" className={error ? 'error' : ''}>{error ? messages[error] : saved && !pending ? 'Tersimpan.' : ''}</p>
      </form>
    </section>
  )
}

function Counters({ queue }: { queue: OwnerSettings }) {
  const router = useRouter()
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [pending, startTransition] = useTransition()

  function act<T>(job: () => Promise<Result<T>>, success: string, done?: () => void) {
    if (pending) return
    startTransition(async () => {
      const result = await job().catch(unavailable)
      setMessage(result.ok ? { text: success, bad: false } : { text: messages[result.error], bad: true })
      if (result.ok) done?.()
      router.refresh()
    })
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('counter') ?? '')
    act(() => addCounter(queue.id, name), `${name.trim()} ditambahkan.`, () => form.reset())
  }

  const save = (counter: Counter, name: string, active: boolean, success: string) =>
    act(() => updateCounter(counter.id, name, active), success)

  return (
    <section className="stack" aria-labelledby="counters-title" aria-busy={pending}>
      <h2 id="counters-title">Loket</h2>
      <ul className="rows">
        {queue.counters.map((counter) => <CounterRow key={`${counter.id}:${counter.name}`} counter={counter} pending={pending} save={save} />)}
      </ul>
      <form className="add" onSubmit={add}>
        <label htmlFor="counter">Tambah loket</label>
        <input id="counter" name="counter" required maxLength={30} placeholder="Contoh: Poli Gigi" autoComplete="off" />
        <button className="button is-quiet" disabled={pending}>Tambah</button>
      </form>
      <p role="status" className={message?.bad ? 'error' : ''}>{message?.text}</p>
    </section>
  )
}

function CounterRow({ counter, pending, save }: {
  counter: Counter
  pending: boolean
  save: (counter: Counter, name: string, active: boolean, success: string) => void
}) {
  const [name, setName] = useState(counter.name)
  const changed = name.trim() !== counter.name && name.trim() !== ''
  return (
    <li>
      <form className="counter" onSubmit={(event) => { event.preventDefault(); if (changed) save(counter, name, counter.is_active, 'Nama loket disimpan.') }}>
        <input aria-label={`Nama ${counter.name}`} value={name} maxLength={30} required onChange={(e) => setName(e.target.value)} autoComplete="off" />
        {!counter.is_active && <span>Nonaktif</span>}
        {changed ? (
          <button className="link" disabled={pending}>Simpan nama</button>
        ) : (
          <button className="link" type="button" disabled={pending} aria-label={`${counter.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${counter.name}`}
            onClick={() => save(counter, counter.name, !counter.is_active, `${counter.name} ${counter.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`)}>
            {counter.is_active ? 'Nonaktifkan' : 'Aktifkan'}
          </button>
        )}
      </form>
    </li>
  )
}

function DeleteQueue({ queue }: { queue: OwnerSettings }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const confirm = () => startTransition(async () => {
    const result = await deleteQueue(queue.id).catch(unavailable)
    if (result.ok) router.replace('/antrean')
    else setError(messages[result.error])
  })

  return (
    <section className="stack" aria-labelledby="delete-title">
      <h2 id="delete-title">Hapus antrean</h2>
      <p className="lead">Semua nomor ikut terhapus, dan QR yang sudah dicetak berhenti berfungsi.</p>
      <button className="button is-quiet is-danger" type="button" onClick={() => { setError(''); dialog.current?.showModal() }}>Hapus antrean</button>
      <dialog ref={dialog} aria-labelledby="confirm-title">
        <h2 id="confirm-title">Hapus {queue.name}?</h2>
        <p>{queue.in_line > 0 && `Masih ada ${queue.in_line} orang di antrean. `}Antrean yang dihapus tidak bisa dikembalikan.</p>
        <p className="error" role="alert">{error}</p>
        <div className="actions">
          <button className="button" type="button" autoFocus onClick={() => dialog.current?.close()}>Jangan hapus</button>
          <button className="button is-quiet is-danger" type="button" disabled={pending} onClick={confirm}>{pending ? 'Menghapus' : 'Ya, hapus'}</button>
        </div>
      </dialog>
    </section>
  )
}
