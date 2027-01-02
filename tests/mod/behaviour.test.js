// Run the actual GML with mock GameMaker functions.
// We only translate mod, exit and with (all) to JavaScript. This tests logic, not
// the engine.
// Run with: node --test tests/mod/behaviour.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'src', 'obj_mod_debug');
const GATE = path.join(__dirname, '..', '..', 'src', 'scripts', 'mod_gamepad_gate.gml');
const FREEZE = path.join(__dirname, '..', '..', 'src', 'scripts', 'mod_freeze.gml');
const PICTURE = path.join(__dirname, '..', '..', 'src', 'scripts', 'mod_picture.gml');
const PLAYERS = ['obj_CH1_john', 'obj_CH2_john', 'obj_CH2P_john', 'obj_john', 'obj_survivalJohn'];
const F1 = 112, UP = 38, DOWN = 40, ENTER = 13, SPACE = 32, ESCAPE = 27, BACKSPACE = 8, LEFT = 37, RIGHT = 39;
const [W, A, S, D, X] = [...'WASDX'].map(letter => letter.charCodeAt(0));
const KEYS = [F1, UP, DOWN, ENTER, SPACE, ESCAPE, BACKSPACE, LEFT, RIGHT, W, A, S, D, X]; // The menu ignores X
const UP_KEYS = [UP, W], DOWN_KEYS = [DOWN, S], SELECT_KEYS = [ENTER, SPACE, D, RIGHT], BACK_KEYS = [ESCAPE, BACKSPACE, A, LEFT];

const GATED = ['gamepad_button_check', 'gamepad_button_check_pressed', 'gamepad_button_check_released', 'gamepad_axis_value', 'gamepad_hat_value'];

// Real values: 32769-32771, 32778 and 32781-32786 are the numbers in the game's own code.
const GP = { gp_face1: 32769, gp_face2: 32770, gp_face3: 32771, gp_start: 32778, gp_stickl: 32779, gp_stickr: 32780, gp_padu: 32781, gp_padd: 32782, gp_padl: 32783, gp_padr: 32784, gp_axislh: 32785, gp_axislv: 32786 };

// Every button that FAITH reads.
const PAD_BUTTONS = [GP.gp_face1, GP.gp_face2, GP.gp_face3, GP.gp_start, GP.gp_padu, GP.gp_padd, GP.gp_padl, GP.gp_padr];

// Objects that keep running during a freeze. Only the effects have a parent.
const KEPT = ['obj_debugBoi', 'obj_scanlines', 'obj_scanlinesWhite', 'obj_MOCK_customBG'];
const PARENTS = { obj_chromAb: 'obj_SCREENEFFECT', obj_virtualboi: 'obj_SCREENEFFECT', obj_SURV_peekaboo1: 'obj_SURV_nme' };

