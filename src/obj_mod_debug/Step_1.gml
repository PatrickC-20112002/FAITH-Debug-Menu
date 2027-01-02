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
for (var i = 0; i < array_length(keys); i++)
{
    var was_down = key_down[i];
    key_down[i] = keyboard_check_direct(keys[i]);
    key_hit[i] = keyboard_check_pressed(keys[i]) && (!was_down || keyboard_check_released(keys[i]));
}

// Use the same controller slot as FAITH. The game stores the slot as text,
// and -1 means there isn't a connected controller.
var slot = real(global.GPSLOT);
if (slot < 0 || !gamepad_is_connected(slot))
{
    slot = -1;
}

// Don't treat buttons as new presses if the controller has just reconnected
// or the menu object has started running again after a note or pause screen.
var pad_resumed = (slot != pad_slot || current_time - pad_time > 250);
pad_slot = slot;
pad_time = current_time;

// Stop hiding anything that was already released in the last frame. Waiting for
// that extra frame also hides the release itself, which some scenes react to.
for (var i = 0; i < array_length(pad_actions); i++)
{
    pad_action_hidden[i] = pad_action_hidden[i] && pad_action_down[i];
    pad_action_down[i] = (slot >= 0) && gamepad_button_check(slot, pad_actions[i]);
}
if (!pad_dpad[pad_dpad_hidden])
{
    pad_dpad_hidden = 0;
}

var pad_toggle = false;
var pad_select = false;
var pad_back = false;
var pad_move = [false, false, false, false, false];
var stick_move = 0;

if (slot < 0)
{
    pad_dpad = [false, false, false, false, false];
    pad_stick = 0;
    pad_stick_hidden = 0;
    pad_combo = false;
}
else
{
    // Use the same button layout as scr_UT_GPprofile. Slots 0-3 are XInput and
    // the higher slots are DirectInput. Check the slot here because FAITH only
    // sets its own button profile when a controller is first connected.
    var select_button = (slot < 4) ? gp_face1 : gp_face2;
    var back_button = (slot < 4) ? gp_face2 : gp_face3;
    pad_select = gamepad_button_check_pressed(slot, select_button) && !pad_resumed;
    pad_back = gamepad_button_check_pressed(slot, back_button) && !pad_resumed;

    // Only toggle once when both stick clicks are held. At 15 FPS they might
    // not be pressed on the same frame, so either one can be pressed first.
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

    // DirectInput reports the D-pad as a hat value rather than separate buttons.
    // These directions use the same values as FAITH's hat-check scripts.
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
        // If a diagonal is pressed, use up or down instead of also going left or right.
        pad_move[i] = dpad[i] && !pad_dpad[i] && !pad_resumed && (i <= 2 || !(dpad[1] || dpad[2]));
    }
    pad_dpad = dpad;

    // FAITH has already applied its deadzone to these values. Start moving once
    // the stick passes 0.5, then wait until it drops below 0.3 before accepting
    // another direction. This helps stop stick drift causing repeated movement.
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

    // Only move once for each stick push. To change to a different direction,
    // the stick normally has to return to centre first. A quick flick to the
    // opposite direction is still allowed.
    var opposite = [0, 2, 1, 4, 3];
    if (stick != 0 && (pad_stick == 0 || stick == opposite[pad_stick]))
    {
        pad_stick = stick;
        pad_stick_hidden = 0; // A new push belongs to the game
        // Pressing L3 or R3 can slightly move the stick, so don't navigate from it.
        if (!pad_resumed && !left_click && !right_click)
        {
            pad_move[stick] = true;
            stick_move = stick;
        }
    }
    else if (max(abs(stick_h), abs(stick_v)) < 0.3)
    {
        pad_stick = 0;
    }

    // The stick is let go when it is centred or pointing somewhere else.
    if ((stick_h == 0 && stick_v == 0) || (stick != 0 && stick != pad_stick_hidden))
    {
        pad_stick_hidden = 0;
    }
}

