// Run the actual GML with mock GameMaker functions.
// We only translate mod and exit to JavaScript. This tests logic, not the engine.
// Run with: node --test tests/mod/behaviour.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'src', 'obj_mod_debug');
const PLAYERS = ['obj_CH1_john', 'obj_CH2_john', 'obj_CH2P_john', 'obj_john', 'obj_survivalJohn'];
const F1 = 112, UP = 38, DOWN = 40, ENTER = 13, SPACE = 32, ESCAPE = 27, BACKSPACE = 8, LEFT = 37, RIGHT = 39;
const [W, A, S, D, X] = [...'WASDX'].map(letter => letter.charCodeAt(0));
const KEYS = [F1, UP, DOWN, ENTER, SPACE, ESCAPE, BACKSPACE, LEFT, RIGHT, W, A, S, D, X]; // The menu ignores X
const UP_KEYS = [UP, W], DOWN_KEYS = [DOWN, S], SELECT_KEYS = [ENTER, SPACE, D, RIGHT], BACK_KEYS = [ESCAPE, BACKSPACE, A, LEFT];

// Recreate the keyboard handling found in FAITH.exe.
// io_clear() wipes both the raw and per-frame state, so a repeat key message
// can look like a new press.
class Keyboard {
    constructor() { this.physical = new Set(); this.clears = 0; this.io_clear(); this.clears = 0; }
    io_clear() { this.raw = { down: new Set(), pressed: new Set(), released: new Set() }; this.seen = this.raw; this.clears++; }
    message(key) { if (!this.raw.down.has(key)) this.raw.pressed.add(key); this.raw.down.add(key); }
    press(key) { this.physical.add(key); this.message(key); }
    release(key) { this.physical.delete(key); this.raw.down.delete(key); this.raw.released.add(key); }
    latch() {
        const copy = s => new Set(s);
        this.seen = { down: copy(this.raw.down), pressed: copy(this.raw.pressed), released: copy(this.raw.released) };
        this.raw = { down: copy(this.raw.down), pressed: new Set(), released: new Set() };
    }
    visible() { return KEYS.filter(k => this.seen.down.has(k) || this.seen.pressed.has(k) || this.seen.released.has(k)); }
}

