'use client'
import { useActionState } from 'react'
import { messages } from '@/lib/errors'
import { createQueue, type CreateState } from '../actions'

const initial: CreateState = { error: null, values: { name: '', prefix: 'A', counters: '1', minutes: '5' } }

export function CreateForm() {
  const [{ error, values }, action, pending] = useActionState(createQueue, initial)
  return (
    <form action={action} className="stack">
      <div className="field">
        <label htmlFor="name">Nama tempat</label>
        <input id="name" name="name" required maxLength={60} defaultValue={values.name} autoComplete="organization" />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="prefix">Huruf awal nomor</label>
          <input id="prefix" name="prefix" required maxLength={2} pattern="[A-Za-z]{1,2}" title="Satu atau dua huruf" defaultValue={values.prefix} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="counters">Jumlah loket</label>
          <input id="counters" name="counters" type="number" inputMode="numeric" required min={1} max={20} defaultValue={values.counters} />
        </div>
        <div className="field">
          <label htmlFor="minutes">Menit per orang</label>
          <input id="minutes" name="minutes" type="number" inputMode="numeric" required min={1} max={240} defaultValue={values.minutes} />
        </div>
      </div>
      <p className="hint">Menit per orang hanya perkiraan awal. Setelah tiga orang dilayani, perkiraannya dihitung dari waktu sebenarnya.</p>
      <button className="button is-large" disabled={pending}>{pending ? 'Membuat antrean' : 'Buat antrean'}</button>
      <p className="error" role="alert">{error && messages[error]}</p>
    </form>
  )
}