// Key indexes match the keys array in Create.
var was_open = menu_open;
var toggled = key_hit[0] || pad_toggle;
if (toggled)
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

// Room End normally clears the list before a room change. If it ever didn't, the
// IDs belong to the old room, so forget them rather than wake the wrong things.
if (frozen && room != frozen_room)
{
    frozen = false;
    frozen_ids = [];
    mod_drop_picture();
}

// Keep the freeze matched to the menu, however it was opened or closed.
// Doing this in Begin Step stops the game before its alarms, Step and collisions.
// A new room has to be drawn once first, or we would save a picture of the old one.
if (menu_open)
{
    if (frozen || drawn_room == room)
    {
        mod_freeze_game();
    }
}
else
{
    mod_unfreeze_game();
}

if (was_open && !menu_open)
{
    // Work out what to hide after closing. Up and down are never hidden, and left
    // and right only if nothing else closed the menu. Waiting for every input to be let go
    // would leave John stuck if a new one is pressed before the old one is released.
    var by_button = toggled || key_hit[3] || key_hit[4] || key_hit[7] || key_hit[8] || pad_select || pad_back;
    var walking = array_create(256, false);
    for (var i = 0; i < array_length(keys); i++)
    {
        var up_down = (i == 1 || i == 2 || i == 5 || i == 6);
        var left_right = (i >= 9);
        if (left_right)
        {
            key_hidden[i] = key_hit[i] && !by_button;
        }
        else
        {
            key_hidden[i] = (key_down[i] || key_hit[i]) && !up_down;
        }
        walking[keys[i]] = (up_down || left_right) && key_down[i] && !key_hidden[i];
    }

    // Clear everything else the keyboard did this frame. io_clear() would also
    // forget the keys John is walking with, and Windows only repeats the last one.
    for (var i = 8; i < 256; i++)
    {
        if (!walking[i])
        {
            keyboard_clear(i);
        }
    }

    for (var i = 0; i < array_length(pad_actions); i++)
    {
        pad_action_hidden[i] = pad_action_down[i];
    }
    if (!by_button)
    {
        pad_stick_hidden = (stick_move >= 3) ? stick_move : 0;
        for (var i = 3; i <= 4; i++)
        {
            if (pad_move[i] && pad_dpad[i])
            {
                pad_dpad_hidden = i;
            }
        }
    }
}
else if (menu_open)
{
    // Nothing that reads the keyboard is running during a freeze, so leave the keys
    // alone and they are still correct when the menu closes. A new room runs for a
    // frame before it freezes, so hide them from that.
    if (!frozen)
    {
        io_clear();
    }
}
else
{
    for (var i = 0; i < array_length(keys); i++)
    {
        if (key_hidden[i])
        {
            keyboard_clear(keys[i]);
            key_hidden[i] = key_down[i];
        }
    }
}

// io_clear() and keyboard_clear() only handle the keyboard. Tell the gamepad
// wrappers what to hide as well.
var hidden = [];
for (var i = 0; i < array_length(pad_actions); i++)
{
    if (pad_action_hidden[i])
    {
        hidden[array_length(hidden)] = pad_actions[i];
    }
}
if (pad_dpad_hidden != 0)
{
    hidden[array_length(hidden)] = (pad_dpad_hidden == 3) ? gp_padl : gp_padr;
}
global.mod_hidden_buttons = hidden;
global.mod_hidden_hat = (pad_dpad_hidden != 0);
global.mod_hidden_stick = (pad_stick_hidden != 0);
global.mod_block_gamepad = menu_open;

// New player instances start with debugInvincible off. Reapply our setting
// each frame, including when god mode is turned off. John is skipped while he is
// frozen, and gets the setting as soon as the menu closes.
for (var i = 0; i < array_length(players); i++)
{
    with (players[i])
    {
        debugInvincible = global.mod_god_mode;
    }
}
