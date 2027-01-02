// Stop the game from reading controller input while the debug menu is open.
//
// io_clear() handles the keyboard, but not gamepads. The builder sends the
// game's five gamepad functions through these wrappers instead. Calls made by
// the debug menu still reach GameMaker's original functions.
//
// Set the block to off when the game starts, before any rooms are loaded.
global.mod_block_gamepad = false;

// Notes and the pause screen deactivate the menu object. In that case this
// check returns false, so controller input keeps working. It also means a
// destroyed menu cannot leave the controller blocked.
function mod_gamepad_blocked()
{
    return instance_exists(obj_mod_debug) && global.mod_block_gamepad;
}

// When the menu is not blocking input, pass the call straight through to
// GameMaker so normal controller behaviour stays the same.
function mod_gamepad_button_check(slot, button)
{
    if (mod_gamepad_blocked())
    {
        return false;
    }
    return gamepad_button_check(slot, button);
}

function mod_gamepad_button_check_pressed(slot, button)
{
    if (mod_gamepad_blocked())
    {
        return false;
    }
    return gamepad_button_check_pressed(slot, button);
}

function mod_gamepad_button_check_released(slot, button)
{
    if (mod_gamepad_blocked())
    {
        return false;
    }
    return gamepad_button_check_released(slot, button);
}

function mod_gamepad_axis_value(slot, axis)
{
    if (mod_gamepad_blocked())
    {
        return 0;
    }
    return gamepad_axis_value(slot, axis);
}

function mod_gamepad_hat_value(slot, hat)
{
    if (mod_gamepad_blocked())
    {
        return 0;
    }
    return gamepad_hat_value(slot, hat);
}
