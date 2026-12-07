import { describe, expect, it } from 'vitest';
import { COUNTRY_PHRASES, PHRASE_CATEGORIES, phrasesFor, phrasesForPlace } from '../src/data/phrases';
import { RESERVATION_PHRASE_EN, resolveReservationPhrase } from '../src/core/phrase-show';

describe('COUNTRY_PHRASES', () => {
  it('covers Thailand, Cambodia, Vietnam, and India', () => {
    const names = COUNTRY_PHRASES.map((c) => c.country);
    expect(names).toEqual(expect.arrayContaining(['Thailand', 'Cambodia', 'Vietnam', 'India']));
    expect(names).toEqual(
      expect.arrayContaining(['China', 'Egypt', 'Brazil', 'Spain', 'France', 'Japan']),
    );
    expect(names).toEqual(
      expect.arrayContaining(['Italy', 'Germany', 'South Korea', 'Turkey', 'Indonesia']),
    );
    expect(COUNTRY_PHRASES).toHaveLength(22);
  });

  it('every pack has all six categories with at least 3 entries and no empty fields', () => {
    for (const pack of COUNTRY_PHRASES) {
      for (const category of PHRASE_CATEGORIES) {
        const entries = pack.categories[category];
        expect(entries, pack.country + ' ' + category).toBeDefined();
        expect(entries.length, pack.country + ' ' + category).toBeGreaterThanOrEqual(3);
        for (const phrase of entries) {
          expect(phrase.en.trim(), pack.country + ' ' + category).not.toBe('');
          expect(phrase.local.trim(), pack.country + ': ' + phrase.en).not.toBe('');
          if (phrase.romanized !== undefined) {
            expect(phrase.romanized.trim(), pack.country + ': ' + phrase.en).not.toBe('');
          }
        }
      }
    }
  });

  it('every category is non empty for every country', () => {
    for (const pack of COUNTRY_PHRASES) {
      for (const category of PHRASE_CATEGORIES) {
        expect(pack.categories[category].length, pack.country + ' ' + category).toBeGreaterThan(0);
      }
    }
  });

  it('numbers include entries for 1 and 10 in every country', () => {
    for (const pack of COUNTRY_PHRASES) {
      const ens = pack.categories.numbers.map((p) => p.en);
      expect(ens, pack.country).toContain('1');
      expect(ens, pack.country).toContain('10');
      expect(ens, pack.country).toContain('100');
    }
  });

  it('non Latin scripts carry a romanization on every phrase', () => {
    for (const pack of COUNTRY_PHRASES) {
      if (pack.country === 'Vietnam') continue;
      for (const category of PHRASE_CATEGORIES) {
        for (const phrase of pack.categories[category]) {
          expect(phrase.romanized, pack.country + ': ' + phrase.en).toBeTruthy();
        }
      }
    }
  });
});

describe('phrasesFor', () => {
  it('matches case insensitively', () => {
    expect(phrasesFor('thailand')?.country).toBe('Thailand');
    expect(phrasesFor('VIETNAM')?.country).toBe('Vietnam');
    expect(phrasesFor(' Cambodia ')?.country).toBe('Cambodia');
  });

  it('returns null for an unknown country', () => {
    expect(phrasesFor('Sweden')).toBeNull();
    expect(phrasesFor('')).toBeNull();
  });
});

