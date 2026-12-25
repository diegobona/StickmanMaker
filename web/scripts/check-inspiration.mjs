import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { films } from '../src/stickman/films.ts'

const expected = [
  {
    id: 'gym', slug: 'first-day-at-the-gym', seconds: 30, ratio: '16:9', cover: [960, 540],
    prompt: 'A gym newbie pretends to be an expert, misuses every machine, and gets effortlessly outperformed by a grandma.',
  },
  {
    id: 'futurecafe', slug: 'me-vs-future-me', seconds: 60, ratio: '9:16', cover: [960, 1706],
    prompt: 'I meet my future self in a café. I eagerly ask about my future, but he only came to tell me to sleep earlier tonight. Funny dialogue with a heartfelt ending.',
  },
  {
    id: 'cat', slug: 'your-cat-interrogates-you', seconds: 30, ratio: '9:16', cover: [960, 1706],
    prompt: 'POV: You come home at 2 AM. Your cat interrogates you like a detective about your late return and the smell of another cat.',
  },
  {
    id: 'futuretexts', slug: 'texts-from-my-future-self', seconds: 180, ratio: '16:9', cover: [960, 540],
    prompt: 'Tell a first-person mystery story. Every night, I receive texts from my future self. At first, they remind me to bring an umbrella or avoid traffic. Then they start warning me against meeting certain people. One night, I receive a chilling message: “Whatever happens, do not text your past self tonight.” Build suspense through narration, dialogue, and inner thoughts, ending with a surprising yet logical twist.',
  },
]
assert.equal(films.length, 8)
assert.equal(new Set(films.map(film => film.id)).size, films.length)
assert.equal(new Set(films.map(film => film.slug)).size, films.length)
assert.equal(films.filter(film => film.cover.width > film.cover.height).length, 3)
assert.equal(films.filter(film => film.cover.width < film.cover.height).length, 5)
for (const wanted of expected) {
  const film = films.find(item => item.id === wanted.id)
  assert.ok(film, wanted.id)
  assert.equal(film.slug, wanted.slug)
  assert.equal(film.seconds, wanted.seconds)
  assert.equal(film.ratio, wanted.ratio)
  assert.deepEqual([film.cover.width, film.cover.height], wanted.cover)
  assert.equal(film.prompt.en, wanted.prompt)
  assert.ok(film.prompt.zh.length > 20 && film.summary.en.length > 40 && film.summary.zh.length > 20)
  for (const ext of ['mp4', 'webp']) {
    const path = new URL('../public/inspiration/' + film.id + '.' + ext, import.meta.url)
    assert.ok(existsSync(path), film.id + '.' + ext)
    assert.ok(statSync(path).size > 5000, film.id + '.' + ext)
  }
}
console.log('Inspiration: 8 films, exact prompts, aspect groups and local media OK')
