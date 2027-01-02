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

// Inputs that stay hidden from the game after the menu closes, each until it is
// released. This is only for ones that could do something by accident. John's
// controls come back straight away.
key_hidden = array_create(array_length(keys), false);

// The gamepad wrappers check these before letting input reach the game.
// Start with nothing hidden in case the game has just restarted.
global.mod_block_gamepad = false;
global.mod_hidden_buttons = [];
global.mod_hidden_hat = false;
global.mod_hidden_stick = false;

// Keep track of the last stick direction so holding it doesn't move through
// the menu repeatedly. 0 is centred, then 1-4 are up, down, left and right.
pad_slot = -1;
pad_time = 0;
pad_dpad = [false, false, false, false, false];
pad_stick = 0;
pad_combo = false;      // Stops L3 + R3 from toggling the menu again while held.

// Buttons that do something in the game, rather than move John.
pad_actions = [gp_face1, gp_face2, gp_face3, gp_start];
pad_action_down = [false, false, false, false];
pad_action_hidden = [false, false, false, false];
pad_dpad_hidden = 0;    // The D-pad and stick direction that closed the menu,
pad_stick_hidden = 0;   // or 0. Same numbers as above.

// The game freezes while the menu is open. See mod_freeze.gml.
frozen = false;
frozen_ids = [];
frozen_room = -1;
frozen_speed = 0;
player_name = "NONE";
player_position = "NONE";

// Objects that keep running during a freeze, including their child objects.
// obj_debugBoi updates Steam and notices when a controller is plugged in.
// The screen effects draw the finished picture, so without them the screen would
// be empty. The scanlines and side artwork only draw, and the game's own pause
// keeps them too.
// obj_CH2_chromAb is an older effect that is handled in mod_freeze_game().
keep_active = [obj_mod_debug, obj_debugBoi, obj_SCREENEFFECT, obj_scanlines, obj_scanlinesWhite, obj_MOCK_customBG];

// The picture shown while the game is frozen. See mod_picture.gml.
picture = -1;
picture_buffer = -1;
picture_width = 0;
picture_height = 0;
picture_split = -1;
split_effects = [obj_SCREENEFFECT, obj_CH2_chromAb];
scrolling = [];
drawn_room = -1;

// The screen effects draw at depth -999999. Draw the menu just above them.
menu_depth = -1000000;