// Recreate the keyboard handling found in FAITH.exe.
// io_clear() wipes both the raw and per-frame state, so a repeat key message
// can look like a new press.
class Keyboard {
    constructor() { this.physical = new Set(); this.clears = 0; this.io_clear(); this.clears = 0; }
    io_clear() { this.raw = { down: new Set(), pressed: new Set(), released: new Set() }; this.seen = this.raw; this.clears++; }
    // keyboard_clear() forgets one key, in both states.
    clear(key) { for (const state of [this.raw, this.seen]) for (const set of Object.values(state)) set.delete(key); }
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
        this.pads = {}; this.time = 0; this.global.GPSLOT = -1;
        this.instances = []; this.nextId = 100000; this.changes = []; this.rumble = [];
        // The manual says activation changes wait for the end of the event, but
        // GameMaker's HTML5 source makes them at once. The tests can use either.
        this.deferred = false;
        // Surfaces and buffers hold a description of the picture instead of pixels.
        this.surfaces = new Map(); this.buffers = new Map(); this.nextSurface = 0; this.nextBuffer = 0;
        this.target = null; this.blend = true; this.layers = []; this.screen = null; this.ticks = 0;
        this.gui = [1920, 1080]; this.roomName = 'rm_TEST_ROOM';
        this.draw = { font: 7, color: 123, alpha: 0.5, halign: 1, valign: 2 };
        const game = this, kb = this.kb, draw = this.draw;
        const env = this.env = {
            global: this.global, obj_mod_debug: 'controller', obj_SCREENEFFECT: 'obj_SCREENEFFECT', obj_CH2_chromAb: 'obj_CH2_chromAb', rm_CH2P_faith2Title: 603, noone: -4, room: 1, room_speed: 15,
            vk_f1: F1, vk_up: UP, vk_down: DOWN, vk_enter: ENTER, vk_space: SPACE,
            vk_escape: ESCAPE, vk_backspace: BACKSPACE, vk_left: LEFT, vk_right: RIGHT, ord: s => s.codePointAt(0),
            fnt_JP: 2, fa_left: 0, fa_top: 0, c_black: 0, c_maroon: 128, c_red: 255, c_lime: 65280, c_aqua: 16776960, c_yellow: 65535, c_white: 16777215, c_gray: 8421504,
            variable_global_exists: n => n in game.global,
            array_create: (size, value = 0) => new Array(size).fill(value),
            array_length: a => a.length, max: Math.max, min: Math.min, ceil: Math.ceil, round: Math.round, string: String,
            keyboard_check_direct: k => kb.physical.has(k),
            keyboard_check_pressed: k => kb.seen.pressed.has(k),
            keyboard_check_released: k => kb.seen.released.has(k),
            io_clear: () => kb.io_clear(), keyboard_clear: key => kb.clear(key),
            // Both functions ignore deactivated instances, as GameMaker does.
            instance_find: (o, n) => o === 'controller' ? (game.active()[n]?.id ?? -4) : typeof o === 'string' ? (game.instances.filter(i => i.active && (i.object_index === o || PARENTS[i.object_index] === o))[n] ?? -4) : (o.found() ?? -4),
            instance_exists: o => o === 'controller' ? game.active().length > 0 : o.found() != null,
            everyone: () => [...game.active(), ...game.instances.filter(i => i.active)],
            object_is_ancestor: (o, parent) => PARENTS[o] === parent,
            instance_deactivate_object: id => game.change(id, false),
            instance_activate_object: id => game.change(id, true),
            gamepad_set_vibration: (...a) => game.rumble.push(a),
            variable_instance_exists: (i, name) => name in i,
            surface_exists: id => game.surfaces.has(id),
            surface_get_width: id => game.surface(id).w, surface_get_height: id => game.surface(id).h,
            surface_create: (w, h) => { game.surfaces.set(++game.nextSurface, { w, h, image: 'garbage' }); return game.nextSurface; },
            surface_free: id => { game.surface(id); game.surfaces.delete(id); },
            surface_copy: (to, x, y, from) => { assert.deepStrictEqual([x, y, game.target], [0, 0, null]); 
                // In FAITH.exe this draws with blending set from the target's ID, so it
                // only replaces the pixels if that ID is 0.
                const a = game.surface(to), b = game.surface(from);
                a.image = to === 0 ? b.image : `${b.image} blended over ${a.image}`; },
            surface_set_target: id => { assert.strictEqual(game.target, null); game.target = game.surface(id); },
            surface_reset_target: () => { assert.ok(game.target); game.target = null; },
            draw_surface_stretched_ext: (from, x, y, w, h, colour, alpha) => {
                assert.deepStrictEqual([x, y, w, h, colour, alpha], [0, 0, game.target.w, game.target.h, 16777215, 1]);
                game.target.image = game.blend ? `${game.surface(from).image} blended over ${game.target.image}` : game.surface(from).image;
            },
            gpu_get_blendenable: () => game.blend, gpu_set_blendenable: on => { game.blend = on; },
            buffer_fixed: 0, buffer_create: size => { game.buffers.set(game.nextBuffer, { size }); return game.nextBuffer++; },
            buffer_delete: id => { game.buffer(id); game.buffers.delete(id); },
            buffer_get_surface: (b, s, offset) => { const from = game.surface(s); assert.deepStrictEqual([game.buffer(b).size, offset], [from.w * from.h * 4, 0]); game.buffer(b).image = from.image; },
            buffer_set_surface: (b, s, offset) => { const to = game.surface(s); assert.deepStrictEqual([game.buffer(b).size, offset], [to.w * to.h * 4, 0]); to.image = game.buffer(b).image; },
            layer_get_all: () => game.layers.map(l => l.id), layer_exists: id => game.layers.some(l => l.id === id),
            layer_get_hspeed: id => game.layer(id).h, layer_get_vspeed: id => game.layer(id).v,
            layer_hspeed: (id, v) => { game.layer(id).h = v; }, layer_vspeed: (id, v) => { game.layer(id).v = v; },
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
            found() { return this.instance?.active ? this.instance : null; },
            get debugInvincible() { return this.found()?.debugInvincible; },
            set debugInvincible(v) { if (this.found()) this.found().debugInvincible = v; },
        };
        for (const name of KEPT) env[name] = name;
        // The real gamepad functions. They record their arguments and return game.pad.
        // Calls from the menu read the simulated controllers in game.pads instead.
        this.pad = {}; this.padCalls = []; this.fromGate = false;
        const device = {
            gamepad_button_check: (p, b) => p.down.has(b),
            gamepad_button_check_pressed: (p, b) => p.down.has(b) && !p.before.has(b),
            gamepad_button_check_released: (p, b) => !p.down.has(b) && p.before.has(b),
            gamepad_axis_value: (p, a) => p.axes[a] ?? 0,
            gamepad_hat_value: p => p.hat,
        };
        for (const name of GATED) env[name] = (...args) => {
            if (game.fromGate) { game.padCalls.push([name, ...args]); return game.pad[name]; }
            assert.strictEqual(typeof args[0], 'number', 'the menu converts the slot');
            return device[name](game.pads[args[0]], args[1]);
        };
        Object.assign(env, GP, { real: Number, abs: Math.abs, gamepad_is_connected: slot => slot in game.pads });
        Object.defineProperty(env, 'current_time', { get: () => game.time });
        const gate = fs.readFileSync(GATE, 'utf8');
        const names = [...gate.matchAll(/^function (\w+)/gm)].map(m => m[1]);
        this.gate = new Function('env', `with (env) { ${gate}; return { ${names} }; }`)(env);
        // The freeze functions use the variables of the menu that calls them.
        const caller = new Proxy({}, {
            has: (t, k) => typeof k === 'string' && k in (game.current ?? {}),
            get: (t, k) => k === Symbol.unscopables ? undefined : game.current[k],
            set: (t, k, v) => { game.current[k] = v; return true; },
        });
        const freeze = [FREEZE, PICTURE].map(f => fs.readFileSync(f, 'utf8')).join('\n').replace(/\bwith \(all\)/g, 'for (const one of everyone()) with (one)');
        Object.assign(env, new Function('env', 'caller', `with (env) { with (caller) { ${freeze}; return { mod_freeze_game, mod_unfreeze_game, mod_take_picture, mod_show_picture, mod_drop_picture }; } }`)(env, caller));
        this.events = {};
        for (const e of ['Create_0', 'Step_0', 'Step_1', 'Draw_64', 'Draw_77', 'CleanUp_0', 'Other_5']) this.events[e] = this.compile(e);
    }
    surface(id) { assert.ok(this.surfaces.has(id), `surface ${id} exists`); return this.surfaces.get(id); }
    buffer(id) { assert.ok(this.buffers.has(id), `buffer ${id} exists`); return this.buffers.get(id); }
    layer(id) { const l = this.layers.find(one => one.id === id); assert.ok(l, `layer ${id} exists`); return l; }
    // Draw in the order found in FAITH.exe: the room goes to application_surface,
    // then Post Draw runs, and only then does the surface reach the window.
    drawFrame() {
        if (!this.surfaces.has(this.env.application_surface)) this.env.application_surface = this.env.surface_create(1920, 1080);
        const shown = this.instances.filter(i => i.active).map(i => [i.object_index, i.id, i.steps]);
        const surface = this.surface(this.env.application_surface);
        surface.image = JSON.stringify([this.env.room, shown, this.layers.map(l => [l.x, l.y])]);
        for (const c of [...this.active()]) this.events.Draw_77(c);
        const effect = this.instances.find(i => i.active && 'redChannelOffset' in i);
        this.screen = JSON.stringify([surface.image, effect?.redChannelOffset]);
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
            this.applyChanges();
        };
    }
    change(id, active) {
        this.changes.push([id, active]);
        if (!this.deferred) this.applyChanges();
    }
    applyChanges() {
        for (const [id, active] of this.changes.splice(0)) for (const i of this.instances) if (i.id === id) i.active = active;
    }
    // Add a game instance. Its counter goes up every Step that it is active.
    spawn(name, more = {}) {
        const i = { id: this.nextId++, object_index: name, active: true, persistent: false, steps: 0, ...more };
        this.instances.push(i); return i;
    }
    // Change room like GameMaker: Room End first, then only active persistent
    // instances are carried over.
    changeRoom(room, arrive = () => {}) {
        for (const c of [...this.active()]) this.events.Other_5(c);
        this.instances = this.instances.filter(i => i.persistent && i.active);
        for (const name of PLAYERS) if (!this.instances.includes(this.env[name].instance)) this.env[name].instance = null;
        this.layers = []; this.env.room = room; arrive();
    }
    active() { return this.deactivated ? [] : this.controllers; }
    // Read the controller the way the game does, through the redirected calls.
    readPad(slot = '0', code = 32769) {
        this.fromGate = true;
        try { return GATED.map(name => this.gate['mod_' + name](slot, code)); } finally { this.fromGate = false; }
    }
    // Like obj_debugBoi: the highest connected slot, stored as text.
    connect(slot, ...down) { this.pads[slot] = { down: new Set(down), before: new Set(), axes: {}, hat: 0 }; this.pickSlot(); return this.pads[slot]; }
    disconnect(slot) { delete this.pads[slot]; this.pickSlot(); }
    pickSlot() { const all = Object.keys(this.pads).map(Number); this.global.GPSLOT = all.length ? String(Math.max(...all)) : -1; }
    // True if the last frame hid anything that the controller was doing.
    blocked() { return this.gate.mod_gamepad_blocked() || this.padHidden; }
    hidesPad() {
        const slot = Number(this.global.GPSLOT); if (!(slot in this.pads)) return false;
        const calls = [...PAD_BUTTONS.flatMap(b => GATED.slice(0, 3).map(name => [name, b])), ['gamepad_axis_value', GP.gp_axislh], ['gamepad_axis_value', GP.gp_axislv], ['gamepad_hat_value', 0]];
        return calls.some(([name, code]) => this.gate['mod_' + name](slot, code) !== this.env[name](slot, code));
    }
    createController(id) { const c = { id, depth: 0, object_index: 'controller' }; this.controllers.push(c); this.events.Create_0(c); return c; }
    createPlayer(name) { return this.env[name].instance = this.spawn(name, { debugInvincible: 0, x: 100.5, y: 200, persistent: true }); }
    // Return the input left for the game after Begin Step.
    frame(duringStep = () => {}) {
        for (const k of this.kb.physical) if (!this.kb.raw.pressed.has(k)) this.kb.message(k); // Simulate key repeat
        this.kb.latch();
        this.time += 67;
        for (const c of [...this.active()]) this.events.Step_1(c);
        // Nothing that reads the keyboard runs during a freeze.
        const visible = this.c?.frozen && this.active().length ? [] : this.kb.visible();
        this.padHidden = this.hidesPad();
        duringStep();
        for (const i of this.instances) if (i.active) { i.steps++; i.onStep?.(this); }
        for (const c of [...this.active()]) this.events.Step_0(c);
        for (const p of Object.values(this.pads)) p.before = new Set(p.down);
        for (const l of this.layers) { l.x += l.h; l.y += l.v; }
        this.drawFrame();
        return visible;
    }
    render() { this.calls = []; this.events.Draw_64(this.c); return this.calls; }
    hold(keys, frames) { for (const k of keys) this.kb.press(k); return Array.from({ length: frames }, () => this.frame()).flat(); }
    release(keys) { for (const k of keys) this.kb.release(k); return [this.frame(), this.frame()].flat(); }
    // Press the given keys together for one frame, then release them.
    tap(...keys) { return [...this.hold(keys, 1), ...this.release(keys)]; }
}
const start = () => { const g = new Game(); g.c = g.createController(1); g.drawFrame(); return g; };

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
    const seen = g.tap(ESCAPE); assert.ok(!g.c.menu_open);
    assert.ok(seen.length === 3 && seen.every(k => k === W), 'John walks on at once, and Escape stays hidden');
    assert.deepStrictEqual(g.release([W]), [W]); assert.deepStrictEqual(g.tap(W), [W, W]);
});

