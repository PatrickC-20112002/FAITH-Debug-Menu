// Keep the last picture of the game on screen while the debug menu is open.
// FAITH draws the room, side artwork and scanlines onto application_surface.
// After that, the chosen screen effect draws that surface to the window, or
// GameMaker does it if effects are turned off. We put a saved copy back into
// application_surface before that happens, so the game still handles the effect,
// scaling and position itself and the result looks the same.
// These functions run on obj_mod_debug and use its variables from Create.

// Call this from Begin Step, before anything is switched off. At that point
// application_surface still holds the last frame, without the menu on it.
function mod_take_picture()
{
    mod_drop_picture();

    if (surface_exists(application_surface))
    {
        picture_width = surface_get_width(application_surface);
        picture_height = surface_get_height(application_surface);

        // Surfaces can be lost at any time, so keep a second copy in a buffer.
        // Each pixel takes up 4 bytes.
        picture_buffer = buffer_create(picture_width * picture_height * 4, buffer_fixed, 1);
        buffer_get_surface(picture_buffer, application_surface, 0);
    }

    // The colour split effect picks a random offset while something scary is
    // happening. Remember the one that was on screen.
    for (var i = 0; i < array_length(split_effects); i++)
    {
        var effect = instance_find(split_effects[i], 0);
        if (effect != noone && variable_instance_exists(effect, "redChannelOffset"))
        {
            picture_split = effect.redChannelOffset;
        }
    }

    // Scrolling backgrounds belong to the room, so they keep moving when the
    // instances are switched off. Stop them so they don't jump on closing.
    var layers = layer_get_all();
    for (var i = 0; i < array_length(layers); i++)
    {
        var hspd = layer_get_hspeed(layers[i]);
        var vspd = layer_get_vspeed(layers[i]);
        if (hspd != 0 || vspd != 0)
        {
            scrolling[array_length(scrolling)] = [layers[i], hspd, vspd];
            layer_hspeed(layers[i], 0);
            layer_vspeed(layers[i], 0);
        }
    }
}

// Call this from Post Draw. The room has just been drawn without its instances,
// but nothing has reached the window yet.
function mod_show_picture()
{
    if (picture_buffer == -1 || !surface_exists(application_surface))
    {
        return;
    }

    if (!surface_exists(picture))
    {
        picture = surface_create(picture_width, picture_height);
        buffer_set_surface(picture_buffer, picture, 0);
    }

    // Blending has to be off so the picture replaces what is underneath, including
    // its transparency. The scanlines leave the surface slightly see-through, so
    // mixing the two makes them darker. Don't use surface_copy() here: in this
    // GameMaker version it turns blending on for most surfaces.
    // The size only matters if application_surface changes, which FAITH never does.
    var old_blend = gpu_get_blendenable();
    gpu_set_blendenable(false);
    surface_set_target(application_surface);
    draw_surface_stretched_ext(picture, 0, 0, surface_get_width(application_surface), surface_get_height(application_surface), c_white, 1);
    surface_reset_target();
    gpu_set_blendenable(old_blend);

    // The effect picked a new offset in its Step, so set the old one again
    // before it draws.
    for (var i = 0; i < array_length(split_effects); i++)
    {
        var effect = instance_find(split_effects[i], 0);
        if (picture_split != -1 && effect != noone && variable_instance_exists(effect, "redChannelOffset"))
        {
            effect.redChannelOffset = picture_split;
        }
    }
}

// Free the picture and start the backgrounds again. Safe to call at any time.
function mod_drop_picture()
{
    if (surface_exists(picture))
    {
        surface_free(picture);
    }
    if (picture_buffer != -1)
    {
        buffer_delete(picture_buffer);
    }
    picture = -1;
    picture_buffer = -1;
    picture_split = -1;

    var layers = scrolling;
    scrolling = [];
    for (var i = 0; i < array_length(layers); i++)
    {
        if (layer_exists(layers[i][0]))
        {
            layer_hspeed(layers[i][0], layers[i][1]);
            layer_vspeed(layers[i][0], layers[i][2]);
        }
    }
}