class Game {
    constructor() {
        this.kb = new Keyboard(); this.global = {}; this.controllers = []; this.calls = [];
        this.gui = [1920, 1080]; this.roomName = 'rm_TEST_ROOM';
        this.draw = { font: 7, color: 123, alpha: 0.5, halign: 1, valign: 2 };
        const game = this, kb = this.kb, draw = this.draw;
        const env = this.env = {
            global: this.global, obj_mod_debug: 'controller', noone: -4, room: 1, room_speed: 15,
            vk_f1: F1, vk_up: UP, vk_down: DOWN, vk_enter: ENTER, vk_space: SPACE,
            vk_escape: ESCAPE, vk_backspace: BACKSPACE, vk_left: LEFT, vk_right: RIGHT, ord: s => s.codePointAt(0),
            fnt_JP: 2, fa_left: 0, fa_top: 0, c_black: 0, c_maroon: 128, c_red: 255, c_lime: 65280, c_aqua: 16776960, c_yellow: 65535, c_white: 16777215, c_gray: 8421504,
            variable_global_exists: n => n in game.global,
            array_create: (size, value = 0) => new Array(size).fill(value),
            array_length: a => a.length, max: Math.max, min: Math.min, ceil: Math.ceil, round: Math.round, string: String,
            keyboard_check_direct: k => kb.physical.has(k),
            keyboard_check_pressed: k => kb.seen.pressed.has(k),
            keyboard_check_released: k => kb.seen.released.has(k),
            io_clear: () => kb.io_clear(),
            instance_find: (o, n) => o === 'controller' ? (game.controllers[n]?.id ?? -4) : (o.instance ?? -4),
            instance_exists: o => o.instance != null,
            instance_destroy: () => { game.controllers = game.controllers.filter(c => c !== game.current); },
            room_get_name: () => game.roomName, object_get_name: o => o,
            display_get_gui_width: () => game.gui[0], display_get_gui_height: () => game.gui[1], string_width: s => s.length * 27,
            draw_rectangle: (...a) => game.calls.push({ kind: 'rect', box: a.slice(0, 4), color: draw.color }),
            draw_text_transformed: (...a) => game.calls.push({ kind: 'text', x: a[0], y: a[1], text: a[2], scale: a[3], color: draw.color }),
        };
        for (const p of Object.keys(draw)) {
            env['draw_get_' + p] = () => draw[p];
            env['draw_set_' + p] = v => { draw[p] = v; };
        }
        // Mirror GML with (object): only write to a player if one exists.
        for (const name of PLAYERS) env[name] = {
            instance: null,
            get debugInvincible() { return this.instance?.debugInvincible; },
            set debugInvincible(v) { if (this.instance) this.instance.debugInvincible = v; },
        };
        this.events = {};
        for (const e of ['Create_0', 'Step_0', 'Step_1', 'Draw_64']) this.events[e] = this.compile(e);
    }
    compile(event) {
        const gml = fs.readFileSync(path.join(SRC, event + '.gml'), 'utf8');
        const locals = new Set([...gml.matchAll(/\bvar (\w+)/g)].map(m => m[1]));
        const code = gml.replace(/\bmod\b/g, '%').replace(/\bexit;/g, 'return;');
        const body = new Function('env', 'self', `with (env) { with (self) { ${code} } }`);
        return instance => {
            this.current = instance;
            body(this.env, new Proxy(instance, {
                // Catch reads of unset instance variables, like the real game.
                has: (t, k) => typeof k === 'string' && !locals.has(k) && !(k in this.env) && k !== 'undefined',
                get: (t, k) => { if (k === Symbol.unscopables) return undefined; if (!(k in t)) throw new ReferenceError(`${event}: ${String(k)} is not set`); return t[k]; },
            }));
        };
    }
    createController(id) { const c = { id, depth: 0 }; this.controllers.push(c); this.events.Create_0(c); return c; }
    createPlayer(name) { return this.env[name].instance = { debugInvincible: 0, x: 100.5, y: 200, object_index: name }; }
    // Return the input left for the game after Begin Step.
    frame(duringStep = () => {}) {
        for (const k of this.kb.physical) if (!this.kb.raw.pressed.has(k)) this.kb.message(k); // Simulate key repeat
        this.kb.latch();
        for (const c of [...this.controllers]) this.events.Step_1(c);
        const visible = this.kb.visible();
        duringStep();
        for (const c of [...this.controllers]) this.events.Step_0(c);
        return visible;
    }
    render() { this.calls = []; this.events.Draw_64(this.c); return this.calls; }
    hold(keys, frames) { for (const k of keys) this.kb.press(k); return Array.from({ length: frames }, () => this.frame()).flat(); }
    release(keys) { for (const k of keys) this.kb.release(k); return [this.frame(), this.frame()].flat(); }
    // Press the given keys together for one frame, then release them.
    tap(...keys) { return [...this.hold(keys, 1), ...this.release(keys)]; }
}
const start = () => { const g = new Game(); g.c = g.createController(1); return g; };

test('menu and God Mode are off by default, and the keyboard is left alone', () => {
    const g = start(), john = g.createPlayer('obj_john');
    assert.deepStrictEqual(g.tap(LEFT), [LEFT, LEFT]);
    assert.ok(!g.c.menu_open && !g.global.mod_god_mode && !john.debugInvincible);
    assert.strictEqual(g.kb.clears, 0);
    g.events.Draw_64(g.c);
    assert.strictEqual(g.calls.length, 0);
});

test('holding F1 toggles once, in both directions', () => {
    const g = start();
    for (const open of [true, false]) {
        g.kb.press(F1);
        for (let i = 0; i < 30; i++) { assert.deepStrictEqual(g.frame(), []); assert.strictEqual(g.c.menu_open, open); }
        g.kb.release(F1);
        for (let i = 0; i < 3; i++) assert.deepStrictEqual(g.frame(), []);
        assert.strictEqual(g.c.menu_open, open);
    }
});

test('a tap shorter than one frame still counts', () => {
    const g = start();
    g.kb.press(F1); g.kb.release(F1); g.frame();
    assert.ok(g.c.menu_open);
});

test('the game sees no key while the menu is used, or from the key that closes it', () => {
    const g = start();
    const seen = [F1, DOWN, UP, UP, DOWN, ENTER, X, SPACE, DOWN, ENTER, X, ENTER, DOWN].flatMap(k => g.tap(k));
    assert.ok(g.c.menu_open && g.c.menu_index === 2);
    g.kb.press(ENTER);
    for (let i = 0; i < 20; i++) seen.push(...g.frame());
    assert.ok(!g.c.menu_open);
    g.kb.release(ENTER);
    seen.push(...g.frame(), ...g.frame());
    assert.deepStrictEqual(seen, []);
    assert.deepStrictEqual(g.tap(ENTER), [ENTER, ENTER], 'the next press reaches the game');
});

