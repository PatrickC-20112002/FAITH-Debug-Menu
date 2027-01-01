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

// Key indexes match the keys array in Create.
if (key_hit[0])
{
    menu_open = !menu_open;
    info_open = false;
    menu_items = main_items;
    menu_index = 0;
}
else if (menu_open)
{
    var count = array_length(menu_items);
    menu_index = (menu_index + key_hit[2] - key_hit[1] + count) mod count;
    
    if (key_hit[3] || key_hit[4])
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
// This stops the same Enter or Space press from affecting the game.
if (menu_open || block_input)
{
    block_input = menu_open || any_key;
    io_clear();
}

// New player instances start with debugInvincible off. Reapply our setting
// each frame, including when god mode is turned off.
for (var i = 0; i < array_length(players); i++)
{
    with (players[i])
    {
        debugInvincible = global.mod_god_mode;
    }
}