test('God Mode covers every player type and turns off again', () => {
    for (const name of PLAYERS) {
        const g = start(), john = g.createPlayer(name);
        g.tap(F1); g.tap(ENTER); g.tap(F1); assert.ok(john.debugInvincible, name);
        g.tap(F1); g.tap(SPACE); g.tap(F1); assert.ok(!john.debugInvincible, name);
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
    g.tap(F1); g.createPlayer('obj_john'); g.tap(F1); g.tap(DOWN); g.tap(ENTER);
    for (const value of ['rm_TEST_ROOM', 'obj_john', '100.5, 200', '15 FPS']) assert.strictEqual(color(value), 16776960, value);
    assert.strictEqual(color('ROOM'), 16777215); assert.strictEqual(color('GOD MODE'), undefined);
    g.frame(); assert.strictEqual(g.c.depth, -1000000);
});

// Controller gate. HELD is a controller with everything in use, IDLE an untouched one.
const HELD = [true, true, true, -0.75, 9], IDLE = [false, false, false, 0, 0];
const holdPad = g => { GATED.forEach((name, i) => { g.pad[name] = HELD[i]; }); return g; };

test('with the menu closed, every controller call passes through unchanged', () => {
    const g = holdPad(start());
    for (const [slot, code] of [['0', 32769], [4, 32786], [-1, 0], ['11', 32780]]) {
        g.padCalls = [];
        assert.deepStrictEqual(g.readPad(slot, code), HELD);
        assert.deepStrictEqual(g.padCalls, GATED.map(name => [name, slot, code]), 'one original call each, same arguments');
    }
    for (const odd of [undefined, 0, 1, 0.01, 'text']) {
        for (const name of GATED) g.pad[name] = odd;
        assert.deepStrictEqual(g.readPad(), GATED.map(() => odd), 'results are not converted');
    }
});

test('the controller works before the menu object exists', () => {
    const g = holdPad(new Game());
    assert.deepStrictEqual(g.readPad(), HELD);
});

test('an open menu hides the controller from the game but not from the menu', () => {
    const g = holdPad(start());
    g.kb.press(F1);
    g.frame(() => assert.deepStrictEqual(g.readPad(), IDLE, 'blocked in the frame that opens the menu'));
    g.kb.release(F1);
    for (const key of [DOWN, ENTER, X, ESCAPE]) { g.tap(key); assert.ok(g.c.menu_open); assert.deepStrictEqual(g.readPad(), IDLE); }
    assert.strictEqual(g.padCalls.length, 0);
    const pad = g.connect(0, GP.gp_face1); pad.axes[GP.gp_axislv] = -0.75;
    assert.ok(g.env.gamepad_button_check(0, GP.gp_face1) && g.env.gamepad_axis_value(0, GP.gp_axislv) === -0.75, 'the original functions still work');
});

test('the controller returns in the frame that closes the menu, however it is closed', () => {
    for (const [row, keys] of [[0, [F1]], [0, BACK_KEYS], [2, SELECT_KEYS]]) for (const key of keys) {
        const g = holdPad(openMenu(row));
        assert.deepStrictEqual(g.readPad(), IDLE);
        g.kb.press(key);
        for (let i = 0; i < 5; i++) g.frame(() => assert.deepStrictEqual(g.readPad(), HELD, `key ${key} still held`));
    }
});

test('notes and the pause screen get the controller even if the menu was open', () => {
    const g = holdPad(openMenu());
    g.frame(() => { g.deactivated = true; assert.deepStrictEqual(g.readPad(), HELD, 'in the same frame'); });
    for (let i = 0; i < 5; i++) { g.frame(); assert.deepStrictEqual(g.readPad(), HELD); }
    g.deactivated = false; g.frame();
    assert.ok(g.c.menu_open); assert.deepStrictEqual(g.readPad(), IDLE, 'the menu is still open afterwards');
    g.tap(F1); assert.deepStrictEqual(g.readPad(), HELD);
});

test('a removed, restarted or duplicate menu never leaves the controller blocked', () => {
    let g = holdPad(openMenu()); g.controllers = [];
    assert.deepStrictEqual(g.readPad(), HELD, 'removed');
    g.createController(2); assert.deepStrictEqual(g.readPad(), HELD, 'restarted');
    g.frame(); assert.deepStrictEqual(g.readPad(), HELD);

    // Entering the loading room again adds a second menu, which removes itself.
    g = holdPad(openMenu()); g.createController(2); g.frame();
    assert.strictEqual(g.controllers.length, 1);
    assert.ok(g.c.menu_open); assert.deepStrictEqual(g.readPad(), IDLE, 'the open menu still blocks');
    g.tap(F1); assert.deepStrictEqual(g.readPad(), HELD);
});

test('the gate always matches the menu, including after a room change', () => {
    const g = holdPad(start());
    for (let i = 0; i < 40; i++) {
        if (i % 5 === 0) g.roomName = `rm_${i}`;
        g.tap([F1, DOWN, ENTER, ESCAPE, X][(i * 7) % 5]);
        assert.deepStrictEqual(g.readPad(), g.c.menu_open ? IDLE : HELD, `step ${i}`);
    }
});

// Controller navigation. Slot 0 is XInput unless a test says otherwise.
const { gp_face1: BTN_A, gp_face2: BTN_B, gp_face3: BTN_X, gp_start: START, gp_stickl: L3, gp_stickr: R3, gp_padu: PAD_UP, gp_padd: PAD_DOWN, gp_padl: PAD_LEFT, gp_padr: PAD_RIGHT } = GP;
const H = GP.gp_axislh, V = GP.gp_axislv;
const withPad = (g = start(), slot = 0) => { g.p = g.connect(slot); g.frame(); return g; };
const frames = (g, n) => Array.from({ length: n }, () => { g.frame(); return g.blocked(); });
const padHold = (g, buttons, n = 1) => { for (const b of buttons) g.p.down.add(b); return frames(g, n); };
const padRelease = (g, buttons, n = 2) => { for (const b of buttons) g.p.down.delete(b); return frames(g, n); };
const padTap = (g, ...buttons) => [...padHold(g, buttons), ...padRelease(g, buttons)];
const tilt = (g, h, v, n = 1) => { g.p.axes[H] = h; g.p.axes[V] = v; return frames(g, n); };
const push = (g, h, v) => { tilt(g, h, v, 3); tilt(g, 0, 0, 2); };
// Every way to press a direction: the D-pad and the stick.
const DIRECTIONS = { up: [PAD_UP, 0, -1], down: [PAD_DOWN, 0, 1], left: [PAD_LEFT, -1, 0], right: [PAD_RIGHT, 1, 0] };
const ways = name => { const [b, h, v] = DIRECTIONS[name]; return [[`D-pad ${name}`, g => padTap(g, b), g => padHold(g, [b], 20)], [`stick ${name}`, g => push(g, h, v), g => tilt(g, h, v, 20)]]; };

test('L3 + R3 toggles once however long it is held, in either order', () => {
    for (const order of [[L3, R3], [R3, L3]]) for (const gap of [0, 1, 10]) {
        const g = withPad();
        for (const open of [true, false, true]) {
            if (gap) { padHold(g, [order[0]], gap); assert.strictEqual(g.c.menu_open, !open, 'one click does nothing'); }
            padHold(g, order, 30); assert.strictEqual(g.c.menu_open, open, `gap ${gap}`);
            padRelease(g, [order[0]], 2); padHold(g, [order[0]], 2);
            assert.strictEqual(g.c.menu_open, open, 'both must be released first');
            padRelease(g, order);
        }
    }
});

test('using one stick normally never opens the menu', () => {
    const g = withPad();
    for (const b of [L3, R3, L3]) { tilt(g, 0.9, -0.9); padTap(g, b); }
    padTap(g, BTN_A, BTN_B, START, PAD_UP);
    assert.ok(!g.c.menu_open && !g.blocked());
});

test('a stick tilted by the L3 click does not move the menu', () => {
    const g = withPad();
    padHold(g, [L3, R3]); tilt(g, 0.2, 0.9, 3); assert.deepStrictEqual(state(g), [true, false, 0, 3]);
    padRelease(g, [L3, R3]); assert.strictEqual(g.c.menu_index, 0, 'still tilted');
    tilt(g, 0, 0); push(g, 0, 1); assert.strictEqual(g.c.menu_index, 1);
});

test('D-pad and stick move one row per press, wrap, and do not repeat', () => {
    for (const [name, rows] of [['up', [2, 1, 0]], ['down', [1, 2, 0]]]) for (const [what, tap, hold] of ways(name)) {
        const g = withPad(openMenu());
        for (const row of rows) { tap(g); assert.strictEqual(g.c.menu_index, row, what); }
        hold(g); assert.strictEqual(g.c.menu_index, rows[0], `held ${what}`);
    }
});

test('A, D-pad right and stick right select once on every row', () => {
    const all = [['A', g => padTap(g, BTN_A), g => padHold(g, [BTN_A], 20)], ...ways('right')];
    for (const [what, tap, hold] of all) {
        let g = withPad(openMenu(0)); hold(g); assert.strictEqual(g.global.mod_god_mode, true, what);
        g = withPad(openMenu(0)); tap(g); tap(g); assert.strictEqual(g.global.mod_god_mode, false, what);
        g = withPad(openMenu(1)); hold(g); assert.deepStrictEqual(state(g), [true, true, 0, 1], `${what} opens Game Info once`);
        g = withPad(openMenu(1, true)); tap(g); assert.deepStrictEqual(state(g), [true, false, 1, 3], `${what} on BACK`);
        g = withPad(openMenu(2)); tap(g); assert.ok(!g.c.menu_open, `${what} on CLOSE`);
    }
});

test('B, D-pad left and stick left go back one level per press', () => {
    const all = [['B', g => padTap(g, BTN_B), g => padHold(g, [BTN_B], 20)], ...ways('left')];
    for (const [what, tap, hold] of all) {
        let g = withPad(openMenu(1, true)); hold(g); assert.deepStrictEqual(state(g), [true, false, 1, 3], what);
        g = withPad(openMenu(1, true)); tap(g); tap(g); assert.ok(!g.c.menu_open, what);
        tap(g); assert.ok(!g.c.menu_open, `${what} never opens the menu`);
    }
});

test('diagonals never select or go back', () => {
    for (const side of [PAD_LEFT, PAD_RIGHT]) {
        const g = withPad(openMenu()); padHold(g, [PAD_DOWN, side], 3); padRelease(g, [PAD_DOWN], 3);
        assert.deepStrictEqual([...state(g), g.global.mod_god_mode], [true, false, 1, 3, false]);
    }
    const g = withPad(openMenu()); tilt(g, 0, 1, 2); tilt(g, 0.8, 0.8, 2); tilt(g, 1, 0, 3);
    assert.deepStrictEqual(state(g), [true, false, 1, 3], 'rolling the stick to the right needs the centre first');
});

test('stick drift does nothing, wobble does not repeat, and a quick flick works', () => {
    const g = withPad(openMenu());
    for (const v of [0.1, -0.2, 0.5, -0.5, 0.3]) { tilt(g, v / 2, v); tilt(g, v, v / 2); }
    assert.deepStrictEqual(state(g), [true, false, 0, 3]);
    tilt(g, 0, 0); for (const v of [0.6, 0.45, 0.55, 0.35, 0.9]) tilt(g, 0, v);
    assert.strictEqual(g.c.menu_index, 1, 'wobble');
    tilt(g, 0, -1); assert.strictEqual(g.c.menu_index, 0, 'flick to the other side');
});

test('opening with a button or direction already held does nothing until it is pressed again', () => {
    for (const b of [BTN_A, BTN_B, PAD_DOWN, PAD_LEFT, PAD_RIGHT]) {
        const g = withPad(); padHold(g, [b], 3); tilt(g, 1, 0, 2); g.tap(F1); frames(g, 5);
        assert.deepStrictEqual([...state(g), g.global.mod_god_mode], [true, false, 0, 3, false], `button ${b}`);
    }
});

test('whatever closes the menu stays hidden until the frame after its release', () => {
    const closers = [[0, [BTN_B]], [0, [PAD_LEFT]], [2, [BTN_A]], [2, [PAD_RIGHT]]];
    for (const [row, buttons] of closers) {
        const g = withPad(openMenu(row));
        assert.ok(padHold(g, buttons, 20).every(Boolean), `held ${buttons}`); assert.ok(!g.c.menu_open);
        assert.deepStrictEqual(padRelease(g, buttons, 2), [true, false], `release ${buttons}`);
        assert.ok(!padHold(g, [BTN_A], 1)[0], 'the next press reaches the game');
    }
    for (const [row, h] of [[0, -1], [2, 1]]) {
        const g = withPad(openMenu(row));
        assert.ok(tilt(g, h, 0, 10).every(Boolean)); assert.ok(!g.c.menu_open);
        assert.ok(tilt(g, h * 0.1, 0)[0], 'not centred yet');
        assert.ok(!tilt(g, 0, 0)[0], 'centred');
    }
});

test('a button held since before the menu opened stays hidden when F1 closes it', () => {
    for (const b of [BTN_A, BTN_B, BTN_X, START]) {
        const g = withPad(); padHold(g, [b], 3); assert.ok(!g.blocked());
        g.tap(F1); g.tap(F1); assert.ok(!g.c.menu_open);
        assert.ok(frames(g, 10).every(Boolean), `button ${b}`);
        assert.deepStrictEqual(padRelease(g, [b], 2), [true, false]);
    }
});

test('a stick held for walking works again as soon as F1 closes the menu', () => {
    const g = withPad(); tilt(g, 0.1, -1, 3); g.tap(F1); frames(g, 5);
    assert.ok(g.blocked()); assert.strictEqual(g.c.menu_index, 0);
    g.kb.press(F1); g.frame(); assert.ok(!g.c.menu_open && !g.blocked());
});

test('keyboard and controller work together and count as one press', () => {
    const g = withPad(openMenu());
    g.kb.press(DOWN); g.p.down.add(PAD_DOWN); g.frame(); assert.strictEqual(g.c.menu_index, 1);
    g.release([DOWN]); padRelease(g, [PAD_DOWN]);
    g.tap(W); padTap(g, PAD_DOWN); assert.strictEqual(g.c.menu_index, 1);
    g.tap(ENTER); padTap(g, BTN_B); assert.deepStrictEqual(state(g), [true, false, 1, 3]);
    g.kb.press(F1); g.p.down.add(L3); g.p.down.add(R3); g.frame(); assert.ok(!g.c.menu_open, 'one toggle, not two');
    g.release([F1]); padRelease(g, [L3, R3]); assert.ok(!g.blocked());
    assert.deepStrictEqual(g.tap(ENTER), [ENTER, ENTER], 'the keyboard is back too');
});

test('disconnecting never leaves the controller blocked or the menu stuck', () => {
    const g = withPad(openMenu()); padHold(g, [BTN_B], 2); assert.ok(!g.c.menu_open && g.blocked());
    g.disconnect(0); frames(g, 2); g.p = g.connect(0, BTN_B); assert.ok(!frames(g, 1)[0], 'nothing is left hidden');

    const open = withPad(openMenu()); padHold(open, [PAD_DOWN], 2); open.disconnect(0); frames(open, 3);
    assert.deepStrictEqual(state(open), [true, false, 1, 3]);
    open.tap(DOWN); open.tap(F1); assert.ok(!open.c.menu_open, 'the keyboard still works');
});

test('buttons held while reconnecting are ignored until they are pressed again', () => {
    for (const buttons of [[BTN_A], [BTN_B], [PAD_DOWN], [PAD_LEFT], [L3, R3]]) for (const slot of [0, 1]) {
        const g = withPad(openMenu()); g.disconnect(0); frames(g, 3);
        g.p = g.connect(slot, ...buttons); g.p.axes[V] = 1; frames(g, 5);
        assert.deepStrictEqual([...state(g), g.global.mod_god_mode], [true, false, 0, 3, false], `${buttons}`);
        padRelease(g, buttons); tilt(g, 0, 0); padTap(g, PAD_DOWN); assert.strictEqual(g.c.menu_index, 1);
    }
});

test('the menu follows the controller that the game uses', () => {
    const g = withPad(openMenu()), first = g.p;
    g.p = g.connect(1); g.frame();
    first.down.add(PAD_DOWN); frames(g, 2); assert.strictEqual(g.c.menu_index, 0);
    padTap(g, PAD_DOWN); assert.strictEqual(g.c.menu_index, 1);
    first.down.clear(); g.disconnect(1); g.p = first; g.frame(); padTap(g, PAD_DOWN); assert.strictEqual(g.c.menu_index, 2);
});

test('DirectInput slots use the hat and the profile from scr_UT_GPprofile', () => {
    const g = withPad(openMenu(), 4), hat = v => { g.p.hat = v; frames(g, 3); g.p.hat = 0; frames(g, 2); };
    hat(4); assert.strictEqual(g.c.menu_index, 1);
    padTap(g, BTN_A); assert.ok(!g.c.info_open, 'face1 is not used');
    padTap(g, BTN_B); assert.ok(g.c.info_open, 'face2 selects');
    padTap(g, BTN_X); assert.deepStrictEqual(state(g), [true, false, 1, 3], 'face3 goes back');
    hat(1); assert.strictEqual(g.c.menu_index, 0);
    hat(2); assert.ok(g.global.mod_god_mode); hat(6); assert.strictEqual(g.c.menu_index, 1, 'diagonal');
    g.p.hat = 8; assert.ok(frames(g, 5).every(Boolean)); assert.ok(!g.c.menu_open);
    g.p.hat = -1; assert.deepStrictEqual(frames(g, 2), [true, false]);
});

test('input held while a note or the pause screen closes does not act on the open menu', () => {
    for (const buttons of [[BTN_A], [BTN_B], [PAD_RIGHT], [PAD_LEFT], [L3, R3]]) {
        const g = withPad(openMenu());
        g.deactivated = true; assert.ok(frames(g, 20).every(b => !b), 'the note gets the controller');
        g.p.axes[H] = -1; padHold(g, buttons, 2);
        g.deactivated = false; assert.ok(frames(g, 5).every(Boolean));
        assert.deepStrictEqual([...state(g), g.global.mod_god_mode], [true, false, 0, 3, false], `${buttons}`);
    }
});

// Controls after closing. These used to wait until every input was released, so a
// new one pressed too early was ignored for as long as it was held.
const WALK_KEYS = [W, A, S, D, UP, DOWN, LEFT, RIGHT], WALK_PADS = [PAD_UP, PAD_DOWN, PAD_LEFT, PAD_RIGHT];

test('a walking key works at once, even if it overlaps the key that closed the menu', () => {
    for (const [row, closers] of [[0, [F1, ...BACK_KEYS]], [2, SELECT_KEYS]]) for (const closer of closers) for (const walk of WALK_KEYS) {
        if (walk === closer) continue;
        for (const overlap of [-1, 0, 1, 3]) { // Frames between the new press and the release
            const g = openMenu(row), name = `closer ${closer} walk ${walk} overlap ${overlap}`;
            g.kb.press(closer); g.frame(); assert.ok(!g.c.menu_open, name);
            if (overlap < 0) { g.kb.release(closer); g.frame(); }
            g.kb.press(walk);
            for (let i = 0; i < 10; i++) { if (i === overlap) g.kb.release(closer); assert.deepStrictEqual(g.frame(), [walk], name); }
        }
    }
});

test('a walking key held since before closing works in the closing frame', () => {
    for (const walk of WALK_KEYS) for (const before of [true, false]) {
        const g = start(); if (before) g.hold([walk], 2);
        g.tap(F1); if (!before) g.hold([UP, DOWN, W, S].includes(walk) ? [walk] : [], 2);
        if (!g.kb.physical.has(walk)) continue;
        g.kb.press(F1); assert.deepStrictEqual(g.frame(), [walk]); assert.ok(!g.c.menu_open);
        g.kb.release(F1); for (let i = 0; i < 5; i++) assert.deepStrictEqual(g.frame(), [walk]);
    }
});

test('a walking key pressed in the same frame as the closing key still works', () => {
    for (const closer of [F1, ESCAPE, BACKSPACE]) for (const walk of WALK_KEYS) {
        const g = openMenu(); g.kb.press(closer); g.kb.press(walk);
        for (let i = 0; i < 5; i++) assert.deepStrictEqual(g.frame(), [walk]); assert.ok(!g.c.menu_open);
    }
});

test('action keys held while closing stay hidden, but only until each is released', () => {
    for (const key of [ENTER, SPACE, ESCAPE, BACKSPACE]) {
        const g = start(); g.hold([key], 2); g.tap(F1);
        assert.deepStrictEqual([...g.tap(F1), ...g.hold([], 5)], [], `key ${key}`);
        g.kb.press(W); assert.deepStrictEqual(g.frame(), [W]);
        g.kb.release(key); assert.deepStrictEqual(g.frame(), [W], 'the release is hidden too');
        g.kb.press(key); assert.deepStrictEqual(g.frame().sort(), [key, W].sort(), 'the next press reaches the game');
    }
});

test('the key that closed the menu can be used again right after its release', () => {
    for (const key of BACK_KEYS) {
        const g = openMenu(); g.hold([key], 3); assert.ok(!g.c.menu_open);
        g.kb.release(key); assert.deepStrictEqual(g.frame(), []);
        g.kb.press(key); assert.deepStrictEqual(g.frame(), [key], `key ${key}`);
    }
});

// What John reads from the controller, through the wrappers.
const walks = (g, name) => {
    const [b, h, v] = DIRECTIONS[name], slot = 0; let seen;
    g.frame(() => { seen = g.gate.mod_gamepad_button_check(slot, b) || (h ? g.gate.mod_gamepad_axis_value(slot, H) * h > 0 : g.gate.mod_gamepad_axis_value(slot, V) * v > 0); });
    return seen;
};

test('the D-pad and stick work at once, even while the closing button is held', () => {
    for (const [row, closer] of [[0, [BTN_B]], [0, [L3, R3]], [2, [BTN_A]]]) for (const name of Object.keys(DIRECTIONS)) for (const stick of [false, true]) for (const early of [false, true]) {
        const g = withPad(openMenu(row)), [b, h, v] = DIRECTIONS[name], what = `${closer} ${name} stick=${stick} early=${early}`;
        const walk = () => { if (stick) { g.p.axes[H] = h; g.p.axes[V] = v; } else g.p.down.add(b); };
        for (const c of closer) g.p.down.add(c);
        if (early && row === 2 && v) continue; // Moves the cross off CLOSE, so the menu stays open
        if (early) walk(); // In the same frame as the button
        g.frame(); assert.ok(!g.c.menu_open, what); walk();
        for (let i = 0; i < 10; i++) { assert.ok(walks(g, name), what); if (i === 3) for (const c of closer) g.p.down.delete(c); }
    }
});

test('a direction that closed the menu is hidden until released, and the others work', () => {
    let g = withPad(openMenu()); padHold(g, [PAD_LEFT]); assert.ok(!g.c.menu_open && !walks(g, 'left'));
    g.p.down.add(PAD_UP); assert.ok(walks(g, 'up') && !walks(g, 'left'));
    g.p.down.delete(PAD_LEFT); g.frame(); g.p.down.add(PAD_LEFT); assert.ok(walks(g, 'left'));

    g = withPad(openMenu()); tilt(g, -1, 0, 3); assert.ok(!g.c.menu_open && !walks(g, 'left'));
    tilt(g, 0, -1); assert.ok(walks(g, 'up'), 'rolled to another direction');
    g = withPad(openMenu()); tilt(g, -1, 0); tilt(g, -0.1, 0); assert.ok(g.blocked()); tilt(g, -1, 0); assert.ok(walks(g, 'left'), 'pushed again without reaching the centre');
});

test('a stick that moved the menu does not have to return to the centre', () => {
    const g = withPad(openMenu()); tilt(g, 0, 1); tilt(g, 0, 0.1); g.tap(F1); assert.ok(!g.c.menu_open && !g.blocked());
    tilt(g, 0, 1); assert.ok(walks(g, 'down'));
});

// Selective freeze. Every test runs with both possible activation timings.
const bothTimings = (name, body) => {
    for (const deferred of [false, true]) test(`${name} (${deferred ? 'end of event' : 'immediate'})`, () => {
        const g = start(); g.deferred = deferred; body(g);
    });
};
// A scene with John, enemies, and things a cutscene switched off before the menu opened.
const scene = g => {
    const s = { john: g.createPlayer('obj_john'), enemy: g.spawn('obj_SURV_peekaboo1'), wall: g.spawn('obj_COLL'), twin: g.spawn('obj_COLL') };
    s.heldTwin = g.spawn('obj_COLL', { active: false }); s.heldPause = g.spawn('obj_pauseHANDLER', { active: false });
    s.kept = [...KEPT, 'obj_chromAb', 'obj_virtualboi'].map(name => g.spawn(name, { persistent: true }));
    return s;
};
const activeIds = g => g.instances.filter(i => i.active).map(i => i.id);

bothTimings('opening the menu stops the game before its Step and closing restarts it', g => {
    const s = scene(g); g.frame();
    const before = [s.john, s.enemy, s.wall].map(i => i.steps);
    g.tap(F1); g.tap(DOWN); for (let i = 0; i < 20; i++) g.frame();
    assert.deepStrictEqual([s.john, s.enemy, s.wall].map(i => i.steps), before, 'no Step ran, not even in the opening frame');
    g.kb.press(F1); g.frame();
    assert.deepStrictEqual([s.john, s.enemy, s.wall].map(i => i.steps), before.map(n => n + 1), 'running again in the closing frame');
});

bothTimings('the menu, obj_debugBoi and the screen effects keep running', g => {
    const s = scene(g); g.tap(F1);
    const before = s.kept.map(i => i.steps); g.frame();
    assert.deepStrictEqual(s.kept.map(i => i.steps), before.map(n => n + 1));
    assert.deepStrictEqual(activeIds(g), s.kept.map(i => i.id));
    g.tap(DOWN); assert.strictEqual(g.c.menu_index, 1);
});

bothTimings('obj_CH2_chromAb keeps drawing, except in the room where its Step would crash', g => {
    const effect = g.spawn('obj_CH2_chromAb'); g.tap(F1); assert.ok(effect.active); g.tap(F1);
    g.env.room = 603; g.frame(); g.tap(F1); assert.ok(!effect.active); g.tap(F1); assert.ok(effect.active);
});

bothTimings('closing restores exactly the instances that were active, even between twins', g => {
    const s = scene(g), before = activeIds(g);
    for (let i = 0; i < 5; i++) {
        g.tap(F1); assert.ok(!s.wall.active && !s.twin.active && !s.john.active);
        g.tap(F1); assert.deepStrictEqual(activeIds(g), before);
        assert.ok(!s.heldTwin.active && !s.heldPause.active, 'the cutscene still holds these');
    }
});

bothTimings('every way of closing the menu unfreezes the game', g => {
    const s = scene(g); withPad(g);
    const closers = [() => g.tap(F1), ...BACK_KEYS.map(k => () => g.tap(k)), () => { g.tap(UP); g.tap(ENTER); }, () => padTap(g, L3, R3), () => padTap(g, BTN_B), () => push(g, -1, 0)];
    for (const close of closers) {
        g.tap(F1); assert.ok(g.c.menu_open && !s.john.active);
        close(); assert.ok(!g.c.menu_open && s.john.active && !g.c.frozen, String(close));
    }
});

bothTimings('opening with the controller freezes, and Game Info and God Mode still work', g => {
    const s = scene(g); withPad(g); padTap(g, L3, R3); assert.ok(!s.john.active);
    padTap(g, BTN_A); assert.ok(g.global.mod_god_mode && !s.john.debugInvincible, 'John is frozen');
    padTap(g, PAD_DOWN); padTap(g, BTN_A);
    const texts = g.render().map(c => c.text);
    for (const value of ['obj_john', '100.5, 200', '15 FPS']) assert.ok(texts.includes(value), value);
    padTap(g, L3, R3); assert.ok(s.john.active && s.john.debugInvincible);
});

bothTimings('calling either function twice changes nothing', g => {
    const s = scene(g); g.tap(F1);
    const ids = [...g.c.frozen_ids]; g.env.room_speed = 99;
    const late = g.spawn('obj_COLL'); g.current = g.c;
    g.env.mod_freeze_game(); g.applyChanges();
    assert.deepStrictEqual(g.c.frozen_ids, ids, 'the first list is kept'); assert.ok(late.active); assert.strictEqual(g.c.frozen_speed, 15);
    g.env.mod_unfreeze_game(); g.applyChanges(); assert.ok(s.john.active && g.env.room_speed === 15);
    s.enemy.active = false; g.env.room_speed = 30;
    g.env.mod_unfreeze_game(); g.applyChanges();
    assert.ok(!s.enemy.active, 'the old list is gone'); assert.strictEqual(g.env.room_speed, 30);
});

bothTimings('room_speed comes back after obj_debugBoi changes it', g => {
    const john = g.createPlayer('obj_survivalJohn');
    // obj_debugBoi leaves the speed alone in Survival, and otherwise sets 15.
    g.spawn('obj_debugBoi', { onStep: game => { if (!john.active) game.env.room_speed = 15; } });
    g.env.room_speed = 60; g.tap(F1); g.frame(); assert.strictEqual(g.env.room_speed, 15);
    g.tap(DOWN); g.tap(ENTER); assert.ok(g.render().some(c => c.text === '60 FPS'), 'Game Info shows the real speed');
    g.tap(F1); assert.strictEqual(g.env.room_speed, 60);
    g.frame(); assert.strictEqual(g.env.room_speed, 60);
});

bothTimings('a room change that was already waiting keeps John and freezes the new room', g => {
    const s = scene(g); let fresh, held;
    g.env.room_speed = 30;
    g.kb.press(F1); g.kb.latch(); g.events.Step_1(g.c); // The room changes straight after Begin Step
    assert.ok(g.c.frozen && !s.john.active);
    g.changeRoom(2, () => { fresh = g.spawn('obj_COLL'); held = g.spawn('obj_pauseHANDLER', { active: false }); });
    assert.ok(g.instances.includes(s.john) && s.john.active, 'John was carried over');
    assert.ok(!g.instances.includes(s.enemy) && !g.c.frozen); assert.strictEqual(g.env.room_speed, 30);
    g.kb.release(F1); g.frame();
    assert.ok(g.c.menu_open && !g.c.frozen && fresh.steps === 1, 'the new room is drawn once first');
    const shown = g.screen; g.frame();
    assert.ok(g.c.frozen && !s.john.active && !fresh.active, 'the new room is frozen');
    assert.strictEqual(g.screen, shown, 'the picture is from the new room');
    g.tap(F1); assert.ok(s.john.active && fresh.active && !held.active);
});

bothTimings('instances placed in a room reuse their IDs, and an old list never wakes them', g => {
    g.createPlayer('obj_john'); const placed = g.spawn('obj_peekaboo', { id: 100500 });
    g.tap(F1); g.changeRoom(2); g.frame(); g.tap(F1);
    let again; g.changeRoom(1, () => { again = g.spawn('obj_peekaboo', { id: placed.id, active: false }); });
    g.frame(); g.tap(F1); g.tap(F1); assert.ok(!again.active);
});

bothTimings('a list from another room is dropped if Room End never ran', g => {
    scene(g); g.env.room_speed = 30; g.tap(F1);
    const id = g.c.frozen_ids[0]; g.instances = []; g.env.room = 2;
    const held = g.spawn('obj_peekaboo', { id, active: false }), other = g.spawn('obj_COLL');
    g.frame(); g.frame(); assert.ok(!held.active && !other.active && g.c.frozen_room === 2, 'the new room got its own freeze');
    g.tap(F1); assert.ok(!held.active && other.active);
});

bothTimings('a room change with the menu closed does nothing', g => {
    const s = scene(g); g.frame(); g.env.room_speed = 30; g.changeRoom(2);
    assert.ok(s.john.active && g.env.room_speed === 30 && !g.c.frozen && g.rumble.length === 0);
});

bothTimings('rumble stops once when the game freezes, and only with a controller', g => {
    g.tap(F1); g.tap(F1); assert.deepStrictEqual(g.rumble, []);
    withPad(g, 1); g.tap(F1); for (let i = 0; i < 5; i++) g.frame(); g.tap(F1);
    assert.deepStrictEqual(g.rumble, [[1, 0, 0]]);
});

bothTimings('opening and closing quickly never loses or wakes anything', g => {
    scene(g); const before = activeIds(g);
    for (let i = 0; i < 100; i++) { g.kb.press(F1); if (i % 3) g.frame(); g.kb.release(F1); g.frame(); }
    if (g.c.menu_open) g.tap(F1);
    assert.deepStrictEqual(activeIds(g), before);
});

test('the freeze leaves audio alone', () => {
    for (const file of [FREEZE, PICTURE, path.join(SRC, 'Step_1.gml'), path.join(SRC, 'Other_5.gml')]) assert.ok(!/\baudio_/.test(fs.readFileSync(file, 'utf8')));
});

// The saved picture. g.screen describes what reaches the window under the menu.
const clean = g => { assert.deepStrictEqual([...g.surfaces.keys()], [g.env.application_surface]); assert.strictEqual(g.buffers.size, 0); };
// A busy scene: two scrolling backgrounds and the colour split effect flickering.
const busyScene = g => {
    const s = scene(g); let n = 0;
    s.effect = g.instances.find(i => i.object_index === 'obj_chromAb');
    Object.assign(s.effect, { redChannelOffset: 2, onStep: () => { s.effect.redChannelOffset = 2 + (++n % 7); } });
    g.layers = [{ id: 11, h: 40, v: 0, x: 0, y: 0 }, { id: 12, h: 0, v: 0, x: 5, y: 5 }, { id: 13, h: -3, v: 2, x: 0, y: 0 }];
    return s;
};

bothTimings('the screen stays exactly as it was until the menu closes, then moves again', g => {
    const s = busyScene(g); g.frame(); g.frame();
    const before = g.screen, steps = s.john.steps;
    g.kb.press(F1); g.frame(); assert.strictEqual(g.screen, before, 'the opening frame');
    g.kb.release(F1);
    for (const key of [DOWN, ENTER, ESCAPE, UP]) { g.tap(key); assert.strictEqual(g.screen, before); }
    g.kb.press(F1); g.frame();
    const now = JSON.parse(JSON.parse(g.screen)[0]);
    assert.ok(!g.c.menu_open && now[1].some(i => i[0] === 'obj_john' && i[2] === steps + 1), 'John is one Step further');
    assert.deepStrictEqual(now[2], [[120, 0], [5, 5], [-9, 6]], 'the backgrounds carry on from where they stopped');
    clean(g);
});

bothTimings('background speeds come back exactly, and still ones are left alone', g => {
    busyScene(g); g.frame(); g.tap(F1);
    assert.deepStrictEqual(g.layers.map(l => [l.h, l.v]), [[0, 0], [0, 0], [0, 0]]);
    g.tap(F1); assert.deepStrictEqual(g.layers.map(l => [l.h, l.v]), [[40, 0], [0, 0], [-3, 2]]);
});

bothTimings('the picture survives losing its surface, application_surface, or both', g => {
    busyScene(g); g.frame(); const before = g.screen; g.tap(F1);
    for (const lose of [[g.c.picture], [g.env.application_surface], null]) {
        for (const id of lose ?? [g.c.picture, g.env.application_surface]) g.surfaces.delete(id);
        g.frame(); assert.strictEqual(g.screen, before);
    }
    g.tap(F1); clean(g);
});

bothTimings('the picture fills application_surface if its size changes', g => {
    busyScene(g); g.frame(); const before = g.screen; g.tap(F1);
    for (const [w, h] of [[2560, 1440], [1280, 720], [1920, 1080]]) {
        Object.assign(g.surface(g.env.application_surface), { w, h });
        g.frame(); assert.strictEqual(g.screen, before); assert.ok(g.blend && g.target === null, 'draw state is restored');
    }
});

bothTimings('opening in the first frame of a room waits until that room is drawn', g => {
    scene(g); g.frame(); const old = g.screen; g.changeRoom(2, () => g.spawn('obj_COLL'));
    g.kb.press(F1); g.frame(); assert.ok(g.c.menu_open && !g.c.frozen); const fresh = g.screen; assert.notStrictEqual(fresh, old);
    for (let i = 0; i < 5; i++) { g.frame(); assert.ok(g.c.frozen); assert.strictEqual(g.screen, fresh); }
});

bothTimings('a room change or a missing application_surface leaves nothing behind', g => {
    busyScene(g); g.frame(); g.tap(F1); const scrolled = g.layers;
    g.changeRoom(2); clean(g); assert.strictEqual(scrolled[0].h, 40);
    g.frame(); g.tap(F1); g.surfaces.delete(g.env.application_surface);
    g.kb.press(F1); g.frame(); assert.ok(g.c.menu_open && g.c.frozen, 'the freeze works without a picture');
    g.kb.release(F1); g.frame(); g.tap(F1); clean(g);
});

bothTimings('opening and closing repeatedly never leaks a surface or buffer', g => {
    busyScene(g);
    for (let i = 0; i < 50; i++) { g.tap(F1); assert.ok(g.surfaces.size === 2 && g.buffers.size === 1); g.tap(F1); clean(g); }
    g.tap(F1); g.events.CleanUp_0(g.c); clean(g); g.events.CleanUp_0(g.c);
});

bothTimings('putting the picture back never mixes it with the surface underneath', g => {
    busyScene(g); g.frame(); g.tap(F1);
    for (let i = 0; i < 5; i++) { g.frame(); assert.ok(!g.surface(g.env.application_surface).image.includes('blended'), 'drawn with blending off'); }
    assert.ok(g.blend, 'blending is back on for the rest of the game');
    g.blend = false; g.frame(); assert.strictEqual(g.blend, false, 'or left off, if it was off');
});

test('the mod does not use surface_copy, which turns blending on', () => {
    for (const folder of [SRC, path.dirname(PICTURE)]) for (const file of fs.readdirSync(folder)) {
        const code = fs.readFileSync(path.join(folder, file), 'utf8').replace(/\/\/.*/g, '');
        assert.ok(!/\bsurface_copy/.test(code), file);
    }
});