test('selection wraps and a held arrow moves one row', () => {
    const g = start(); g.tap(F1);
    g.tap(UP); assert.strictEqual(g.c.menu_index, 2);
    g.tap(DOWN); assert.strictEqual(g.c.menu_index, 0);
    g.kb.press(DOWN); for (let i = 0; i < 10; i++) g.frame();
    assert.strictEqual(g.c.menu_index, 1);
});

test('Game Info opens once per press, goes back, and F1 always reopens the main menu', () => {
    const g = start(); g.tap(F1); g.tap(DOWN);
    g.kb.press(ENTER); for (let i = 0; i < 20; i++) g.frame();
    assert.ok(g.c.info_open, 'holding Enter must not press BACK');
    g.kb.release(ENTER); g.frame();
    g.tap(UP); g.tap(DOWN); assert.strictEqual(g.c.menu_index, 0);
    g.tap(SPACE);
    assert.ok(g.c.menu_open && !g.c.info_open && g.c.menu_index === 1);
    g.tap(ENTER); g.tap(F1); assert.ok(!g.c.menu_open);
    g.tap(F1); assert.ok(g.c.menu_open && !g.c.info_open && g.c.menu_index === 0);
    assert.ok(!g.global.mod_god_mode);
});

// Open the menu with the cross on the given row, and Game Info if asked.
const openMenu = (row = 0, info = false) => {
    const g = start(); g.tap(F1);
    for (let i = 0; i < row; i++) g.tap(DOWN);
    if (info) g.tap(ENTER);
    assert.ok(g.c.menu_open && g.c.info_open === info);
    return g;
};
const state = g => [g.c.menu_open, g.c.info_open, g.c.menu_index, g.c.menu_items.length];

test('every navigation key moves one row, wraps, and moves once when held', () => {
    for (const [keys, rows] of [[UP_KEYS, [2, 1, 0]], [DOWN_KEYS, [1, 2, 0]]]) for (const key of keys) {
        const g = openMenu();
        for (const row of rows) { g.tap(key); assert.strictEqual(g.c.menu_index, row, `key ${key}`); }
        g.hold([key], 20); assert.strictEqual(g.c.menu_index, rows[0], `held ${key}`);
    }
});

test('every select key works on every row and acts once when held', () => {
    for (const key of SELECT_KEYS) {
        let g = openMenu(0); g.hold([key], 20); assert.strictEqual(g.global.mod_god_mode, true, `key ${key}`);
        g.release([key]); g.tap(key); assert.strictEqual(g.global.mod_god_mode, false);
        g = openMenu(1); g.hold([key], 20); assert.deepStrictEqual(state(g), [true, true, 0, 1], 'Game Info stays open');
        g.release([key]); g.tap(key); assert.deepStrictEqual(state(g), [true, false, 1, 3], 'BACK');
        g = openMenu(2); g.tap(key); assert.ok(!g.c.menu_open, 'CLOSE');
    }
});

test('every back key leaves Game Info first, then closes the main menu', () => {
    for (const key of BACK_KEYS) {
        const g = openMenu(1, true);
        g.hold([key], 20); assert.deepStrictEqual(state(g), [true, false, 1, 3], `held ${key} goes back one level`);
        g.release([key]); g.hold([key], 20); assert.ok(!g.c.menu_open, `key ${key} closes`);
        g.release([key]); g.tap(key); assert.ok(!g.c.menu_open, 'back never opens the menu');
        g.tap(F1); assert.deepStrictEqual(state(g), [true, false, 0, 3]);
        assert.ok(!g.global.mod_god_mode);
    }
});

test('alternative keys pressed together count as one press', () => {
    let g = openMenu(); g.tap(...DOWN_KEYS); assert.strictEqual(g.c.menu_index, 1);
    g.tap(...UP_KEYS); assert.strictEqual(g.c.menu_index, 0);
    g.tap(...UP_KEYS, ...DOWN_KEYS); assert.strictEqual(g.c.menu_index, 0, 'opposite keys cancel out');
    g.tap(...SELECT_KEYS); assert.ok(g.global.mod_god_mode);
    g = openMenu(1, true); g.tap(...BACK_KEYS); assert.deepStrictEqual(state(g), [true, false, 1, 3]);
    g.tap(...BACK_KEYS); assert.ok(!g.c.menu_open);
});

