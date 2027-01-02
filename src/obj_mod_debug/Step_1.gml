// Read the menu keys before the game handles keyboard input.

// Check for duplicate controllers here in case a paused instance comes back.
if (instance_find(obj_mod_debug, 0) != id)
{
    instance_destroy();
    exit;
}

if (depth != menu_depth)
{
    depth = menu_depth;
}

// io_clear() forgets held keys, which can make Windows key repeat look like
// a fresh press. Track the physical key too so holding F1 only toggles once.
var any_key = false;
for (var i = 0; i < array_length(keys); i++)
{
    var was_down = key_down[i];
    key_down[i] = keyboard_check_direct(keys[i]);
    key_hit[i] = keyboard_check_pressed(keys[i]) && (!was_down || keyboard_check_released(keys[i]));
    if (was_down || key_down[i])
    {
        any_key = true;
    }
}

// Follow the controller FAITH is already using. Its slot is stored as text;
// -1 means no controller is connected.
var slot = real(global.GPSLOT);
if (slot < 0 || !gamepad_is_connected(slot))
{
    slot = -1;
}

// Ignore buttons that were already held when the controller reconnects or
// this object starts running again after a note or pause screen.
var pad_resumed = (slot != pad_slot || current_time - pad_time > 250);
pad_slot = slot;
pad_time = current_time;

var pad_toggle = false;
var pad_select = false;
var pad_back = false;
var pad_move = [false, false, false, false, false];
var held = false;

if (slot < 0)
{
    pad_dpad = [false, false, false, false, false];
    pad_stick = 0;
    pad_stick_used = false;
    pad_combo = false;
}
else
{
    // Same button profiles as scr_UT_GPprofile: slots 0-3 are XInput, the rest
    // DirectInput. Work it out from the slot because the game only updates its
    // own profile when a controller is first connected.
    var select_button = (slot < 4) ? gp_face1 : gp_face2;
    var back_button = (slot < 4) ? gp_face2 : gp_face3;
    pad_select = gamepad_button_check_pressed(slot, select_button) && !pad_resumed;
    pad_back = gamepad_button_check_pressed(slot, back_button) && !pad_resumed;

    // Count L3 + R3 once, then wait for both to be released. They rarely go down
    // in the same frame at 15 FPS, so either one can be first.
    var left_click = gamepad_button_check(slot, gp_stickl);
    var right_click = gamepad_button_check(slot, gp_stickr);
    if (left_click && right_click)
    {
        pad_toggle = !pad_combo && !pad_resumed;
        pad_combo = true;
    }
    else if (!left_click && !right_click)
    {
        pad_combo = false;
    }

    // DirectInput reports the D-pad through the hat instead of separate buttons.
    // These values match the checks in scr_UT_checkHatU/D/L/R.
    var hat = gamepad_hat_value(slot, 0);
    var dpad = [
        false,
        hat == 1 || hat == 3 || hat == 9,
        hat == 4 || hat == 6 || hat == 12,
        hat == 8 || hat == 9 || hat == 12,
        hat == 2 || hat == 3 || hat == 6
    ];
    if (slot < 4)
    {
        dpad[1] = dpad[1] || gamepad_button_check(slot, gp_padu);
        dpad[2] = dpad[2] || gamepad_button_check(slot, gp_padd);
        dpad[3] = dpad[3] || gamepad_button_check(slot, gp_padl);
        dpad[4] = dpad[4] || gamepad_button_check(slot, gp_padr);
    }
    for (var i = 1; i <= 4; i++)
    {
        // Give up and down priority on diagonals so they do not trigger left or right.
        pad_move[i] = dpad[i] && !pad_dpad[i] && !pad_resumed && (i <= 2 || !(dpad[1] || dpad[2]));
        held = held || dpad[i];
    }
    pad_dpad = dpad;

    // The game's own deadzone setting is already applied to these values.
    // Like the game's menus, react past 0.5, but only reset below 0.3 so a
    // shaky stick cannot repeat.
    var stick_h = gamepad_axis_value(slot, gp_axislh);
    var stick_v = gamepad_axis_value(slot, gp_axislv);
    var stick = 0;
    if (max(abs(stick_h), abs(stick_v)) > 0.5)
    {
        if (abs(stick_h) > abs(stick_v))
        {
            stick = (stick_h < 0) ? 3 : 4;
        }
        else
        {
            stick = (stick_v < 0) ? 1 : 2;
        }
    }

    // One action per push. Rolling to another direction needs the centre first,
    // but a quick flick to the opposite side can pass it between two frames.
    var opposite = [0, 2, 1, 4, 3];
    if (stick != 0 && (pad_stick == 0 || stick == opposite[pad_stick]))
    {
        pad_stick = stick;
        // Clicking L3 or R3 can nudge the stick, so ignore that movement.
        if (!pad_resumed && !left_click && !right_click)
        {
            pad_move[stick] = true;
            pad_stick_used = pad_stick_used || menu_open;
        }
    }
    else if (max(abs(stick_h), abs(stick_v)) < 0.3)
    {
        pad_stick = 0;
    }
    if (stick_h == 0 && stick_v == 0)
    {
        pad_stick_used = false;
    }

    // Everything that has to be released before the game gets the controller
    // back. A stick that only moved John does not count, so he can keep walking.
    held = held || pad_stick_used || left_click || right_click;
    var buttons = [gp_face1, gp_face2, gp_face3, gp_start, gp_padu, gp_padd, gp_padl, gp_padr];
    for (var i = 0; i < array_length(buttons); i++)
    {
        held = held || gamepad_button_check(slot, buttons[i]);
    }
}

// Key indexes match the keys array in Create.
if (key_hit[0] || pad_toggle)
{
    menu_open = !menu_open;
    info_open = false;
    menu_items = main_items;
    menu_index = 0;
}

else if (menu_open)
{
    var count = array_length(menu_items);

    var move_up = key_hit[1] || key_hit[5] || pad_move[1];
    var move_down = key_hit[2] || key_hit[6] || pad_move[2];

    menu_index = (menu_index + move_down - move_up + count) mod count;

    var go_back = key_hit[7] || key_hit[8] || key_hit[9] || key_hit[11] || pad_back || pad_move[3];

    if (go_back)
    {
        if (info_open)
        {
            info_open = false;
            menu_items = main_items;
            menu_index = 1;
        }
        else
        {
            menu_open = false;
        }
    }

    else if (key_hit[3] || key_hit[4] || key_hit[10] || key_hit[12] || pad_select || pad_move[4])
    {
        switch (menu_items[menu_index])
        {
            case "GOD MODE":
                global.mod_god_mode = !global.mod_god_mode;
                break;

            case "GAME INFO":
                info_open = true;
                menu_items = info_items;
                menu_index = 0;
                break;

            case "BACK":
                info_open = false;
                menu_items = main_items;
                menu_index = 1; // Return to Game Info
                break;

            case "CLOSE":
                menu_open = false;
                break;
        }
    }
}

// Keep blocking input until the keys are released, even after closing the menu.
// This stops the key that closed the menu from affecting the game.
if (menu_open || block_input)
{
    block_input = menu_open || any_key;
    io_clear();
}

// io_clear() only handles keyboard input. The controller gate blocks gamepad
// input too, and stays on through the release frame so scenes cannot react to it.
block_pad = menu_open || (block_pad && (held || pad_held));
pad_held = held;
global.mod_block_gamepad = block_pad;

// New player instances start with debugInvincible off. Reapply our setting
// each frame, including when god mode is turned off.
for (var i = 0; i < array_length(players); i++)
{
    with (players[i])
    {
        debugInvincible = global.mod_god_mode;
    }
}
