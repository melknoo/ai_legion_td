/**
 * Controller support: gamepad buttons become the keys the game already listens to, so every
 * screen that works with the keyboard works with a controller (and a Steam Deck) too.
 *
 * Menus: d-pad or left stick = arrows, A = Enter, B = Esc, X = S (skip / leave), Y = Delete.
 * Battle: d-pad or left stick moves a cursor over the build grid (the number pad's 4/6/8/2 do the
 * same), A acts on its tile (5), LB/RB step through the command card (Page Up/Down), LT/RT change
 * its tab, X upgrades, Y sells, B cancels, Start pauses, Back is ready / start the wave, the right
 * stick scrolls the map and R3 jumps home.
 */
type Context = 'menu' | 'battle';

interface VirtualKey {
  key: string;
  code: string;
  keyCode: number;
}

const K = {
  // Placeholder for buttons without a meaning in the current context (never sent).
  none: { key: '', code: '', keyCode: 0 },
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  enter: { key: 'Enter', code: 'Enter', keyCode: 13 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  space: { key: ' ', code: 'Space', keyCode: 32 },
  del: { key: 'Delete', code: 'Delete', keyCode: 46 },
  pageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  pageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  s: { key: 's', code: 'KeyS', keyCode: 83 },
  u: { key: 'u', code: 'KeyU', keyCode: 85 },
  l: { key: 'l', code: 'KeyL', keyCode: 76 },
  p: { key: 'p', code: 'KeyP', keyCode: 80 },
  comma: { key: ',', code: 'Comma', keyCode: 188 },
  period: { key: '.', code: 'Period', keyCode: 190 },
  pad2: { key: '2', code: 'Numpad2', keyCode: 98 },
  pad4: { key: '4', code: 'Numpad4', keyCode: 100 },
  pad5: { key: '5', code: 'Numpad5', keyCode: 101 },
  pad6: { key: '6', code: 'Numpad6', keyCode: 102 },
  pad8: { key: '8', code: 'Numpad8', keyCode: 104 },
} as const satisfies Record<string, VirtualKey>;
type KeyName = keyof typeof K;

/** Standard gamepad layout: button index → key, per context. Directions come from d-pad and sticks. */
const BUTTONS: Record<Context, Partial<Record<number, KeyName>>> = {
  menu: { 0: 'enter', 1: 'esc', 2: 's', 3: 'del', 9: 'enter' },
  battle: { 0: 'pad5', 1: 'esc', 2: 'u', 3: 'del', 4: 'pageUp', 5: 'pageDown', 6: 'comma', 7: 'period', 8: 'l', 9: 'p', 11: 'space' },
};
const DIRECTIONS: Record<Context, Record<'up' | 'down' | 'left' | 'right', KeyName>> = {
  menu: { up: 'up', down: 'down', left: 'left', right: 'right' },
  battle: { up: 'pad8', down: 'pad2', left: 'pad4', right: 'pad6' },
};
/** Held directions repeat, like a held key. */
const REPEATS = new Set<KeyName>(['up', 'down', 'left', 'right', 'pad2', 'pad4', 'pad6', 'pad8']);
const STICK = 0.55;
const FIRST_REPEAT_MS = 320;
const REPEAT_MS = 120;

let context: Context = 'menu';
/** Keys held by the controller, with the time of their next repeat. */
const held = new Map<KeyName, number>();
/** Buttons and directions down right now (`b0`, `up` ...). */
let down = new Set<string>();
/**
 * Inputs that were down when the context changed: they count again once released. Without this
 * the button that opened a menu would at once press something in it (Start pauses, and Start is
 * also Enter in the pause menu).
 */
const stale = new Set<string>();
let used = false;

/** Scenes say what the controller steers: menus, or the battlefield with its grid cursor. */
export function padContext(next: Context): void {
  if (next === context) return;
  release();
  for (const input of down) stale.add(input);
  context = next;
}

/** True once a controller was used: screens may then show its buttons instead of keys. */
export function padUsed(): boolean {
  return used;
}

function send(type: 'keydown' | 'keyup', name: KeyName): void {
  const k = K[name];
  // keyCode is what Phaser's keyboard reads; it is legacy but still part of the init dictionary.
  window.dispatchEvent(new KeyboardEvent(type, { key: k.key, code: k.code, keyCode: k.keyCode, which: k.keyCode, bubbles: true } as KeyboardEventInit));
}

function release(): void {
  for (const name of held.keys()) send('keyup', name);
  held.clear();
}

/** What is pressed on the pad, by input, with the key each means in the current context. */
function inputs(pad: Gamepad): Map<string, KeyName> {
  const keys = new Map<string, KeyName>();
  const pressed = (i: number) => !!pad.buttons[i]?.pressed;
  const [x = 0, y = 0, , ry = 0] = pad.axes;
  const dir = DIRECTIONS[context];
  if (pressed(12) || y < -STICK) keys.set('up', dir.up);
  if (pressed(13) || y > STICK) keys.set('down', dir.down);
  if (pressed(14) || x < -STICK) keys.set('left', dir.left);
  if (pressed(15) || x > STICK) keys.set('right', dir.right);
  // Battle: the right stick scrolls the map as the arrow keys do.
  if (ry < -STICK) keys.set('rup', 'up');
  if (ry > STICK) keys.set('rdown', 'down');
  for (let i = 0; i < pad.buttons.length; i++) {
    if (!pressed(i) || (i >= 12 && i <= 15)) continue;
    // A button without a meaning here is still tracked, so it can go stale with the others.
    keys.set(`b${i}`, BUTTONS[context][i] ?? 'none');
  }
  return keys;
}

function poll(): void {
  // The first connected pad steers; a page without focus leaves the keys alone.
  const pad = document.hasFocus() ? [...navigator.getGamepads()].find((p) => p?.connected) : null;
  if (!pad) {
    down = new Set();
    stale.clear();
    return void (held.size && release());
  }
  const now = performance.now();
  const pressed = inputs(pad);
  down = new Set(pressed.keys());
  for (const input of [...stale]) if (!down.has(input)) stale.delete(input);
  const keys = new Set<KeyName>();
  for (const [input, name] of pressed) if (name !== 'none' && !stale.has(input) && !(context === 'menu' && input.startsWith('r'))) keys.add(name);
  for (const name of [...held.keys()]) {
    if (keys.has(name)) continue;
    held.delete(name);
    send('keyup', name);
  }
  for (const name of keys) {
    const next = held.get(name);
    if (next === undefined) {
      used = true;
      held.set(name, now + FIRST_REPEAT_MS);
      send('keydown', name);
    } else if (REPEATS.has(name) && now >= next) {
      held.set(name, now + REPEAT_MS);
      send('keydown', name);
    }
  }
}

/** Starts listening for controllers (once, at start). */
export function installGamepad(): void {
  if (typeof navigator.getGamepads !== 'function') return;
  // A timer, not animation frames: it also runs with `?timeout`, where frames come from a timer too.
  window.setInterval(poll, 16);
}
