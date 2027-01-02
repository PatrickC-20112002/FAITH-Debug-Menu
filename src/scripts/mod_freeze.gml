// Freeze the game while the debug menu is open.
// FAITH's own pause wakes every instance when it ends, including ones that a
// cutscene had switched off on purpose. We keep a list of the instances we
// switch off instead, and only wake those again.
// Both functions run on obj_mod_debug and use its variables from Create.

// It is safe to call this every frame. It does nothing if already frozen.
function mod_freeze_game()
{
    if (frozen)
    {
        return;
    }

    // Game Info can't look up John once he is switched off, so note his details
    // now. He can't move while the game is frozen, so they stay correct.
    player_name = "NONE";
    player_position = "NONE";
    for (var i = 0; i < array_length(players); i++)
    {
        if (instance_exists(players[i]))
        {
            var player = instance_find(players[i], 0);
            player_name = object_get_name(player.object_index);
            player_position = string(player.x) + ", " + string(player.y);
            break;
        }
    }

    // Save the picture while everything is still active.
    mod_take_picture();

    // with (all) skips instances that are already inactive, so anything the
    // game switched off never gets onto our list.
    var keep = keep_active;
    var ids = [];
    with (all)
    {
        // obj_CH2_chromAb draws the whole screen, so it has to stay on. The one
        // exception is this room, where it reads another object without checking
        // that it exists, which would crash during a freeze.
        var keep_this = (object_index == obj_CH2_chromAb && room != rm_CH2P_faith2Title);
        for (var i = 0; i < array_length(keep); i++)
        {
            if (object_index == keep[i] || object_is_ancestor(object_index, keep[i]))
            {
                keep_this = true;
            }
        }
        if (!keep_this)
        {
            ids[array_length(ids)] = id;
        }
    }

    frozen = true;
    frozen_ids = ids;
    frozen_room = room;
    frozen_speed = room_speed;

    // Finish the list before switching anything off, so the loop above never
    // runs over instances that are changing underneath it.
    for (var i = 0; i < array_length(ids); i++)
    {
        instance_deactivate_object(ids[i]);
    }

    // The game can't stop a rumble while it is frozen, so stop it here. FAITH's
    // pause screen does the same.
    if (pad_slot >= 0)
    {
        gamepad_set_vibration(pad_slot, 0, 0);
    }
}

// This is also safe to call every frame, and from Room End.
function mod_unfreeze_game()
{
    if (!frozen)
    {
        return;
    }

    // Clear the list first. Instances placed in a room get the same ID on every
    // visit, so an old list could wake the wrong things later on.
    var ids = frozen_ids;
    frozen = false;
    frozen_ids = [];
    mod_drop_picture();

    for (var i = 0; i < array_length(ids); i++)
    {
        instance_activate_object(ids[i]);
    }

    // obj_debugBoi keeps running and sets 15 FPS when it can't find John. Most
    // speeds are set again every Step, but not all of Survival's.
    room_speed = frozen_speed;
}
