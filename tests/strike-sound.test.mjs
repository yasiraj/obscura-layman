// The radio queue, without an audio device: lines keep wall time and still have to come in the right order.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
globalThis.window = globalThis
globalThis.document = new EventTarget()
// The clips are collected by Vite; the queue does not need them.
const bare = {
  name: 'no-clips',
  setup: (b) =>
    b.onLoad({ filter: /strike\/sound\.ts$/ }, async (a) => ({
      loader: 'ts',
      contents: (await readFile(a.path, 'utf8')).replace(/import\.meta\.glob\([^)]*\)/, '({})'),
    })),
}
const { outputFiles } = await build({
  entryPoints: ['src/strike/sound.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  plugins: [bare],
})
const { makeSound } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
const { lines } = await import('../src/strike/script.ts')

const listen = () => {
  const sound = makeSound(),
    heard = []
  sound.onSpeak = (line) => heard.push(line.id)
  return { sound, heard }
}
const settle = () => new Promise((r) => setTimeout(r, 20))

test('a missile warning breaks into a briefing, which is then said once more', async () => {
  const { sound, heard } = listen()
  let told = false
  void sound.say(lines.assess).then(() => (told = true))
  void sound.say(lines.weaponsFree)
  await settle()
  const warned = sound.say(lines.missile)
  await settle()
  assert.deepEqual(heard, ['assess', 'missile'])
  assert.equal(told, false, 'the briefing has not been heard yet')
  await warned
  await settle()
  assert.deepEqual(heard, ['assess', 'missile', 'assess'])
  // A second warning does not start the same briefing for ever.
  const again = sound.say(lines.missile)
  await settle()
  assert.equal(told, true)
  await again
  await settle()
  assert.deepEqual(heard, ['assess', 'missile', 'assess', 'missile', 'weaponsFree'])
  sound.dispose()
})

test('a calm warning waits for the line being spoken but goes before the rest', async () => {
  const { sound, heard } = listen()
  const first = sound.say(lines.weaponsFree)
  void sound.say(lines.assess)
  void sound.say(lines.minuteLeft)
  await settle()
  assert.deepEqual(heard, ['weaponsFree'])
  await first
  await settle()
  assert.deepEqual(heard, ['weaponsFree', 'minuteLeft'])
  sound.dispose()
})

test('hush drops everything, and speech works again afterwards', async () => {
  const { sound, heard } = listen()
  const all = [sound.say(lines.assess), sound.say(lines.weaponsFree)]
  await settle()
  sound.hush()
  await Promise.all(all)
  void sound.say(lines.missile)
  await settle()
  assert.deepEqual(heard, ['assess', 'missile'])
  sound.dispose()
})

test('a line waiting when paused keeps its caption and starts only after resume', async () => {
  const { sound, heard } = listen()
  sound.pause(true)
  void sound.say(lines.seaGuide)
  await settle()
  assert.deepEqual(heard, [])
  sound.pause(false)
  await settle()
  assert.deepEqual(heard, ['seaGuide'])
  sound.dispose()
})

test('changing assignment retires queued advice and preserves the current sentence and warning', async () => {
  const { sound, heard } = listen()
  let complete = false
  void sound.say(lines.loadDown).then(() => {
    complete = true
  })
  const wait = sound.say(lines.winchGuide)
  void sound.say(lines.minuteLeft)
  await settle()
  sound.discardPending('loadDown', 'winchGuide')
  await wait
  assert.equal(complete, false)
  assert.deepEqual(heard, ['loadDown'])
  await sound.say(lines.loadDown)
  await settle()
  assert.deepEqual(heard, ['loadDown', 'minuteLeft'])
  sound.dispose()
})
