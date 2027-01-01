// Set up the debug controller when the loading room creates it.

// Keep god mode global so it can survive a controller restart.
// It is not saved to disk, so a fresh launch starts with it off.
if (!variable_global_exists("mod_god_mode"))
{
    global.mod_god_mode = false;
}

menu_open = false;

// Start on the main menu.
main_items = ["GOD MODE", "GAME INFO", "CLOSE"];
info_items = ["BACK"];
menu_items = main_items;
menu_index = 0;
info_open = false;

// Each chapter has its own John object, including the prologue and Survival.
// All five already have the debugInvincible flag.
players = [obj_CH1_john, obj_CH2_john, obj_CH2P_john, obj_john, obj_survivalJohn];

// Track which menu keys are held and which were just pressed.
keys = [
    vk_f1,
    vk_up,
    vk_down,
    vk_enter,
    vk_space,
    ord("W"),
    ord("S"),
    vk_escape,
    vk_backspace,
    ord("A"),
    ord("D"),
    vk_left,
    vk_right
];

key_down = array_create(array_length(keys), false);
key_hit = array_create(array_length(keys), false);
block_input = false;

// The screen effects draw at depth -999999. Draw the menu just above them.
menu_depth = -1000000;
