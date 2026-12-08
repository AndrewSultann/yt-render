<?php
// One-off: paintings for "The Emperor Who Blinded an Army". First run starts the kie.ai tasks; later runs print their state.
$style = 'Baroque oil painting in the style of Caravaggio and Rembrandt, dramatic chiaroscuro, one warm light source, deep dark background, rich earthy colours, visible brushwork and canvas texture, museum masterpiece, vertical 9:16 composition, no text, no letters, no watermark. Non-graphic: no blood, no wounds. ';
$basil = 'Emperor Basil II: a stern Byzantine emperor in his fifties, dark curly beard with grey streaks, piercing dark eyes, gold lamellar armour, deep purple cloak, jewelled gold crown';
$samuel = 'Tsar Samuel of Bulgaria: an old king in his seventies, long white beard, fur-lined dark red robe, simple gold crown';
$scenes = [
  "$basil, half his face in deep shadow, staring straight at the viewer out of total darkness.",
  "$basil seated on a carved throne in a dark palace hall, lit by a single candle, cold expression.",
  'A misty Balkan mountain pass at dawn, two armies with Byzantine and Bulgarian banners facing each other across a valley, tiny figures, vast mountains.',
  'Byzantine soldiers in armour pouring over a forested ridge behind a long wooden wall of logs in a narrow mountain gorge, battle dust, low sun.',
  'Endless rows of kneeling medieval prisoners in a dusty mountain valley, heads bowed, guarded by Byzantine spearmen, evening light.',
  "$basil standing on a rocky rise above the valley, cloak moving in the wind, unreadable face, prisoners far below.",
  "Close-up of the gloved hand of $basil raised in a slow, final command, a frightened scribe frozen mid-word behind him in candlelight.",
  'A medieval Bulgarian soldier with a cloth bandage over both eyes, his hand resting on the shoulder of another man who has a cloth over only one eye and looks ahead, guiding him, mountain light.',
  'A long column of medieval soldiers with cloth bandages over their eyes, each holding the shoulder of the man in front, walking into misty mountains, seen from behind.',
  'Silhouettes of a long column of bandaged soldiers crossing a high mountain ridge under a blood-orange sky, small against the landscape.',
  "$samuel standing at the stone gate of a mountain fortress, gripping the stone wall, looking out into the distance with dread.",
  "$samuel collapsing backwards into the arms of two guards at the fortress gate, his crown slipping from his head, faces of shock.",
  'A candlelit stone chamber, a dead king lying on a bed under a heavy dark cloth, a single candle burning low, a crown resting on a table, silence.',
  'Byzantine purple and gold banners raised over a captured Bulgarian mountain fortress at sunset, soldiers on the walls.',
  "$basil, older now, crowned and triumphant in gold, half his face lit, standing before golden church mosaics.",
  "Extreme close-up of the eyes of $basil in deep shadow, intense and cold.",
];
$k = 'basil_tasks';
$t = json_decode((string)Db::getKv($k), true);
if (!$t) {
  $t = [];
  foreach ($scenes as $s) {
    $t[] = Kie::create('nano-banana-2', ['prompt' => $style . $s, 'aspect_ratio' => '9:16', 'resolution' => '1K', 'output_format' => 'png']);
  }
  Db::setKv($k, json_encode($t));
  echo "started ", count($t), "\n";
}
foreach ($t as $i => $id) {
  $s = Kie::status($id);
  echo $i + 1, ' ', $s['state'], ' ', $s['url'], ' ', $s['error'], "\n";
}
