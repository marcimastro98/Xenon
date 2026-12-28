// docs/bit-square/words.js: what the square says, in the site's seven languages. now_ is what a Bit is
// doing at this moment ({name}, and {other} when they are two).
// What it does with its things is act-words.js, their names item-names.js, the profile's words
// bit-profile-words.js: all three must come first.
(() => {
  'use strict';
  const S = (window.BitSquare ||= {});

  const WORDS = {
    en: {
      number: 'Bit #{n}', bornOf: '{number}, hatched on {date}.', born: 'Hatched on {date}.', founder: 'One of the Founders.', house: 'Xenon’s Bit', houseLine: 'Nobody’s Bit: it is here to show what this does.',
      baby: 'Baby', young: 'Young', adult: 'Adult', veteran: 'Veteran', legend: 'Legend',
      tagMine: '{name}, yours', tagNew: '{name}, new', wears: 'It wears', sparks: '{n} Sparks', forSupporters: 'For supporters, {month}',
      tryOn: 'Try it on my Bit', tryAny: 'Try something on it', tryFor: 'Find your Bit to try: {item}.', noBit: 'No Bit yet? One hatches with Xenon, for free', trying: '{name} is trying it.', toShop: 'See it in the shop', support: 'Support Xenon', tryOther: 'Try something else', isMine: 'This one is mine', notMine: 'It isn’t mine', found: 'Found',
      newest: 'Just arrived', pickYours: 'Tap yours', help: 'Not sure of the number? Type its name, its colour or what it wears.', looking: 'Looking among all the Bits.', one: 'Is it this one?', many: '{n} Bits like that.', tooMany: '{n} Bits like that, here are the last ones. Add a colour or something it wears.', none: 'No Bit like that.', show: 'To have yours here, open your Bit’s room in Xenon and turn on “Show it on xenon-app.com”.', notYet: 'Number {n} has not hatched yet.', here: 'Here it is: {name}.', back: 'Welcome back, {name}.', missing: 'Bit #{n} is not on the site. Its owner may have taken it down.', offline: 'The Bits could not get here: Xenon is not answering.', retry: 'Try again', cave: 'It was asleep in the cave, and you found it.',
      count: '{out} are out now, of {all}. The others take turns.', toNight: 'Night', toDay: 'Day',
      now_arrived: '{name} has just arrived by train', now_box: '{name} is sliding down on a cardboard box', now_parade: '{name} goes by, and everyone bows', now_balloon: '{name} is flying over the roofs', now_snowflakes: '{name} vanished in a flurry and came back', now_snowballs: '{name} started a snowball fight', now_ice: '{name} leads the round on the ice', now_fire: '{name} is dancing round the fire', now_ring: '{name} started a ring dance', now_line: '{name} leads the dancing line', now_meet: '{name} is making friends with {other}', now_snowman: '{name} is building a snowman', now_juggle: '{name} is juggling', now_coffee: '{name} is having something hot', now_reading: '{name} is reading in the snow',
      free: 'Free', soon: 'From {month}', sparksName: 'Sparks', byLot: 'Surprise me', stranger: 'Another Bit', sendOut: 'Send it to Bitville', fitName: 'Ready to dress up', fitTap: 'Tap something on the shelves.', billEmpty: 'Nothing on the counter yet.', billEnough: 'The {n} Sparks a supporter gets each month cover it.', billMore: 'With a supporter’s {n} Sparks a month, it takes {m} months.', billSupporter: 'This one comes with supporting Xenon.', billFree: 'All free: it is earned in Xenon.', guest: 'Dressed by you', guestLine: 'You dressed it in the shop. People see yours here when you show it from Xenon.', another: 'Another computer', dressIt: 'Dress it in the shop', bestSoFar: 'Your rarest so far: {n}%', bornHere: 'Hatched so far', thisMonth: 'This month', backToMine: 'My Bit', backToShop: 'Back to the shop',
    },
    it: {
      number: 'Bit n. {n}', bornOf: '{number}, nato il {date}.', born: 'Nato il {date}.', founder: 'Uno dei Fondatori.', house: 'Bit di Xenon', houseLine: 'Non è di nessuno: è qui per far vedere cosa succede.',
      baby: 'Cucciolo', young: 'Giovane', adult: 'Adulto', veteran: 'Veterano', legend: 'Leggenda',
      tagMine: '{name}, il tuo', tagNew: '{name}, nuovo', wears: 'Indossa', sparks: '{n} Scintille', forSupporters: 'Per i sostenitori, {month}',
      tryOn: 'Prova sul mio Bit', tryAny: 'Fagli provare qualcosa', tryFor: 'Trova il tuo Bit per provare: {item}.', noBit: 'Non hai un Bit? Nasce con Xenon, gratis', trying: '{name} sta provando.', toShop: 'Vedilo in bottega', support: 'Sostieni Xenon', tryOther: 'Prova altro', isMine: 'Questo è il mio', notMine: 'Non è il mio', found: 'Trovati',
      newest: 'Appena arrivati', pickYours: 'Tocca il tuo', help: 'Non sai il numero? Scrivi il nome, il colore o cosa indossa.', looking: 'Cerco tra tutti i Bit.', one: 'È questo?', many: '{n} Bit così.', tooMany: '{n} Bit così, ecco gli ultimi. Aggiungi un colore o qualcosa che indossa.', none: 'Nessun Bit così.', show: 'Per averlo qui, apri la stanza del tuo Bit in Xenon e accendi «Mostralo su xenon-app.com».', notYet: 'Il numero {n} non è ancora nato.', here: 'Eccolo: {name}.', back: 'Bentornato, {name}.', missing: 'Il Bit n. {n} non è sul sito. Forse chi lo ha lo ha tolto.', offline: 'I Bit non sono riusciti ad arrivare: Xenon non risponde.', retry: 'Riprova', cave: 'Dormiva nella grotta e l’hai trovato.',
      count: 'Ora sono fuori in {out} su {all}. Gli altri arrivano a turno.', toNight: 'Notte', toDay: 'Giorno',
      now_arrived: '{name} è appena arrivato col trenino', now_box: '{name} scivola giù su uno scatolone', now_parade: '{name} passa, e tutti si inchinano', now_balloon: '{name} vola sopra i tetti', now_snowflakes: '{name} è sparito in una nevicata ed è riapparso', now_snowballs: '{name} ha cominciato una battaglia a palle di neve', now_ice: '{name} guida il giro sul ghiaccio', now_fire: '{name} balla attorno al fuoco', now_ring: '{name} ha cominciato un girotondo', now_line: '{name} guida la fila che balla', now_meet: '{name} fa amicizia con {other}', now_snowman: '{name} fa un pupazzo di neve', now_juggle: '{name} fa il giocoliere', now_coffee: '{name} beve qualcosa di caldo', now_reading: '{name} legge nella neve',
      free: 'Gratis', soon: 'Da {month}', sparksName: 'Scintille', byLot: 'Vestilo a caso', stranger: 'Un altro Bit', sendOut: 'Mandalo a Bitville', fitName: 'Pronto a vestirsi', fitTap: 'Tocca qualcosa sugli scaffali.', billEmpty: 'Sul bancone non c’è ancora niente.', billEnough: 'Bastano le {n} Scintille che un sostenitore riceve ogni mese.', billMore: 'Con le {n} Scintille al mese di un sostenitore ci vogliono {m} mesi.', billSupporter: 'Questo arriva a chi sostiene Xenon.', billFree: 'Tutto gratis: si guadagna in Xenon.', guest: 'Vestito da te', guestLine: 'L’hai vestito tu in bottega. Il tuo lo vedono tutti qui, se lo mostri da Xenon.', another: 'Un altro computer', dressIt: 'Vestilo in bottega', bestSoFar: 'Il più raro finora: {n}%', bornHere: 'Nati finora', thisMonth: 'Questo mese', backToMine: 'Il mio Bit', backToShop: 'Torna in bottega',
    },
    es: {
      number: 'Bit n.º {n}', bornOf: '{number}, nacido el {date}.', born: 'Nacido el {date}.', founder: 'Uno de los Fundadores.', house: 'Bit de Xenon', houseLine: 'No es de nadie: está aquí para enseñar lo que hace.',
      baby: 'Cría', young: 'Joven', adult: 'Adulto', veteran: 'Veterano', legend: 'Leyenda',
      tagMine: '{name}, el tuyo', tagNew: '{name}, nuevo', wears: 'Lleva', sparks: '{n} Chispas', forSupporters: 'Para quienes apoyan Xenon, {month}',
      tryOn: 'Probar en mi Bit', tryAny: 'Haz que se pruebe algo', tryFor: 'Encuentra tu Bit para probar: {item}.', noBit: '¿No tienes un Bit? Nace con Xenon, gratis', trying: '{name} está probando.', toShop: 'Verlo en la tienda', support: 'Apoyar Xenon', tryOther: 'Probar otra cosa', isMine: 'Este es el mío', notMine: 'No es el mío', found: 'Encontrados',
      newest: 'Recién llegados', pickYours: 'Toca el tuyo', help: '¿No sabes el número? Escribe su nombre, su color o lo que lleva.', looking: 'Buscando entre todos los Bits.', one: '¿Es este?', many: '{n} Bits así.', tooMany: '{n} Bits así, estos son los últimos. Añade un color o algo que lleve.', none: 'Ningún Bit así.', show: 'Para tenerlo aquí, abre la habitación de tu Bit en Xenon y activa «Mostrarlo en xenon-app.com».', notYet: 'El número {n} aún no ha nacido.', here: 'Aquí está: {name}.', back: 'Hola de nuevo, {name}.', missing: 'El Bit n.º {n} no está en el sitio. Puede que su dueño lo haya quitado.', offline: 'Los Bits no han podido llegar: Xenon no responde.', retry: 'Reintentar', cave: 'Dormía en la cueva y lo has encontrado.',
      count: 'Ahora hay {out} fuera de {all}. Los demás se turnan.', toNight: 'Noche', toDay: 'Día',
      now_arrived: '{name} acaba de llegar en el tren', now_box: '{name} se desliza en una caja de cartón', now_parade: '{name} pasa y todos se inclinan', now_balloon: '{name} vuela sobre los tejados', now_snowflakes: '{name} desapareció en una nevada y ha vuelto', now_snowballs: '{name} ha empezado una guerra de bolas de nieve', now_ice: '{name} guía la vuelta sobre el hielo', now_fire: '{name} baila alrededor del fuego', now_ring: '{name} ha empezado un corro', now_line: '{name} guía la fila que baila', now_meet: '{name} se hace amigo de {other}', now_snowman: '{name} hace un muñeco de nieve', now_juggle: '{name} hace malabares', now_coffee: '{name} toma algo caliente', now_reading: '{name} lee en la nieve',
      free: 'Gratis', soon: 'Desde {month}', sparksName: 'Chispas', byLot: 'Vestirlo al azar', stranger: 'Otro Bit', sendOut: 'Mandarlo a Bitville', fitName: 'Listo para vestirse', fitTap: 'Toca algo de los estantes.', billEmpty: 'Aún no hay nada en el mostrador.', billEnough: 'Bastan las {n} Chispas que un mecenas recibe cada mes.', billMore: 'Con las {n} Chispas al mes de un mecenas, hacen falta {m} meses.', billSupporter: 'Este llega a quienes apoyan Xenon.', billFree: 'Todo gratis: se gana en Xenon.', guest: 'Vestido por ti', guestLine: 'Lo has vestido tú en la tienda. Todos verán el tuyo aquí si lo muestras desde Xenon.', another: 'Otro ordenador', dressIt: 'Vestirlo en la tienda', bestSoFar: 'El más raro hasta ahora: {n} %', bornHere: 'Nacidos hasta ahora', thisMonth: 'Este mes', backToMine: 'Mi Bit', backToShop: 'Volver a la tienda',
    },
    fr: {
      number: 'Bit n° {n}', bornOf: '{number}, éclos le {date}.', born: 'Éclos le {date}.', founder: 'Un des Fondateurs.', house: 'Bit de Xenon', houseLine: 'Il n’est à personne : il est là pour montrer ce que ça fait.',
      baby: 'Bébé', young: 'Jeune', adult: 'Adulte', veteran: 'Vétéran', legend: 'Légende',
      tagMine: '{name}, le vôtre', tagNew: '{name}, nouveau', wears: 'Il porte', sparks: '{n} Étincelles', forSupporters: 'Pour ceux qui soutiennent Xenon, {month}',
      tryOn: 'Essayer sur mon Bit', tryAny: 'Faites-lui essayer quelque chose', tryFor: 'Trouvez votre Bit pour essayer : {item}.', noBit: 'Pas encore de Bit ? Il éclot avec Xenon, gratuitement', trying: '{name} essaie.', toShop: 'Le voir en boutique', support: 'Soutenir Xenon', tryOther: 'Essayer autre chose', isMine: 'C’est le mien', notMine: 'Ce n’est pas le mien', found: 'Trouvés',
      newest: 'Tout juste arrivés', pickYours: 'Touchez le vôtre', help: 'Vous ne savez pas son numéro ? Écrivez son nom, sa couleur ou ce qu’il porte.', looking: 'Recherche parmi tous les Bits.', one: 'Est-ce lui ?', many: '{n} Bits comme ça.', tooMany: '{n} Bits comme ça, voici les derniers. Ajoutez une couleur ou quelque chose qu’il porte.', none: 'Aucun Bit comme ça.', show: 'Pour l’avoir ici, ouvrez la chambre de votre Bit dans Xenon et activez « Le montrer sur xenon-app.com ».', notYet: 'Le numéro {n} n’est pas encore éclos.', here: 'Le voici : {name}.', back: 'Bon retour, {name}.', missing: 'Le Bit n° {n} n’est pas sur le site. Son propriétaire l’a peut-être retiré.', offline: 'Les Bits n’ont pas pu arriver : Xenon ne répond pas.', retry: 'Réessayer', cave: 'Il dormait dans la grotte et vous l’avez trouvé.',
      count: '{out} sont dehors en ce moment, sur {all}. Les autres se relaient.', toNight: 'Nuit', toDay: 'Jour',
      now_arrived: '{name} vient d’arriver par le petit train', now_box: '{name} glisse sur un carton', now_parade: '{name} passe et tout le monde s’incline', now_balloon: '{name} vole au-dessus des toits', now_snowflakes: '{name} a disparu dans une rafale de neige, puis est revenu', now_snowballs: '{name} a lancé une bataille de boules de neige', now_ice: '{name} mène la ronde sur la glace', now_fire: '{name} danse autour du feu', now_ring: '{name} a lancé une ronde', now_line: '{name} mène la file qui danse', now_meet: '{name} se lie d’amitié avec {other}', now_snowman: '{name} fait un bonhomme de neige', now_juggle: '{name} jongle', now_coffee: '{name} boit quelque chose de chaud', now_reading: '{name} lit dans la neige',
      free: 'Gratuit', soon: 'Dès {month}', sparksName: 'Étincelles', byLot: 'Au hasard', stranger: 'Un autre Bit', sendOut: 'L’envoyer à Bitville', fitName: 'Prêt à s’habiller', fitTap: 'Touchez un objet sur les étagères.', billEmpty: 'Rien sur le comptoir pour l’instant.', billEnough: 'Les {n} Étincelles qu’un supporter reçoit chaque mois suffisent.', billMore: 'Avec les {n} Étincelles par mois d’un supporter, il faut {m} mois.', billSupporter: 'Celui-ci arrive à ceux qui soutiennent Xenon.', billFree: 'Tout est gratuit : cela se gagne dans Xenon.', guest: 'Habillé par vous', guestLine: 'Vous l’avez habillé à la boutique. Tout le monde verra le vôtre ici si vous le montrez depuis Xenon.', another: 'Un autre ordinateur', dressIt: 'L’habiller à la boutique', bestSoFar: 'Le plus rare jusqu’ici : {n} %', bornHere: 'Éclos jusqu’ici', thisMonth: 'Ce mois-ci', backToMine: 'Mon Bit', backToShop: 'Retour à la boutique',
    },
    ja: {
      number: 'Bit #{n}', bornOf: '{number}、{date}に誕生。', born: '{date}に誕生。', founder: 'ファウンダーの Bit です。', house: 'Xenon の Bit', houseLine: 'だれのものでもありません。何が起きるかを見せるためにいます。',
      baby: 'ベビー', young: 'ヤング', adult: 'アダルト', veteran: 'ベテラン', legend: 'レジェンド',
      tagMine: '{name}（あなたの Bit）', tagNew: '{name}（新入り）', wears: '身につけているもの', sparks: '{n} スパーク', forSupporters: 'サポーター向け（{month}）',
      tryOn: '自分の Bit で試す', tryAny: '何か試してみる', tryFor: '試すには自分の Bit を探してください：{item}', noBit: 'まだ Bit がいませんか？ Xenon を入れると無料で生まれます', trying: '{name} が試しています。', toShop: 'ショップで見る', support: 'Xenon を支援する', tryOther: '別のものを試す', isMine: 'これは私の Bit', notMine: '自分の Bit ではない', found: '見つかった Bit',
      newest: '到着したばかり', pickYours: '自分の Bit をタップ', help: '番号がわからないときは、名前、色、身につけているもので探せます。', looking: 'すべての Bit から探しています。', one: 'この Bit ですか？', many: '{n}体見つかりました。', tooMany: '{n}体見つかりました。最近の Bit を表示しています。色や身につけているものを足してください。', none: '見つかりませんでした。', show: 'ここに出すには、Xenon で Bit の部屋を開き、「xenon-app.com で公開する」をオンにしてください。', notYet: '{n}番の Bit はまだ生まれていません。', here: 'いました：{name}', back: 'おかえりなさい、{name}。', missing: 'Bit #{n} はサイトにありません。持ち主が取り下げた可能性があります。', offline: 'Xenon から返事がなく、Bit たちが来られませんでした。', retry: 'もう一度試す', cave: 'ほら穴で寝ていたところを見つけました。',
      count: '{all}体のうち{out}体が外にいます。ほかの Bit は交代で出てきます。', toNight: '夜にする', toDay: '昼にする',
      now_arrived: '{name} が列車で到着しました', now_box: '{name} が段ボールですべり降りています', now_parade: '{name} が通ると、みんながおじぎします', now_balloon: '{name} が屋根の上を飛んでいます', now_snowflakes: '{name} が雪の中に消えて、また現れました', now_snowballs: '{name} が雪合戦を始めました', now_ice: '{name} が氷の上の輪を引っぱっています', now_fire: '{name} がたき火のまわりで踊っています', now_ring: '{name} が輪になって踊り始めました', now_line: '{name} が踊りの列の先頭です', now_meet: '{name} が {other} と友だちになっています', now_snowman: '{name} が雪だるまを作っています', now_juggle: '{name} がジャグリング中', now_coffee: '{name} が温かいものを飲んでいます', now_reading: '{name} が雪の中で読書中',
      free: '無料', soon: '{month}から', sparksName: 'スパーク', byLot: 'おまかせで着せる', stranger: '別の Bit', sendOut: 'Bitville に出す', fitName: '着せ替えの準備ができました', fitTap: '棚のものをタップしてください。', billEmpty: 'カウンターにはまだ何もありません。', billEnough: 'サポーターが毎月もらえる {n} スパークで足ります。', billMore: 'サポーターの毎月 {n} スパークなら、{m} か月分です。', billSupporter: 'Xenon を応援する人に届くアイテムです。', billFree: 'すべて無料。Xenon で手に入ります。', guest: 'あなたの着せ替え', guestLine: 'あなたがショップで着せた Bit です。Xenon で公開すると、自分の Bit がここに出ます。', another: 'もう 1 台つける', dressIt: 'ショップで着せる', bestSoFar: 'これまでの最高レア度：{n}%', bornHere: 'これまでに生まれた Bit', thisMonth: '今月', backToMine: '自分の Bit', backToShop: 'ショップに戻る',
    },
    ko: {
      number: 'Bit #{n}', bornOf: '{number}, {date}에 태어났어요.', born: '{date}에 태어났어요.', founder: '창립 멤버예요.', house: 'Xenon의 Bit', houseLine: '주인이 없는 Bit예요. 무슨 일이 생기는지 보여 주려고 있어요.',
      baby: '아기', young: '청소년', adult: '어른', veteran: '베테랑', legend: '전설',
      tagMine: '{name}, 내 Bit', tagNew: '{name}, 새 친구', wears: '입은 것', sparks: '스파크 {n}개', forSupporters: '후원자 전용, {month}',
      tryOn: '내 Bit에 입혀 보기', tryAny: '무언가 입혀 보세요', tryFor: '입혀 보려면 내 Bit를 찾으세요: {item}', noBit: '아직 Bit가 없나요? Xenon과 함께 무료로 태어나요', trying: '{name}, 입어 보는 중이에요.', toShop: '상점에서 보기', support: 'Xenon 후원하기', tryOther: '다른 것 입혀 보기', isMine: '내 Bit예요', notMine: '내 Bit가 아니에요', found: '찾은 Bit',
      newest: '방금 도착했어요', pickYours: '내 Bit를 누르세요', help: '번호를 모르면 이름, 색, 입은 것을 적어 보세요.', looking: '모든 Bit 중에서 찾고 있어요.', one: '이 Bit인가요?', many: '{n}마리를 찾았어요.', tooMany: '{n}마리를 찾았어요. 최근 Bit만 보여 줘요. 색이나 입은 것을 더 적어 보세요.', none: '그런 Bit가 없어요.', show: '여기에 나오게 하려면 Xenon에서 Bit의 방을 열고 “xenon-app.com에 공개하기”를 켜세요.', notYet: '{n}번 Bit는 아직 태어나지 않았어요.', here: '여기 있어요: {name}', back: '다시 만나 반가워요, {name}.', missing: 'Bit #{n}은(는) 사이트에 없어요. 주인이 내렸을 수 있어요.', offline: 'Xenon이 응답하지 않아 Bit들이 오지 못했어요.', retry: '다시 시도', cave: '동굴에서 자던 Bit를 찾아냈어요.',
      count: '{all}마리 중 {out}마리가 나와 있어요. 나머지는 번갈아 나와요.', toNight: '밤으로', toDay: '낮으로',
      now_arrived: '{name}, 방금 기차로 도착', now_box: '{name}, 종이 상자로 미끄러지는 중', now_parade: '{name}, 지나가면 모두가 인사해요', now_balloon: '{name}, 지붕 위를 나는 중', now_snowflakes: '{name}, 눈보라 속에 사라졌다 나타났어요', now_snowballs: '{name}, 눈싸움을 시작했어요', now_ice: '{name}, 얼음 위 행렬의 맨 앞', now_fire: '{name}, 모닥불 둘레에서 춤추는 중', now_ring: '{name}, 둥글게 춤추기를 시작했어요', now_line: '{name}, 춤추는 줄의 맨 앞', now_meet: '{name}, {other}와(과) 친구가 되는 중', now_snowman: '{name}, 눈사람을 만드는 중', now_juggle: '{name}, 저글링 중', now_coffee: '{name}, 따뜻한 것을 마시는 중', now_reading: '{name}, 눈 속에서 책 읽는 중',
      free: '무료', soon: '{month}부터', sparksName: '스파크', byLot: '아무거나 입히기', stranger: '다른 Bit', sendOut: 'Bitville로 보내기', fitName: '옷 입을 준비 끝', fitTap: '선반의 물건을 눌러 보세요.', billEmpty: '계산대에 아직 아무것도 없어요.', billEnough: '후원자가 매달 받는 {n} 스파크면 충분해요.', billMore: '후원자가 매달 받는 {n} 스파크로 {m}개월이 걸려요.', billSupporter: 'Xenon을 후원하는 분께 가는 물건이에요.', billFree: '모두 무료예요. Xenon에서 얻어요.', guest: '내가 입힌 Bit', guestLine: '상점에서 직접 입힌 Bit예요. Xenon에서 공개하면 내 Bit를 모두가 여기서 볼 수 있어요.', another: '컴퓨터 하나 더', dressIt: '상점에서 입히기', bestSoFar: '지금까지 가장 희귀한 Bit: {n}%', bornHere: '지금까지 태어난 Bit', thisMonth: '이번 달', backToMine: '내 Bit', backToShop: '상점으로 돌아가기',
    },
    zh: {
      number: 'Bit #{n}', bornOf: '{number}，{date} 孵化。', born: '{date} 孵化。', founder: '创始成员。', house: 'Xenon 的 Bit', houseLine: '它不属于任何人，在这里是为了展示效果。',
      baby: '幼崽', young: '少年', adult: '成年', veteran: '老兵', legend: '传奇',
      tagMine: '{name}，你的 Bit', tagNew: '{name}，新来的', wears: '穿戴', sparks: '{n} 火花', forSupporters: '支持者专属，{month}',
      tryOn: '给我的 Bit 试试', tryAny: '给它试点什么', tryFor: '先找到你的 Bit 再试：{item}', noBit: '还没有 Bit？安装 Xenon 就会免费孵出一个', trying: '{name} 正在试。', toShop: '去商店看看', support: '支持 Xenon', tryOther: '试试别的', isMine: '这是我的', notMine: '这不是我的', found: '找到的 Bit',
      newest: '刚刚到达', pickYours: '点一下你的 Bit', help: '不记得编号？输入名字、颜色或它穿戴的东西。', looking: '正在所有 Bit 中查找。', one: '是这个吗？', many: '找到 {n} 个。', tooMany: '找到 {n} 个，这里是最近的。再加上颜色或穿戴的东西吧。', none: '没有这样的 Bit。', show: '想让它出现在这里，请在 Xenon 中打开 Bit 的房间，开启“在 xenon-app.com 上展示”。', notYet: '{n} 号 Bit 还没有孵化。', here: '找到了：{name}。', back: '欢迎回来，{name}。', missing: 'Bit #{n} 不在网站上，可能已被主人撤下。', offline: 'Xenon 没有回应，Bit 们没能过来。', retry: '重试', cave: '它在山洞里睡觉，被你找到了。',
      count: '现在有 {out} 个在外面，共 {all} 个。其他的轮流出来。', toNight: '切换到夜晚', toDay: '切换到白天',
      now_arrived: '{name} 刚坐小火车到达', now_box: '{name} 正坐着纸箱滑下来', now_parade: '{name} 走过，大家都鞠躬', now_balloon: '{name} 正飞过屋顶', now_snowflakes: '{name} 消失在雪中，又出现了', now_snowballs: '{name} 发起了一场雪仗', now_ice: '{name} 正领着大家在冰上转圈', now_fire: '{name} 正围着篝火跳舞', now_ring: '{name} 带头跳起了圆圈舞', now_line: '{name} 领着跳舞的队伍', now_meet: '{name} 正和 {other} 交朋友', now_snowman: '{name} 正在堆雪人', now_juggle: '{name} 正在玩抛接', now_coffee: '{name} 正在喝热饮', now_reading: '{name} 正在雪地里看书',
      free: '免费', soon: '{month}起', sparksName: '火花', byLot: '随便穿一身', stranger: '换一个 Bit', sendOut: '送它去 Bitville', fitName: '准备好换装了', fitTap: '点一下架子上的东西。', billEmpty: '柜台上还什么都没有。', billEnough: '支持者每月获得的 {n} 火花就够了。', billMore: '按支持者每月 {n} 火花算，需要 {m} 个月。', billSupporter: '这件送给支持 Xenon 的人。', billFree: '全部免费：在 Xenon 里获得。', guest: '你打扮的 Bit', guestLine: '这是你在商店里打扮的。在 Xenon 中展示后，大家就能在这里看到你的 Bit。', another: '再开一台电脑', dressIt: '去商店打扮它', bestSoFar: '目前最稀有：{n}%', bornHere: '目前孵出的 Bit', thisMonth: '本月', backToMine: '我的 Bit', backToShop: '回到商店',
    },
  };

  const lang = (document.documentElement.lang || 'en').slice(0, 2);
  const profile = window.BitProfileWords;
  const names = S.itemNames;
  const acts = S.actWords;
  // Between a name and what it does; and what closes a sentence.
  const JOIN = { ja: ' が', ko: ', ' }[lang] || ' ';
  const STOP = lang === 'ja' || lang === 'zh' ? '。' : '.';
  // The square's own words, then the profile's; English where a language misses one.
  const tables = [WORDS[lang], profile[lang], WORDS.en, profile.en].filter(Boolean);
  const raw = (key) => String(tables.find((table) => Object.hasOwn(table, key))?.[key] ?? '');
  const say = (key, vars = {}) => raw(key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const num = (n) => new Intl.NumberFormat(lang, { useGrouping: 'always' }).format(n);
  function date(iso, how = { day: 'numeric', month: 'long', year: 'numeric' }) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, how);
  }
  /** That sentence in pieces, for who writes the names in bold: [{ text }] or [{ name: 'other' }]. */
  const pieces = (text) =>
    text
      .split(/(\{\w+\})/)
      .filter(Boolean)
      .map((part) => (/^\{\w+\}$/.test(part) ? { name: part.slice(1, -1) } : { text: part }));
  const doing = (id) => acts[lang]?.[id] || acts.en[id] || '';
  /** What that thing makes a Bit do, as a sentence of its own; '' for a thing with no words yet. */
  const act = (id) => {
    const text = doing(id);
    return text && text[0].toLocaleUpperCase(lang) + text.slice(1) + STOP;
  };
  /** What is happening, in pieces: `what` is life.js's (a now_* word, or act:<thing>). */
  function now(what) {
    if (!what.startsWith('act:')) return pieces(raw(`now_${what}`));
    const id = what.slice(4);
    return pieces(`{name}${JOIN}${doing(id) || itemName(id)}`);
  }
  const numbered = (bit) => say('number', { n: num(bit.number) });
  /** A thing's name: the app's, or the one the hub sends with a thing the app's kit does not know yet. */
  function itemName(id) {
    const it = globalThis.Xenon.bitWardrobe.item(id);
    return names[lang]?.[id] || it?.names?.[lang] || names.en[id] || it?.names?.en || '';
  }

  S.words = Object.freeze({ lang, say, num, date, act, now, numbered, itemName });
})();
