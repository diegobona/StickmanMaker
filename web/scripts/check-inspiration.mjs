import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { films, watchFilms } from '../src/stickman/films.ts'

const expected = [
  {
    id: 'rome', slug: 'why-the-roman-empire-fell', seconds: 153, ratio: '16:9', cover: [960, 540],
    prompt: 'Why did the mighty Roman Empire fall? Create an engaging historical explainer using expressive stick figures, animated maps, and cinematic transitions. Open with Rome at the height of its power, then explore political instability, economic decline, military overextension, and barbarian invasions. Show how these problems gradually weakened the Western Roman Empire, leading to its collapse in 476 AD. Briefly explain why the Eastern Roman Empire survived. Use historically accurate details, engaging English narration, and a powerful ending about why even the greatest empires can fall.',
  },
  {
    id: 'spotlight', slug: 'the-spotlight-effect', seconds: 58, ratio: '9:16', cover: [720, 1280],
    prompt: 'Explain the spotlight effect through a funny cafeteria mishap. Alex spills coffee on his white shirt and imagines a spotlight on him as everyone judges him. Cut to what the other students are actually thinking about, from a chemistry exam to pizza toppings. End with Alex smiling as the spotlight switches off. Use expressive stick figures and warm English narration.',
  },
  {
    id: 'carrier', slug: 'why-aircraft-carriers-rarely-sail-alone', seconds: 90, ratio: '16:9', cover: [960, 540],
    prompt: 'Why do aircraft carriers rarely sail alone? Open with a puzzled stick figure captain scanning an empty ocean. Introduce the destroyers, submarine and supply ship one by one. Use simple diagrams and a little humor to explain each role. End with the whole group sailing into the sunset.',
  },
  {
    id: 'runaway-hat', slug: 'the-runaway-hat', seconds: 30, ratio: '9:16', cover: [720, 1280],
    prompt: 'A gust of wind blows a red cap off a stick figure’s head. He desperately chases it through a park, vaults over a bench, ducks under a tree branch, and makes a dramatic slow-motion dive. He misses and lands face down in the grass. A moment later, the cap gently floats back onto his head. Still lying face down, he gives a thumbs-up.\n\nExaggerated physical comedy, expressive reactions, and a funny ending. No dialogue, no narration, no subtitles.',
  },
  {
    id: 'gym-vertical', slug: 'first-day-at-the-gym', seconds: 30, ratio: '9:16', cover: [720, 1280],
    prompt: 'A gym newbie pretends to be an expert, misuses every machine, and gets effortlessly outperformed by a grandma.',
  },
  {
    id: 'futurecafe', slug: 'me-vs-future-me', seconds: 60, ratio: '9:16', cover: [960, 1706],
    prompt: 'I meet my future self in a café. I eagerly ask about my future, but he only came to tell me to sleep earlier tonight. Funny dialogue with a heartfelt ending.',
  },
  {
    id: 'truce', slug: 'the-christmas-truce-of-1914', seconds: 180, ratio: '16:9', cover: [960, 540],
    prompt: 'Tell the story of the 1914 Christmas Truce through two fictional soldiers, Wilhelm, a German teacher, and Arthur, a British farmhand. Open on the Western Front on Christmas Eve. A carol crosses the trenches. Follow the soldiers into no man’s land as they share a photograph, a carved wooden horse and a game of football. End at dawn with a promise neither knows how to keep. Use restrained narration, brief dialogue and quiet pauses.',
  },
  {
    id: 'futuretexts', slug: 'texts-from-my-future-self', seconds: 180, ratio: '16:9', cover: [960, 540],
    prompt: 'Tell a first-person mystery story. Every night, I receive texts from my future self. At first, they remind me to bring an umbrella or avoid traffic. Then they start warning me against meeting certain people. One night, I receive a chilling message: “Whatever happens, do not text your past self tonight.” Build suspense through narration, dialogue, and inner thoughts, ending with a surprising yet logical twist.',
  },
]
assert.equal(films.length, 12)
assert.equal(new Set(films.map(film => film.id)).size, films.length)
assert.equal(new Set(films.map(film => film.slug)).size, films.length)
assert.deepEqual(films.filter(f => f.cover.width > f.cover.height).map(f => f.id), ['truce', 'twogirl', 'futuretexts', 'carrier', 'rome'])
assert.deepEqual(films.find(f => f.id === 'carrier').genre, { zh: '军事解说', en: 'Military explainer' })
assert.deepEqual(films.filter(f => f.cover.width < f.cover.height).map(f => f.id), ['yunshi', 'facebook', 'btc', 'futurecafe', 'gym-vertical', 'runaway-hat', 'spotlight'])
assert.equal(films.find(f => f.id === 'runaway-hat').noDialogue, true)
assert.ok(watchFilms.some(f => f.slug === 'your-cat-interrogates-you' && f.id === 'cat'))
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
console.log('Inspiration: %d films, exact prompts, aspect groups and local media OK', films.length)