test('Left matches A and Right matches D, alone, together and held', () => {
    for (const keys of [[A], [LEFT], [A, LEFT]]) {
        const g = openMenu(1, true), seen = g.hold(keys, 20);
        assert.deepStrictEqual(state(g), [true, false, 1, 3], `back with ${keys}`);
        assert.deepStrictEqual([...seen, ...g.release(keys), ...g.hold(keys, 20), ...g.release(keys)], []);
        assert.ok(!g.c.menu_open);
    }
    for (const keys of [[D], [RIGHT], [D, RIGHT]]) {
        const g = openMenu(1), seen = g.hold(keys, 20);
        assert.deepStrictEqual(state(g), [true, true, 0, 1], `select with ${keys}`);
        assert.deepStrictEqual([...seen, ...g.release(keys)], []);
    }
    const g = openMenu(); g.tap(LEFT, RIGHT); assert.ok(!g.c.menu_open && !g.global.mod_god_mode, 'back wins');
});

test('back wins over select, and F1 wins over everything', () => {
    let g = openMenu(); g.tap(A, D); assert.ok(!g.c.menu_open && !g.global.mod_god_mode);
    g = openMenu(1, true); g.tap(ESCAPE, ENTER); assert.deepStrictEqual(state(g), [true, false, 1, 3]);
    g = openMenu(); g.tap(F1, ENTER, S, A); assert.ok(!g.c.menu_open && !g.global.mod_god_mode);
});

test('holding one key does not block or repeat its alternative', () => {
    const g = openMenu();
    g.hold([S], 5); g.tap(DOWN); assert.strictEqual(g.c.menu_index, 2);
    g.frame(); g.release([S]); assert.strictEqual(g.c.menu_index, 2);
});

test('the new keys reach the game untouched while the menu is closed', () => {
    const g = start();
    for (const key of [W, A, S, D, LEFT, RIGHT, ESCAPE, BACKSPACE]) assert.deepStrictEqual(g.tap(key), [key, key]);
    assert.ok(!g.c.menu_open && g.kb.clears === 0);
});

test('no menu key leaks into the game while the menu is open', () => {
    for (const key of KEYS) for (const info of [false, true]) {
        const g = openMenu(1, info);
        assert.deepStrictEqual([...g.hold([key], 20), ...g.release([key])], [], `key ${key} info=${info}`);
    }
});

test('a key that closes the menu stays hidden until it is released', () => {
    for (const [row, keys] of [[0, [F1]], [0, BACK_KEYS], [2, SELECT_KEYS]]) for (const key of keys) {
        const g = openMenu(row);
        const seen = g.hold([key], 20); assert.ok(!g.c.menu_open);
        assert.deepStrictEqual([...seen, ...g.release([key])], [], `key ${key}`);
        assert.deepStrictEqual(g.tap(key === F1 ? LEFT : key), key === F1 ? [LEFT, LEFT] : [key, key], 'the next press reaches the game');
    }
});

test('a tap shorter than one frame closes the menu without leaking', () => {
    for (const key of BACK_KEYS) {
        const g = openMenu(); g.kb.press(key); g.kb.release(key);
        assert.deepStrictEqual([g.frame(), g.frame()].flat(), []); assert.ok(!g.c.menu_open);
    }
});

test('a movement key held while the menu opens and closes does not move the cross', () => {
    const g = start();
    assert.deepStrictEqual(g.hold([W], 2), [W, W]);
    assert.deepStrictEqual(g.tap(F1), []); assert.strictEqual(g.c.menu_index, 0);
    assert.deepStrictEqual([...g.tap(ESCAPE), ...g.hold([], 10)], [], 'hidden until W is released too');
    assert.ok(!g.c.menu_open);
    assert.deepStrictEqual(g.release([W]), []); assert.deepStrictEqual(g.tap(W), [W, W]);
});

test('God Mode covers every player type and turns off again', () => {
    for (const name of PLAYERS) {
        const g = start(), john = g.createPlayer(name);
        g.tap(F1); g.tap(ENTER); assert.ok(john.debugInvincible, name);
        g.tap(SPACE); assert.ok(!john.debugInvincible, name);
    }
});

test('a recreated player is protected before collisions in the same frame', () => {
    const g = start(); g.tap(F1); g.tap(ENTER);
    let john;
    g.frame(() => { john = g.createPlayer('obj_CH2_john'); });
    assert.ok(john.debugInvincible);
});

