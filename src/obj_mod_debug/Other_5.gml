// Room End. Wake the game before the room changes, because GameMaker throws
// away persistent instances, such as John, that are still inactive.
// The menu itself never changes room, but a cutscene skip can ask for a new room
// just before the menu opens in the same frame. If the menu is still open, Begin
// Step freezes the new room once it has been drawn.
mod_unfreeze_game();
drawn_room = -1;
