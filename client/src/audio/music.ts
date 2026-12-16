import type Phaser from 'phaser';
import { settings } from '../settings.ts';

/**
 * Background music: one looping track at a time, crossfaded when the scene asks for another.
 * Tracks are picks from the Ninja Adventure pack (CC0, `assets/ninja/Audio/Music`, Ogg Vorbis: it
 * loops without a gap). Each is fetched the first time it is wanted, so the game starts without
 * waiting for 14 MB of music; a browser that can't play Ogg simply stays silent.
 */
export const TRACKS = ['title', 'hub', 'watch', 'road1', 'road2', 'road3', 'rift', 'battle', 'boss', 'won', 'lost'] as const;
export type Track = (typeof TRACKS)[number];

const key = (track: Track) => `music-${track}`;
const path = (track: Track) => `assets/ninja/Audio/Music/${track}.ogg`;
/** Music sits under the effects. */
const LEVEL = 0.5;
const FADE_MS = 700;
const STEP_MS = 50;

interface Voice {
  track: Track;
  sound: Phaser.Sound.BaseSound & { volume: number };
  /** 0..1, towards `target`. */
  gain: number;
  target: number;
}

let voices: Voice[] = [];
/** The track asked for last (also while it is still loading or the audio is locked). */
let wanted: Track | null = null;
let timer: number | null = null;

const level = () => (settings().sound ? settings().music * LEVEL : 0);

/** Music sounds playing right now (the effects' voice cap doesn't count them). */
export function musicVoices(): number {
  return voices.length;
}

function step(): void {
  const delta = STEP_MS / FADE_MS;
  for (const v of voices) {
    v.gain = v.gain < v.target ? Math.min(v.target, v.gain + delta) : Math.max(v.target, v.gain - delta);
    v.sound.volume = v.gain * level();
    if (v.gain <= 0 && v.target <= 0) v.sound.destroy();
  }
  voices = voices.filter((v) => v.gain > 0 || v.target > 0);
  if (voices.every((v) => v.gain === v.target) && timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
}

function fade(): void {
  if (timer === null) timer = window.setInterval(step, STEP_MS);
}

function start(scene: Phaser.Scene, track: Track): void {
  // Asked for something else while this one loaded.
  if (wanted !== track || voices.some((v) => v.track === track && v.target > 0)) return;
  for (const v of voices) v.target = 0;
  const sound = scene.sound.add(key(track), { loop: true, volume: 0 }) as Voice['sound'];
  sound.play();
  voices.push({ track, sound, gain: 0, target: 1 });
  fade();
}

/** Plays `track` from now on (null: silence). Asking for the track that already plays changes nothing. */
export function music(scene: Phaser.Scene, track: Track | null): void {
  if (wanted === track) return;
  wanted = track;
  if (!track) {
    for (const v of voices) v.target = 0;
    return fade();
  }
  const begin = () => {
    // Browsers keep audio locked until the first click or key: start then.
    if (scene.sound.locked) scene.sound.once('unlocked', () => start(scene, track));
    else start(scene, track);
  };
  if (scene.cache.audio.exists(key(track))) return begin();
  scene.load.audio(key(track), path(track));
  scene.load.once(`filecomplete-audio-${key(track)}`, begin);
  scene.load.start();
}

/** After a change of the sound settings: the playing track follows at once. */
export function refreshMusic(): void {
  for (const v of voices) v.sound.volume = v.gain * level();
}
