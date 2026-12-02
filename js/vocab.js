/*
 * Lantern: the words the game listens for, in eleven languages.
 * The first word in each list is the one shown to the player as the example.
 * Lists hold everyday words, common spellings a speech service may return, and a few borrowed English words.
 * No word may appear under two commands in the same language (a test checks this).
 * Words that sound like another command are left out on purpose: "lift" (left) and "light" (right).
 * "stop" holds the lantern still: in word play a direction keeps it moving until this is said.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern = root.Lantern || {};
    root.Lantern.vocab = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return Object.freeze({
    en: {
      up: ['up', 'rise', 'higher', 'climb', 'ascend', 'above', 'upward', 'north'],
      down: ['down', 'lower', 'sink', 'drop', 'descend', 'below', 'downward', 'south', 'fall', 'dawn'],
      left: ['left', 'back', 'backward', 'west', 'behind', 'reverse'],
      right: ['right', 'forward', 'ahead', 'east', 'front', 'write', 'rite'],
      blast: ['blast', 'bright', 'boom', 'bang', 'shine', 'flash', 'glow', 'explode', 'burst', 'brite'],
      stop: ['stop', 'stay', 'hold', 'wait', 'halt', 'freeze', 'pause', 'still'],
    },
    te: {
      up: ['పైకి', 'పైన', 'మీదికి', 'మీదకి', 'పైకెళ్ళు', 'పైకెళ్లు', 'ఎత్తుకి', 'ఎగురు', 'అప్'],
      down: ['కిందికి', 'కిందకి', 'క్రిందికి', 'క్రిందకి', 'కింద', 'క్రింద', 'దిగు', 'దిగువకు', 'డౌన్'],
      left: ['ఎడమ', 'ఎడమకి', 'ఎడమకు', 'ఎడమవైపు', 'ఎడమపక్క', 'వెనక్కి', 'వెనుకకు', 'లెఫ్ట్'],
      right: ['కుడి', 'కుడికి', 'కుడివైపు', 'కుడిపక్క', 'ముందుకి', 'ముందుకు', 'రైట్'],
      blast: ['పేలు', 'పేల్చు', 'పేలిపో', 'వెలుగు', 'మెరుపు', 'కాంతి', 'బ్లాస్ట్', 'బ్రైట్', 'బూమ్'],
      stop: ['ఆగు', 'ఆపు', 'ఆగిపో', 'ఆగండి', 'నిలుపు', 'స్టాప్'],
    },
    hi: {
      up: ['ऊपर', 'उपर', 'ऊंचा', 'ऊँचा', 'चढ़ो', 'उठो', 'अप'],
      down: ['नीचे', 'निचे', 'नीचा', 'उतरो', 'गिरो', 'डाउन'],
      left: ['बाएं', 'बाएँ', 'बायें', 'बाईं', 'बायां', 'बाया', 'पीछे', 'लेफ्ट'],
      right: ['दाएं', 'दाएँ', 'दायें', 'दाईं', 'दायां', 'दाहिने', 'आगे', 'राइट'],
      blast: ['धमाका', 'विस्फोट', 'फोड़ो', 'चमको', 'चमक', 'रोशनी', 'उजाला', 'ब्लास्ट', 'ब्राइट', 'बूम'],
      stop: ['रुको', 'रुक', 'रुकिए', 'ठहरो', 'थमो', 'बस', 'स्टॉप'],
    },
    zh: {
      up: ['向上', '往上', '上升', '上去', '上面', '上'],
      down: ['向下', '往下', '下降', '下去', '下面', '下'],
      left: ['向左', '往左', '左边', '左邊', '左', '后退', '後退', '向后', '向後', '往后', '往後'],
      right: ['向右', '往右', '右边', '右邊', '右', '前进', '前進', '向前', '往前'],
      blast: ['爆炸', '发光', '發光', '闪光', '閃光', '爆', '炸', '亮', '光', '轰', '轟'],
      stop: ['停', '停止', '停下', '别动', '別動', '站住'],
    },
    es: {
      up: ['arriba', 'sube', 'subir', 'alto', 'asciende', 'encima', 'norte'],
      down: ['abajo', 'baja', 'bajar', 'desciende', 'debajo', 'sur', 'cae'],
      left: ['izquierda', 'atrás', 'retrocede', 'oeste'],
      right: ['derecha', 'adelante', 'avanza', 'delante'],
      blast: ['explota', 'explosión', 'explotar', 'brilla', 'brillo', 'luz', 'destello', 'estalla', 'bum'],
      stop: ['para', 'parar', 'detente', 'quieto', 'espera', 'basta'],
    },
    fr: {
      up: ['haut', 'monte', 'monter', 'montez', 'dessus', 'grimpe', 'nord'],
      down: ['bas', 'descends', 'descendre', 'descendez', 'dessous', 'sud', 'tombe'],
      left: ['gauche', 'arrière', 'recule', 'ouest'],
      right: ['droite', 'avant', 'avance', 'devant'],
      blast: ['explose', 'explosion', 'exploser', 'brille', 'lumière', 'éclat', 'boum'],
      stop: ['arrête', 'arrêt', 'halte', 'attends', 'reste', 'stoppe'],
    },
    ar: {
      up: ['فوق', 'أعلى', 'للأعلى', 'اصعد', 'ارتفع', 'اطلع'],
      down: ['تحت', 'أسفل', 'للأسفل', 'انزل', 'اهبط'],
      left: ['يسار', 'اليسار', 'لليسار', 'خلف', 'للخلف', 'ارجع'],
      right: ['يمين', 'اليمين', 'لليمين', 'أمام', 'للأمام', 'تقدم'],
      blast: ['انفجار', 'انفجر', 'فجر', 'اسطع', 'ضوء', 'نور', 'لمعان', 'بوم'],
      stop: ['توقف', 'قف', 'انتظر', 'اثبت', 'ستوب'],
    },
    bn: {
      up: ['উপরে', 'ওপরে', 'উপর', 'ওপর', 'ওঠো', 'উঠো', 'উঁচু', 'আপ'],
      down: ['নিচে', 'নীচে', 'নামো', 'নামাও', 'ডাউন'],
      left: ['বামে', 'বাম', 'বাঁদিকে', 'বামদিকে', 'পিছনে', 'পেছনে', 'লেফট'],
      right: ['ডানে', 'ডান', 'ডানদিকে', 'সামনে', 'এগোও', 'রাইট'],
      blast: ['বিস্ফোরণ', 'ফাটাও', 'ফাটো', 'উজ্জ্বল', 'আলো', 'ঝলক', 'ব্লাস্ট', 'বুম'],
      stop: ['থামো', 'থাম', 'থামুন', 'দাঁড়াও', 'স্টপ'],
    },
    pt: {
      up: ['cima', 'sobe', 'subir', 'suba', 'alto', 'acima', 'norte'],
      down: ['baixo', 'desce', 'descer', 'desça', 'abaixo', 'sul', 'cai'],
      left: ['esquerda', 'trás', 'atrás', 'volta', 'recua', 'oeste'],
      right: ['direita', 'frente', 'avança', 'adiante', 'leste'],
      blast: ['explode', 'explosão', 'explodir', 'brilha', 'brilho', 'luz', 'clarão', 'bum'],
      stop: ['para', 'pare', 'parar', 'espera', 'fica', 'chega'],
    },
    ru: {
      up: ['вверх', 'наверх', 'выше', 'вверху', 'поднимись', 'взлетай'],
      down: ['вниз', 'ниже', 'внизу', 'опустись', 'спускайся', 'падай'],
      left: ['влево', 'налево', 'лево', 'слева', 'назад'],
      right: ['вправо', 'направо', 'право', 'справа', 'вперёд'],
      blast: ['взрыв', 'взорви', 'взорвать', 'бум', 'свет', 'свети', 'ярко', 'вспышка', 'сияй', 'бабах'],
      stop: ['стоп', 'стой', 'стоять', 'остановись', 'замри', 'хватит'],
    },
    ur: {
      up: ['اوپر', 'اونچا', 'چڑھو', 'اٹھو'],
      down: ['نیچے', 'نیچا', 'اترو', 'گرو'],
      left: ['بائیں', 'بایاں', 'پیچھے', 'لیفٹ'],
      right: ['دائیں', 'دایاں', 'آگے', 'رائٹ'],
      blast: ['دھماکہ', 'دھماکا', 'پھٹو', 'روشنی', 'چمک', 'چمکو', 'اجالا', 'بلاسٹ', 'بوم'],
      stop: ['رکو', 'رک', 'ٹھہرو', 'بس', 'سٹاپ'],
    },
  });
});
