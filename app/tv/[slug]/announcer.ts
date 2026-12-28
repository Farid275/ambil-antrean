import { spokenNumber } from '@/lib/format'

export interface Call { prefix: string; number: number; counter: string }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Bel lalu suara, satu per satu. Dua loket yang memanggil bersamaan tidak saling menimpa. */
export class Announcer {
  #audio = new AudioContext()
  #queue: Call[] = []
  #busy = false

  constructor() {
    // Daftar suara dimuat belakangan di beberapa browser.
    window.speechSynthesis?.getVoices()
    void this.#audio.resume()
    void this.#chime()
  }

  say(call: Call) {
    if (this.#queue.some((c) => c.number === call.number && c.counter === call.counter)) return
    this.#queue.push(call)
    void this.#run()
  }

  close() {
    this.#queue = []
    window.speechSynthesis?.cancel()
    void this.#audio.close()
  }

  async #run() {
    if (this.#busy) return
    this.#busy = true
    while (this.#queue.length) {
      const call = this.#queue[0]!
      try {
        await this.#chime()
        await this.#speak(`Nomor antrean ${spokenNumber(call.prefix, call.number)}. Silakan ke ${call.counter}.`)
      } catch { /* suara gagal: nomornya tetap tampil di layar */ }
      this.#queue.shift()
    }
    this.#busy = false
  }

  async #chime() {
    if (this.#audio.state === 'closed') return
    const start = this.#audio.currentTime + 0.05
    for (const [i, frequency] of [659, 523].entries()) {
      const tone = this.#audio.createOscillator()
      const volume = this.#audio.createGain()
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(0.0001, start + i * 0.45)
      volume.gain.exponentialRampToValueAtTime(0.4, start + i * 0.45 + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.45 + 1.1)
      tone.connect(volume).connect(this.#audio.destination)
      tone.start(start + i * 0.45)
      tone.stop(start + i * 0.45 + 1.2)
    }
    await wait(1_300)
  }

  /** Tanpa suara Bahasa Indonesia, cukup bel. Suara bahasa lain akan salah mengeja. */
  async #speak(text: string) {
    const voice = window.speechSynthesis?.getVoices().find((v) => /^id\b/i.test(v.lang.replace('_', '-')))
    if (!voice) return
    const speech = new SpeechSynthesisUtterance(text)
    speech.voice = voice
    speech.lang = voice.lang
    speech.rate = 0.9
    // Beberapa browser tidak selalu memberi tahu saat selesai, jadi ada batas waktunya.
    await Promise.race([
      new Promise<void>((resolve) => {
        speech.onend = speech.onerror = () => resolve()
        window.speechSynthesis.speak(speech)
      }),
      wait(12_000),
    ])
  }
}
