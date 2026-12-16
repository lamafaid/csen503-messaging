// Emoji data for the picker: categories, each emoji with search words, plus "recently used".
// (Plain single emoji only, so they look right on every phone and laptop.)

const EMOJI_CATEGORIES = [
  { id: "smileys", icon: "😀", name: "Smileys", list: "😀 grin happy|😃 smile happy|😄 laugh happy|😁 beam grin|😆 laughing lol|😅 sweat relief|😂 joy tears lol funny|🤣 rofl funny|🙂 smile|🙃 upside down|😉 wink|😊 blush happy|😇 angel halo|🥰 love hearts adore|😍 heart eyes love|🤩 star struck wow|😘 kiss love|😗 kiss|😚 kiss|😋 yum tasty|😛 tongue|😜 wink tongue crazy|🤪 zany crazy|😝 tongue squint|🤑 money rich|🤗 hug|🤭 oops giggle|🤫 shh quiet secret|🤔 thinking hmm|🤐 zipper quiet|😐 neutral|😑 expressionless|😶 silent|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace|😌 relieved calm|😔 sad pensive|😪 sleepy|🤤 drool|😴 sleep tired|😷 mask sick|🤒 sick fever|🤕 hurt injured|🤢 nauseated sick|🤮 vomit|🥵 hot|🥶 cold freezing|🥴 woozy dizzy|😵 dizzy|🤯 mind blown|🤠 cowboy|🥳 party celebrate|😎 cool sunglasses|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 frown|😮 wow surprised|😯 hushed|😲 astonished shock|😳 flushed embarrassed|🥺 pleading puppy|😦 frown|😧 anguish|😨 scared fear|😰 anxious sweat|😥 sad relieved|😢 cry sad|😭 sob crying|😱 scream fear|😖 confounded|😣 persevere|😞 disappointed|😓 downcast sweat|😩 weary tired|😫 tired|🥱 yawn bored|😤 triumph huff|😡 angry mad|😠 angry|🤬 swearing cursing angry|😈 devil imp|👿 angry imp|💀 skull dead|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot" },
  { id: "gestures", icon: "👍", name: "Gestures", list: "👍 thumbs up like yes ok|👎 thumbs down dislike no|👌 ok perfect|✌️ peace victory|🤞 fingers crossed luck|🤟 love you|🤘 rock metal|🤙 call me|👈 left point|👉 right point|👆 up point|👇 down point|☝️ one point|✋ hand stop high five|🤚 raised back hand|🖐️ hand fingers|🖖 vulcan spock|👋 wave hello bye|🤝 handshake deal|🙏 pray thanks please|👏 clap applause|🙌 hooray praise|👐 open hands|🤲 palms|💪 muscle strong flex|🦾 mechanical arm|✍️ writing|🤳 selfie|💅 nail polish|👀 eyes look|👁️ eye|👂 ear|👃 nose|👄 mouth lips|🧠 brain smart|🦷 tooth|👅 tongue|👶 baby|🧒 child|👦 boy|👧 girl|👨 man|👩 woman|🧓 old person|👑 crown queen king|🎩 top hat|🧢 cap|👓 glasses|🕶️ sunglasses|👔 shirt tie|👗 dress|👟 sneaker shoe|🎒 backpack" },
  { id: "hearts", icon: "❤️", name: "Hearts", list: "❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart sad|❣️ heart exclamation|💕 two hearts|💞 revolving hearts|💓 beating heart|💗 growing heart|💖 sparkling heart|💘 heart arrow cupid|💝 heart gift ribbon|💟 heart decoration|💋 kiss mark|💯 hundred perfect|💢 anger|💥 boom collision|💫 dizzy star|💦 sweat water drops|💨 dash wind|💬 speech bubble|💭 thought|💤 zzz sleep|✨ sparkles magic|⭐ star|🌟 glowing star|🔥 fire hot lit|⚡ lightning zap|🎉 party popper celebrate|🎊 confetti" },
  { id: "animals", icon: "🐶", name: "Animals", list: "🐶 dog puppy|🐱 cat kitten|🐭 mouse|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🙈 see no evil monkey|🙉 hear no evil|🙊 speak no evil|🐔 chicken|🐧 penguin|🐦 bird|🐤 chick|🦆 duck|🦅 eagle|🦉 owl|🦇 bat|🐺 wolf|🐗 boar|🐴 horse|🦄 unicorn|🐝 bee|🐛 bug caterpillar|🦋 butterfly|🐌 snail|🐞 ladybug|🐜 ant|🐢 turtle|🐍 snake|🦎 lizard|🐙 octopus|🦑 squid|🦀 crab|🐠 fish|🐟 fish|🐬 dolphin|🐳 whale|🦈 shark|🐊 crocodile|🐘 elephant|🦒 giraffe|🐪 camel|🌵 cactus|🌲 tree|🌴 palm tree|🌱 seedling|🍀 clover luck|🌸 blossom flower|🌹 rose|🌻 sunflower|🌼 daisy|🍁 maple leaf" },
  { id: "food", icon: "🍕", name: "Food", list: "🍎 apple|🍊 orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🍒 cherries|🍑 peach|🥭 mango|🍍 pineapple|🥥 coconut|🥝 kiwi|🍅 tomato|🥑 avocado|🥕 carrot|🌽 corn|🥔 potato|🍞 bread|🥐 croissant|🧀 cheese|🥚 egg|🍳 cooking egg|🥞 pancakes|🥓 bacon|🍔 burger hamburger|🍟 fries|🍕 pizza|🌭 hot dog|🥪 sandwich|🌮 taco|🌯 burrito|🥗 salad|🍝 pasta spaghetti|🍜 noodles ramen|🍣 sushi|🍤 shrimp|🍦 ice cream|🍩 donut|🍪 cookie|🎂 birthday cake|🍰 cake|🍫 chocolate|🍬 candy|🍭 lollipop|🍿 popcorn|☕ coffee|🍵 tea|🥤 cup drink|🍺 beer|🍷 wine|🥂 cheers champagne|🍹 cocktail|🧃 juice|🥛 milk|🍼 baby bottle" },
  { id: "activity", icon: "⚽", name: "Activity", list: "⚽ soccer football|🏀 basketball|🏈 american football|⚾ baseball|🎾 tennis|🏐 volleyball|🏉 rugby|🎱 pool 8 ball|🏓 ping pong|🏸 badminton|🥊 boxing glove|🥋 martial arts|⛳ golf|🎣 fishing|🎽 running shirt|🛹 skateboard|🏆 trophy winner|🥇 gold medal first|🥈 silver medal|🥉 bronze medal|🎮 video game controller|🕹️ joystick|🎲 dice game|♟️ chess|🎯 dart target|🎳 bowling|🎰 slot machine|🎨 art palette|🎬 movie clapper|🎤 microphone sing|🎧 headphones music|🎸 guitar|🎹 piano keyboard|🥁 drum|🎺 trumpet|🎻 violin|📚 books study|✏️ pencil|📝 memo note|🎓 graduation cap" },
  { id: "travel", icon: "✈️", name: "Travel", list: "🚗 car|🚕 taxi|🚌 bus|🚎 trolleybus|🏎️ race car|🚓 police car|🚑 ambulance|🚒 fire truck|🚲 bike bicycle|🛵 scooter|🏍️ motorcycle|🚂 train|🚆 train|🚇 metro subway|✈️ airplane flight|🛫 takeoff|🛬 landing|🚀 rocket|🛸 ufo|🚁 helicopter|⛵ sailboat|🚤 speedboat|🚢 ship|⚓ anchor|🏠 house home|🏢 office building|🏫 school|🏥 hospital|🏦 bank|🏨 hotel|🏰 castle|🗼 tower|🗽 statue of liberty|⛪ church|🕌 mosque|🌍 earth globe africa|🌎 earth americas|🌏 earth asia|🗺️ map|🏖️ beach|🏝️ island|⛰️ mountain|🌋 volcano|🏕️ camping|🌅 sunrise|🌃 night city|🌈 rainbow|☀️ sun|🌙 moon|⛅ cloud sun|☁️ cloud|🌧️ rain|⛈️ storm|❄️ snow|☃️ snowman" },
  { id: "objects", icon: "💡", name: "Objects", list: "⌚ watch|📱 phone mobile|💻 laptop computer|⌨️ keyboard|🖥️ desktop computer|🖨️ printer|🖱️ mouse|💾 floppy save|📷 camera|📸 camera flash|📹 video camera|🎥 movie camera|📺 tv|📻 radio|⏰ alarm clock|⏳ hourglass|🔋 battery|🔌 plug|💡 light bulb idea|🔦 flashlight|💰 money bag|💵 dollar cash|💳 credit card|💎 gem diamond|🔧 wrench|🔨 hammer|⚙️ gear settings|🔒 lock locked|🔓 unlocked|🔑 key|🔔 bell|📌 pin|📍 location pin|📎 paperclip|✂️ scissors|📦 package box|📧 email|✉️ envelope mail|📢 loudspeaker|📣 megaphone|🎁 gift present|🎈 balloon|🕯️ candle|🧸 teddy bear|🛒 shopping cart|🚪 door|🛏️ bed|🚿 shower|🧼 soap" },
  { id: "symbols", icon: "✅", name: "Symbols", list: "✅ check done yes|❌ cross no wrong|❗ exclamation|❓ question|‼️ double exclamation|⚠️ warning|🚫 prohibited no|⛔ no entry|➕ plus|➖ minus|➗ divide|✖️ multiply|♻️ recycle|✔️ check mark|☑️ ballot check|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|⚫ black circle|⚪ white circle|🔺 red triangle|🔻 down triangle|⬆️ up arrow|⬇️ down arrow|⬅️ left arrow|➡️ right arrow|↩️ return back|🔁 repeat|🔀 shuffle|▶️ play|⏸️ pause|⏹️ stop|🔊 loud speaker volume|🔇 mute|🆗 ok|🆕 new|🆒 cool|🔝 top|🏁 finish flag|🚩 flag|🏳️ white flag|🏴 black flag" },
].map(function (c) {
  return {
    id: c.id,
    icon: c.icon,
    name: c.name,
    emojis: c.list.split("|").map(function (entry) {
      const space = entry.indexOf(" ");
      return { e: entry.slice(0, space), k: entry.slice(space + 1) };
    }),
  };
});

const RECENT_EMOJI_KEY = "chat-recent-emoji";

function recentEmojis() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_EMOJI_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

function rememberEmoji(e) {
  const list = recentEmojis().filter(function (x) { return x !== e; });
  list.unshift(e);
  try {
    localStorage.setItem(RECENT_EMOJI_KEY, JSON.stringify(list.slice(0, 24)));
  } catch (err) { /* storage full: not important */ }
}
