// Stop FAITH from reading the controller while the debug menu is open.
// io_clear() only handles the keyboard, so the builder redirects the game's
// five controller functions through these wrappers. The menu can still call
// the original GameMaker functions to read the controller itself.
// Start with controller input unblocked when the game launches.
global.mod_block_gamepad = false;

// What is still hidden just after the menu closes. Begin Step works this out.
global.mod_hidden_buttons = [];
global.mod_hidden_hat = false;
global.mod_hidden_stick = false;

// Notes and the pause screen deactivate the menu object, so this check lets
// controller input through while either of those screens is open. It also
// means a destroyed menu can't leave controller input blocked.
function mod_gamepad_blocked()
{
    return instance_exists(obj_mod_debug) && global.mod_block_gamepad;
}

// The button that closed the menu stays hidden until it is released, but every
// other button works.
function mod_gamepad_button_hidden(button)
{
    if (mod_gamepad_blocked())
    {
        return true;
    }
    for (var i = 0; i < array_length(global.mod_hidden_buttons); i++)
    {
        if (global.mod_hidden_buttons[i] == button)
        {
            return instance_exists(obj_mod_debug);
        }
    }
    return false;
}

// If the menu isn't blocking input, let the original GameMaker function
// handle the call as usual.
function mod_gamepad_button_check(slot, button)
{
    if (mod_gamepad_button_hidden(button))
    {
        return false;
    }
    return gamepad_button_check(slot, button);
}

function mod_gamepad_button_check_pressed(slot, button)
{
    if (mod_gamepad_button_hidden(button))
    {
        return false;
    }
    return gamepad_button_check_pressed(slot, button);
}

function mod_gamepad_button_check_released(slot, button)
{
    if (mod_gamepad_button_hidden(button))
    {
        return false;
    }
    return gamepad_button_check_released(slot, button);
}

function mod_gamepad_axis_value(slot, axis)
{
    if (mod_gamepad_blocked() || (global.mod_hidden_stick && instance_exists(obj_mod_debug)))
    {
        return 0;
    }
    return gamepad_axis_value(slot, axis);
}

function mod_gamepad_hat_value(slot, hat)
{
    if (mod_gamepad_blocked() || (global.mod_hidden_hat && instance_exists(obj_mod_debug)))
    {
        return 0;
    }
    return gamepad_hat_value(slot, hat);
}
