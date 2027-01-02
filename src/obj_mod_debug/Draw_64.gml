// Draw in screen space so the menu stays put when the camera moves.
if (!menu_open)
{
    exit;
}

// Save the draw settings so we do not change how the rest of the game looks.
var old_font = draw_get_font();
var old_color = draw_get_color();
var old_alpha = draw_get_alpha();
var old_halign = draw_get_halign();
var old_valign = draw_get_valign();

// The usual GUI is 1920x1080, including the side artwork.
// Keep the panel inside the centred 1296x1080 play area.
var gui_width = display_get_gui_width();
var gui_height = display_get_gui_height();
var play_width = min(gui_width, gui_height * 1296 / 1080);
var ui = gui_height / 1080;

// Scale from 1080p and round the panel geometry to whole pixels.
// At 1080p the text uses 3-pixel strokes and the hints use 2.
var block = max(1, round(4 * ui));
var text_scale = 0.75 * ui;
var hint_scale = 0.5 * ui;
var margin = round(48 * ui);
var pad = round(40 * ui);
var line = round(60 * ui);
var gutter = block * 10;

// Use the upright font so coordinates and room names are easier to read.
draw_set_font(fnt_JP);
draw_set_halign(fa_left);
draw_set_valign(fa_top);
draw_set_alpha(1);

// Info rows are read-only. Add the selectable options underneath them.
var title = "DEBUG MENU";
var hint = "F1 OR L3+R3: CLOSE";
var labels = [];
var values = [];
var colors = [];
var rows = 0;

if (info_open)
{
    title = "GAME INFO";
    
    var player = noone;
    for (var i = 0; i < array_length(players); i++)
    {
        if (instance_exists(players[i]))
        {
            player = instance_find(players[i], 0);
            break;
        }
    }
    
    var player_name = "NONE";
    var player_position = "NONE";
    if (player != noone)
    {
        player_name = object_get_name(player.object_index);
        player_position = string(player.x) + ", " + string(player.y);
    }
    
    labels = ["ROOM", "PLAYER", "POSITION", "SPEED"];
    values = [room_get_name(room), player_name, player_position, string(room_speed) + " FPS"];
    colors = [c_aqua, c_aqua, c_aqua, c_aqua];
    rows = 4;
}

var first_item = rows;
for (var i = 0; i < array_length(menu_items); i++)
{
    labels[rows] = menu_items[i];
    values[rows] = "";
    colors[rows] = c_white;
    if (menu_items[i] == "GOD MODE")
    {
        values[rows] = global.mod_god_mode ? "ON" : "OFF";
        colors[rows] = global.mod_god_mode ? c_lime : c_red;
    }
    rows++;
}

// Make room for long room names, values and the controls hint.
var value_offset = gutter + ceil(string_width("POSITION   ") * text_scale);
var inner_width = ceil(string_width(hint) * hint_scale);
for (var i = 0; i < rows; i++)
{
    inner_width = max(inner_width, value_offset + ceil(string_width(values[i]) * text_scale));
}

// Leave some space between the game info and Back.
var gap = (first_item > 0) ? round(line / 2) : 0;
var left = round((gui_width - play_width) / 2) + margin;
var top = margin;
var right = left + inner_width + (pad * 2);
var bottom = top + (pad * 2) + (line * (rows + 2)) + gap;

// Rectangle edges include the last pixel. Subtract 1 to get the right size.
// Draw black over maroon to make the thin border.
draw_set_color(c_maroon);
draw_rectangle(left, top, right - 1, bottom - 1, false);
draw_set_color(c_black);
draw_rectangle(left + block, top + block, right - block - 1, bottom - block - 1, false);

var tx = left + pad;
var ty = top + pad;
draw_set_color(c_red);
draw_text_transformed(tx + gutter, ty, title, text_scale, text_scale, 0);
ty += line + round(line / 4);

for (var i = 0; i < rows; i++)
{
    if (i == first_item)
    {
        ty += gap;
    }
    
    if (i == first_item + menu_index)
    {
        // Draw the cross from two rectangles and centre it on the text.
        var cy = ty + round(27 * text_scale - 3.5 * block);
        draw_set_color(c_yellow);
        draw_rectangle(tx + (block * 2), cy, tx + (block * 3) - 1, cy + (block * 7) - 1, false);
        draw_rectangle(tx, cy + (block * 2), tx + (block * 5) - 1, cy + (block * 3) - 1, false);
    }
    
    draw_set_color(c_white);
    draw_text_transformed(tx + gutter, ty, labels[i], text_scale, text_scale, 0);
    draw_set_color(colors[i]);
    draw_text_transformed(tx + value_offset, ty, values[i], text_scale, text_scale, 0);
    ty += line;
}

draw_set_color(c_gray);
draw_text_transformed(tx + gutter, bottom - pad - round(54 * hint_scale), hint, hint_scale, hint_scale, 0);

draw_set_font(old_font);
draw_set_color(old_color);
draw_set_alpha(old_alpha);
draw_set_halign(old_halign);
draw_set_valign(old_valign);