describe('phrasesForPlace', () => {
  it('resolves a city to its country pack', () => {
    expect(phrasesForPlace('Bangkok')?.country).toBe('Thailand');
    expect(phrasesForPlace('Mumbai')?.country).toBe('India');
    expect(phrasesForPlace('Siem Reap')?.country).toBe('Cambodia');
  });

  it('matches cities case insensitively and trims', () => {
    expect(phrasesForPlace('saigon')?.country).toBe('Vietnam');
    expect(phrasesForPlace(' BANGALORE ')?.country).toBe('India');
  });

  it('resolves the wave A and B cities to their country packs', () => {
    expect(phrasesForPlace('Beijing')?.country).toBe('China');
    expect(phrasesForPlace('Shanghai')?.country).toBe('China');
    expect(phrasesForPlace('Cairo')?.country).toBe('Egypt');
    expect(phrasesForPlace('Rio de Janeiro')?.country).toBe('Brazil');
    expect(phrasesForPlace('Sao Paulo')?.country).toBe('Brazil');
    expect(phrasesForPlace('Madrid')?.country).toBe('Spain');
    expect(phrasesForPlace('Barcelona')?.country).toBe('Spain');
    expect(phrasesForPlace('Paris')?.country).toBe('France');
    expect(phrasesForPlace('Lyon')?.country).toBe('France');
    expect(phrasesForPlace('Tokyo')?.country).toBe('Japan');
    expect(phrasesForPlace('Kyoto')?.country).toBe('Japan');
    expect(phrasesForPlace('Osaka')?.country).toBe('Japan');
  });

  it('resolves the wave C and D cities to their country packs', () => {
    expect(phrasesForPlace('Rome')?.country).toBe('Italy');
    expect(phrasesForPlace('Milan')?.country).toBe('Italy');
    expect(phrasesForPlace('Berlin')?.country).toBe('Germany');
    expect(phrasesForPlace('Munich')?.country).toBe('Germany');
    expect(phrasesForPlace('Seoul')?.country).toBe('South Korea');
    expect(phrasesForPlace('Busan')?.country).toBe('South Korea');
    expect(phrasesForPlace('Istanbul')?.country).toBe('Turkey');
    expect(phrasesForPlace('Ankara')?.country).toBe('Turkey');
    expect(phrasesForPlace('Jakarta')?.country).toBe('Indonesia');
    expect(phrasesForPlace('Bali')?.country).toBe('Indonesia');
  });

  it('still resolves country names directly', () => {
    expect(phrasesForPlace('Vietnam')?.country).toBe('Vietnam');
    expect(phrasesForPlace('india')?.country).toBe('India');
  });

  it('returns null for an uncovered place', () => {
    expect(phrasesForPlace('Stockholm')).toBeNull();
    expect(phrasesForPlace('')).toBeNull();
  });
});

