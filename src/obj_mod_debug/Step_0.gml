// Apply god mode again in case John was created during Step.
// Otherwise he could start with it off just before collisions are checked.
for (var i = 0; i < array_length(players); i++)
{
    with (players[i])
    {
        debugInvincible = global.mod_god_mode;
    }
}
