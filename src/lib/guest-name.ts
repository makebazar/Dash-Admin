const COMMON_FIRST_NAMES = new Set([
  // Male
  "александр", "саша", "шура", "алексей", "лёша", "леша", "андрей", "антон", "артём", "артем",
  "артур", "богдан", "борис", "вадим", "валентин", "валерий", "василий", "виктор", "виталий",
  "владимир", "вова", "влад", "владислав", "вячеслав", "слава", "геннадий", "георгий", "гоша",
  "глеб", "григорий", "гриша", "давид", "даниил", "данил", "данила", "даня", "денис", "дмитрий",
  "дима", "евгений", "женя", "егор", "иван", "ваня", "игорь", "илья", "кирилл", "константин",
  "костя", "лев", "леонид", "лёня", "макар", "максим", "макс", "марат", "марк", "матвей",
  "михаил", "миша", "никита", "николай", "коля", "олег", "павел", "паша", "пётр", "петр", "петя",
  "роман", "рома", "руслан", "рустам", "савелий", "семён", "семен", "сергей", "серёжа", "сережа",
  "станислав", "стас", "степан", "стёпа", "тимур", "тимофей", "фёдор", "федор", "филипп",
  "эдуард", "юрий", "юра", "ярослав", "ярик", "арсений", "сеня", "герман", "демид", "захар",
  "игнат", "мирон", "назар", "платон", "родион", "святослав", "тарас", "трофим", "эмиль",
  "азамат", "айдар", "али", "алишер", "амир", "анвар", "арман", "аслан", "ахмед", "бахтиёр",
  "дамир", "ильдар", "ильнар", "ислам", "камиль", "карим", "магомед", "мурад", "наиль",
  "рамиль", "рафаэль", "ренат", "ринат", "самир", "тагир", "фарид", "шамиль", "эльдар", "эрик",
  // Female
  "александра", "алина", "алиса", "алла", "алёна", "алена", "амина", "анастасия", "настя",
  "ангелина", "анна", "аня", "арина", "валентина", "валерия", "лера", "варвара", "варя", "вера",
  "вероника", "виктория", "вика", "галина", "галя", "дарья", "даша", "диана", "ева", "евгения",
  "екатерина", "катя", "елена", "лена", "елизавета", "лиза", "жанна", "злата", "инна", "ирина",
  "ира", "камилла", "карина", "кира", "кристина", "ксения", "ксюша", "лада", "лариса", "лидия",
  "лилия", "любовь", "люда", "людмила", "маргарита", "рита", "марина", "мария", "маша", "милана",
  "надежда", "надя", "наталья", "наташа", "ника", "нина", "оксана", "олеся", "ольга", "оля",
  "полина", "поля", "рада", "регина", "роза", "светлана", "света", "снежана", "софия", "софья",
  "соня", "таисия", "тамара", "татьяна", "таня", "ульяна", "эвелина", "элина", "эльвира",
  "юлия", "юля", "яна", "аделина", "айгуль", "альбина", "асель", "гульнара", "динара", "зарина",
  "лейла", "мадина", "сабина", "эмилия",
]);

const NON_NAME_WORDS = new Set([
  "гость", "клиент", "пользователь", "игрок", "админ", "администратор", "менеджер",
  "безопасность", "поддержка", "сервис", "бот", "уведомления", "система", "клуб",
  "guest", "client", "user", "admin", "support", "max", "telegram", "whatsapp", "none", "null",
]);

const PATRONYMIC_RE = /(ович|евич|ич|овна|евна|ична|инична|оглы|кызы)$/i;
const SURNAME_SUFFIX_RE =
  /(ов|ев|ёв|ин|ын|ова|ева|ёва|ина|ына|ский|цкий|ская|цкая|енко|чук|юк|ук|ик|ян|дзе|швили|ович|евич)$/i;

function isCyrillicWord(w: string): boolean {
  return /^[а-яёА-ЯЁ-]{2,24}$/.test(w);
}

function capitalize(w: string): string {
  if (!w) return "";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

/**
 * Extracts a clean personal first name from CRM FIO strings like
 * "Епифанов Андрей Юрьевич" -> "Андрей" or "Почкин Иван" -> "Иван".
 * Returns null if the input looks like a surname, phone, nickname, or system label.
 */
export function extractFirstName(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/[\d+()_@#[\]{}<>|/\\*~`^=]+/g, " ")
    .replace(/[^\p{L}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  const words = cleaned
    .split(" ")
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length >= 2);

  if (words.length === 0) return null;
  if (words.every((w) => NON_NAME_WORDS.has(w.toLowerCase()))) return null;

  // "Фамилия Имя Отчество"
  if (words.length >= 3 && PATRONYMIC_RE.test(words[2])) {
    const candidate = words[1];
    if (isCyrillicWord(candidate) && !NON_NAME_WORDS.has(candidate.toLowerCase())) {
      return capitalize(candidate);
    }
  }

  for (const w of words) {
    if (COMMON_FIRST_NAMES.has(w.toLowerCase())) {
      return capitalize(w);
    }
  }

  if (words.length === 2) {
    const [w0, w1] = words;
    const w0Surname = SURNAME_SUFFIX_RE.test(w0);
    const w1Surname = SURNAME_SUFFIX_RE.test(w1);
    if (w0Surname && !w1Surname && isCyrillicWord(w1) && !NON_NAME_WORDS.has(w1.toLowerCase())) {
      return capitalize(w1);
    }
    if (w1Surname && !w0Surname && isCyrillicWord(w0) && !NON_NAME_WORDS.has(w0.toLowerCase())) {
      return capitalize(w0);
    }
    return null;
  }

  if (words.length === 1) {
    const w = words[0];
    if (NON_NAME_WORDS.has(w.toLowerCase())) return null;
    if (isCyrillicWord(w) && !SURNAME_SUFFIX_RE.test(w) && w.length >= 3 && w.length <= 15) {
      return capitalize(w);
    }
    return null;
  }

  return null;
}

/**
 * Replaces {Имя} / {name} with the extracted first name, or cleanly removes the salutation comma
 * ("Привет, {Имя}!" -> "Привет!") when no reliable first name can be determined.
 */
export function applyGuestNameToTemplate(template: string, rawName?: string | null): string {
  const firstName = extractFirstName(rawName);
  let text = template;
  if (firstName) {
    text = text.replace(/\{Имя\}|\{name\}/gi, firstName);
  } else {
    text = text
      .replace(/,\s*(?:\{Имя\}|\{name\})(?=[!?.]|$|\s)/gi, "")
      .replace(/(?:\{Имя\}|\{name\})\s*,/gi, "")
      .replace(/\{Имя\}|\{name\}/gi, "");
  }
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,!?.])/g, "$1")
    .trim();
}