describe('review corrections', () => {
  function pack(country: string) {
    const found = COUNTRY_PHRASES.find((c) => c.country === country);
    if (!found) throw new Error('missing pack ' + country);
    return found;
  }

  it('Thai goodbye uses the everyday form, not the permanent farewell', () => {
    const goodbye = pack('Thailand').categories.greetings.find((p) => p.en === 'Goodbye');
    expect(goodbye?.local).toBe('สวัสดีครับ/ค่ะ');
    expect(goodbye?.local).not.toContain('ลาก่อน');
  });

  it('Hindi goodbye uses the everyday form, not the dramatic farewell', () => {
    const goodbye = pack('India').categories.greetings.find((p) => p.en === 'Goodbye');
    expect(goodbye?.local).toBe('फिर मिलेंगे');
    expect(goodbye?.local).not.toContain('अलविदा');
  });

  it('no pack anywhere still carries the old goodbye strings', () => {
    for (const country of COUNTRY_PHRASES) {
      for (const category of PHRASE_CATEGORIES) {
        for (const phrase of country.categories[category]) {
          expect(phrase.local).not.toContain('ลาก่อน');
          expect(phrase.local).not.toContain('अलविदा');
        }
      }
    }
  });

  it('Hindi straight ahead uses the adverb form', () => {
    const straight = pack('India').categories.directions.find((p) => p.en === 'Straight ahead');
    expect(straight?.local).toBe('सीधे चलिए');
    expect(straight?.romanized).toBe('seedhe chaliye');
  });

  it('Khmer I am lost names the road', () => {
    const lost = pack('Cambodia').categories.help.find((p) => p.en === 'I am lost');
    expect(lost?.local).toBe('ខ្ញុំវង្វេងផ្លូវ');
    expect(lost?.romanized).toBe('khnhom vongveng plov');
  });

  it('Hindi help offers the feminine I am lost variant', () => {
    const help = pack('India').categories.help;
    const variant = help.find((p) => p.en === 'I am lost (for a woman speaker)');
    expect(variant?.local).toBe('मैं रास्ता भूल गई हूँ');
    expect(variant?.romanized).toBe('main raasta bhool gayi hoon');
  });

  it('Portuguese thank you labels the speaker dependent forms', () => {
    const thanks = pack('Brazil').categories.thanks;
    const ty = thanks.find((p) => p.en === 'Thank you (man speaker / woman speaker)');
    expect(ty).toBeDefined();
    expect(ty?.local).toBe('Obrigado / Obrigada');
    expect(ty?.romanized).toBe('oh-bree-GAH-doo / oh-bree-GAH-dah');
    const tyvm = thanks.find((p) => p.en === 'Thank you very much (man speaker / woman speaker)');
    expect(tyvm).toBeDefined();
    expect(tyvm?.local).toBe('Muito obrigado / Muito obrigada');
    expect(tyvm?.romanized).toBe('MWEEN-too oh-bree-GAH-doo / MWEEN-too oh-bree-GAH-dah');
    // The old unlabeled forms must not appear.
    expect(thanks.find((p) => p.en === 'Thank you')).toBeUndefined();
    expect(thanks.find((p) => p.en === 'Thank you very much')).toBeUndefined();
  });

  it('Portuguese I am lost labels the speaker dependent forms', () => {
    const help = pack('Brazil').categories.help;
    const lost = help.find((p) => p.en === 'I am lost (man speaker / woman speaker)');
    expect(lost).toBeDefined();
    expect(lost?.local).toBe('Estou perdido / Estou perdida');
    expect(lost?.romanized).toBe('es-TOH pehr-JEE-doo / es-TOH pehr-JEE-dah');
    // The old unlabeled form must not appear.
    expect(help.find((p) => p.en === 'I am lost')).toBeUndefined();
  });

  it('Arabic I am lost labels the speaker dependent forms', () => {
    const help = pack('Egypt').categories.help;
    const lost = help.find((p) => p.en === 'I am lost (man speaker / woman speaker)');
    expect(lost).toBeDefined();
    expect(lost?.local).toBe('أنا تايه / أنا تايهة');
    expect(lost?.romanized).toBe('ana taayeh / ana taayha');
    // The old unlabeled form must not appear.
    expect(help.find((p) => p.en === 'I am lost')).toBeUndefined();
  });

  it('Japanese I don\'t eat meat uses the plain negative, not the potential form', () => {
    const food = pack('Japan').categories.food;
    const meat = food.find((p) => p.en === "I don't eat meat");
    expect(meat).toBeDefined();
    expect(meat?.local).toBe('肉は食べません');
    expect(meat?.romanized).toBe('niku wa tabemasen');
    // The old potential form ("I cannot eat meat") must not appear.
    expect(meat?.local).not.toContain('食べられません');
    expect(meat?.romanized).not.toContain('taberaremasen');
  });

  it('every country still has all categories non empty after the corrections', () => {
    for (const country of COUNTRY_PHRASES) {
      for (const category of PHRASE_CATEGORIES) {
        expect(country.categories[category].length, country.country + ' ' + category).toBeGreaterThan(0);
      }
    }
  });
});