test('God Mode survives a new controller, and duplicates remove themselves', () => {
    const g = start(); g.tap(F1); g.tap(ENTER);
    g.createController(2); g.frame();
    assert.strictEqual(g.controllers.length, 1);
    g.controllers = []; const fresh = g.createController(3), john = g.createPlayer('obj_john'); g.frame();
    assert.ok(john.debugInvincible && !fresh.menu_open);
});

// Test the menu at different resolutions, with and without side artwork.
const SIZES = [[1920, 1080], [3840, 2160], [1280, 720], [1366, 768], [1296, 1080]];
const LONGEST_ROOM = 'rm_surv33_stairs2mirrorDemonII'; // Longest room name found

test('both menus stay inside the play area and restore the draw settings', () => {
    for (const gui of SIZES) for (const info of [false, true]) {
        const g = start(); g.gui = gui; g.roomName = LONGEST_ROOM; g.createPlayer('obj_survivalJohn');
        g.tap(F1); if (info) { g.tap(DOWN); g.tap(ENTER); }
        const before = { ...g.draw }, calls = g.render(), name = `${gui} info=${info}`;
        assert.deepStrictEqual(g.draw, before);
        const play = Math.min(gui[0], gui[1] * 1.2), edge = (gui[0] - play) / 2;
        const [left, top, right, bottom] = calls[0].box;
        assert.ok(left >= edge && right <= edge + play && top >= 0 && bottom <= gui[1], name);
        for (const c of calls.slice(1)) {
            const box = c.kind === 'rect' ? c.box : [c.x, c.y, c.x + c.text.length * 27 * c.scale, c.y + 54 * c.scale];
            assert.ok(box[0] > left && box[1] > top && box[2] < right && box[3] < bottom, `${name} ${c.text}`);
            if (c.kind === 'rect') assert.ok(box.every(Number.isInteger), name);
        }
        // Check the spacing between text rows.
        const rows = [...new Set(calls.filter(c => c.kind === 'text').map(c => c.y))].sort((a, b) => a - b);
        for (let i = 1; i < rows.length; i++) assert.ok(rows[i] - rows[i - 1] >= 54 * 0.75 * gui[1] / 1080 - 1, name);
    }
});

test('the yellow cross marks the selected row in every menu', () => {
    for (const gui of SIZES) {
        const g = start(); g.gui = gui; g.tap(F1);
        const expect = label => {
            const calls = g.render(), cross = calls.filter(c => c.color === 65535), row = calls.find(c => c.text === label);
            assert.strictEqual(cross.length, 2, 'one upright and one arm');
            const [u, a] = cross.map(c => c.box), block = u[2] - u[0] + 1;
            assert.deepStrictEqual([u[3] - u[1] + 1, a[2] - a[0] + 1, a[3] - a[1] + 1], [block * 7, block * 5, block]);
            assert.ok(u[0] - a[0] === block * 2 && a[1] - u[1] === block * 2, 'arm is centred and in the upper part');
            assert.ok(Math.abs((u[1] + u[3] + 1) / 2 - (row.y + 27 * row.scale)) <= 1, `aligned with ${label}`);
            assert.ok(a[2] < row.x, 'does not touch the label');
        };
        for (const label of ['GOD MODE', 'GAME INFO', 'CLOSE']) { expect(label); g.tap(DOWN); }
        g.tap(DOWN); g.tap(ENTER); expect('BACK');
    }
});

test('each menu shows its own content with white labels and coloured values', () => {
    const g = start(), color = text => g.render().find(c => c.text === text)?.color;
    g.tap(F1);
    assert.strictEqual(color('OFF'), 255); g.tap(ENTER); assert.strictEqual(color('ON'), 65280);
    assert.strictEqual(color('GOD MODE'), 16777215); assert.strictEqual(color('ROOM'), undefined);
    g.tap(DOWN); g.tap(ENTER);
    assert.strictEqual(g.render().filter(c => c.text === 'NONE').length, 2);
    g.createPlayer('obj_john');
    for (const value of ['rm_TEST_ROOM', 'obj_john', '100.5, 200', '15 FPS']) assert.strictEqual(color(value), 16776960, value);
    assert.strictEqual(color('ROOM'), 16777215); assert.strictEqual(color('GOD MODE'), undefined);
    g.frame(); assert.strictEqual(g.c.depth, -1000000);
});