// Misunderstanding phrases (ideal form round 2): five help entries
// added to every pack, with the panel agreed script forms pinned
// character for character. English glosses follow pack convention:
// no trailing period.
describe('misunderstanding phrases', () => {
  const ENS = [
    'Please write that down',
    'Please point to the place on this map',
    'I do not understand',
    'Please speak more slowly',
    'I have a reservation under this name',
  ] as const;

  const EXPECTED_LOCAL: Record<string, string[]> = {
    'Thailand': ['ช่วยเขียนให้หน่อยครับ/ค่ะ', 'ช่วยชี้สถานที่บนแผนที่นี้ให้หน่อยครับ/ค่ะ', 'ไม่เข้าใจครับ/ค่ะ', 'ช่วยพูดช้าๆ หน่อยครับ/ค่ะ', 'จองไว้ในชื่อนี้ครับ/ค่ะ'],
    'Cambodia': ['សូមសរសេរឲ្យខ្ញុំ', 'សូមចង្អុលកន្លែងនោះនៅលើផែនទីនេះ', 'ខ្ញុំមិនយល់ទេ', 'សូមនិយាយយឺតៗ', 'ខ្ញុំបានកក់ទុកក្រោមឈ្មោះនេះ'],
    'Vietnam': ['Xin hãy viết ra giúp tôi.', 'Xin hãy chỉ địa điểm đó trên bản đồ này.', 'Tôi không hiểu.', 'Xin hãy nói chậm hơn.', 'Tôi đã đặt chỗ dưới tên này.'],
    'India': ['कृपया इसे लिख दीजिए।', 'कृपया इस नक्शे पर वह जगह दिखाइए।', 'मुझे समझ नहीं आया।', 'कृपया थोड़ा धीरे बोलिए।', 'मेरी इस नाम से बुकिंग है।'],
    'China': ['请写下来。', '请在这张地图上指出那个地方。', '我不明白。', '请说慢一点。', '我用这个名字预订了。'],
    'Egypt': ['من فضلك اكتب ذلك.', 'من فضلك أشر إلى المكان على هذه الخريطة.', 'أنا لا أفهم.', 'من فضلك تكلم ببطء أكثر.', 'لدي حجز بهذا الاسم.'],
    'Brazil': ['Por favor, escreva isso.', 'Por favor, aponte o lugar neste mapa.', 'Eu não entendo.', 'Por favor, fale mais devagar.', 'Tenho uma reserva com este nome.'],
    'Spain': ['Por favor, escríbalo.', 'Por favor, señale el lugar en este mapa.', 'No entiendo.', 'Por favor, hable más despacio.', 'Tengo una reserva a este nombre.'],
    'France': ['Pouvez-vous l\'écrire, s\'il vous plaît ?', 'Montrez-moi l\'endroit sur cette carte, s\'il vous plaît.', 'Je ne comprends pas.', 'Parlez plus lentement, s\'il vous plaît.', 'J\'ai une réservation à ce nom.'],
    'Japan': ['それを書いてください。', 'この地図でその場所を指してください。', 'わかりません。', 'もう少しゆっくり話してください。', 'この名前で予約しています。'],
    'Italy': ['Per favore, lo scriva.', 'Per favore, indichi il posto su questa mappa.', 'Non capisco.', 'Per favore, parli più lentamente.', 'Ho una prenotazione a questo nome.'],
    'Germany': ['Bitte schreiben Sie das auf.', 'Bitte zeigen Sie mir den Ort auf dieser Karte.', 'Ich verstehe nicht.', 'Bitte sprechen Sie langsamer.', 'Ich habe eine Reservierung unter diesem Namen.'],
    'South Korea': ['적어 주실 수 있나요?', '이 지도에서 그곳을 가리켜 주세요.', '이해가 안 돼요.', '좀 천천히 말씀해 주실 수 있나요?', '이 이름으로 예약했습니다.'],
    'Turkey': ['Lütfen bunu yazar mısınız?', 'Lütfen yeri bu haritada gösterin.', 'Anlamıyorum.', 'Lütfen daha yavaş konuşun.', 'Bu isimle rezervasyonum var.'],
    'Portugal': ['Por favor, escreva isso.', 'Por favor, aponte o lugar neste mapa.', 'Eu não entendo.', 'Por favor, fale mais devagar.', 'Tenho uma reserva com este nome.'],
    'Mexico': ['Por favor, escríbalo.', 'Por favor, señale el lugar en este mapa.', 'No entiendo.', 'Por favor, hable más despacio.', 'Tengo una reserva a este nombre.'],
    'Argentina': ['Por favor, escríbalo.', 'Por favor, señale el lugar en este mapa.', 'No entiendo.', 'Por favor, hable más despacio.', 'Tengo una reserva a este nombre.'],
    'Greece': ['Παρακαλώ, γράψτε το.', 'Παρακαλώ, δείξτε μου το μέρος σε αυτόν τον χάρτη.', 'Δεν καταλαβαίνω.', 'Παρακαλώ, μιλήστε πιο αργά.', 'Έχω κράτηση σε αυτό το όνομα.'],
    'Netherlands': ['Wilt u dat alstublieft opschrijven?', 'Wilt u de plek op deze kaart aanwijzen?', 'Ik begrijp het niet.', 'Kunt u alstublieft langzamer praten?', 'Ik heb een reservering op deze naam.'],
    'Morocco': ["Pouvez-vous l'écrire, s'il vous plaît ?", "Montrez-moi l'endroit sur cette carte, s'il vous plaît.", 'Je ne comprends pas.', "Parlez plus lentement, s'il vous plaît.", "J'ai une réservation à ce nom."],
    'Iceland': ['Vinsamlegast skrifaðu það niður.', 'Vinsamlegast bentu á staðinn á þessu korti.', 'Ég skil ekki.', 'Vinsamlegast talaðu hægar.', 'Ég er með pöntun á þetta nafn.'],
    'Indonesia': ['Tolong tuliskan itu.', 'Tolong tunjukkan tempatnya di peta ini.', 'Saya tidak mengerti.', 'Tolong bicara lebih pelan.', 'Saya punya reservasi atas nama ini.'],
  };

  it('every pack has exactly one entry for each phrase, in help, in order, with the agreed local form', () => {
    expect(Object.keys(EXPECTED_LOCAL)).toHaveLength(22);
    for (const pack of COUNTRY_PHRASES) {
      const expected = EXPECTED_LOCAL[pack.country];
      expect(expected, pack.country).toBeDefined();
      ENS.forEach((en, i) => {
        const all = PHRASE_CATEGORIES.flatMap((c) => pack.categories[c]).filter((p) => p.en === en);
        expect(all, pack.country + ': ' + en).toHaveLength(1);
        expect(all[0].local, pack.country + ': ' + en).toBe(expected[i]);
        // Appended at the end of help, in the agreed order.
        const helpTail = pack.categories.help.slice(-ENS.length).map((p) => p.en);
        expect(helpTail, pack.country).toEqual([...ENS]);
      });
    }
  });

  it('Vietnamese entries carry no romanized field; every other pack carries one', () => {
    for (const pack of COUNTRY_PHRASES) {
      for (const en of ENS) {
        const entry = PHRASE_CATEGORIES.flatMap((c) => pack.categories[c]).find((p) => p.en === en);
        if (pack.country === 'Vietnam') expect(entry?.romanized, pack.country).toBeUndefined();
        else expect(entry?.romanized?.trim(), pack.country + ': ' + en).toBeTruthy();
      }
    }
  });

  it('the reservation phrase resolves for every pack country, by country and by a covered city', () => {
    for (const pack of COUNTRY_PHRASES) {
      const idx = ENS.indexOf(RESERVATION_PHRASE_EN);
      const byCountry = phrasesForPlace(pack.country);
      expect(byCountry?.country, pack.country).toBe(pack.country);
      const phrase = byCountry ? resolveReservationPhrase(byCountry) : null;
      expect(phrase?.en, pack.country).toBe(RESERVATION_PHRASE_EN);
      expect(phrase?.local, pack.country).toBe(EXPECTED_LOCAL[pack.country][idx]);
    }
    // A city in the covered region resolves through phrasesForPlace too.
    const bangkok = phrasesForPlace('Bangkok');
    expect(resolveReservationPhrase(bangkok!)?.local).toBe(EXPECTED_LOCAL['Thailand'][4]);
    const cairo = phrasesForPlace('Cairo');
    expect(resolveReservationPhrase(cairo!)?.local).toBe(EXPECTED_LOCAL['Egypt'][4]);
  });

  it('resolveReservationPhrase returns null for a pack without the entry', () => {
    const pack = phrasesFor('Thailand')!;
    const stripped: typeof pack = {
      ...pack,
      categories: {
        ...pack.categories,
        help: pack.categories.help.filter((p) => p.en !== RESERVATION_PHRASE_EN),
      },
    };
    expect(resolveReservationPhrase(stripped)).toBeNull();
  });
});
