// Survival phrases, bundled with the app so they work fully offline.
// A quiet feature: the traveler goes looking for these; the app never
// pushes them. Accuracy over coverage: standard, well attested tourist
// phrases only. Romanization is included wherever the local script is
// not Latin; Vietnamese uses the Latin based quốc ngữ, so it needs none.
// Spanish, French, Portuguese, Italian, German, Turkish, and Indonesian
// are also Latin script, but their packs carry a pronunciation respelling
// in the romanized field because their spelling is not transparent to a
// stressed English reader. Arabic local
// strings are right to left script; render them with dir="rtl".

export type PhraseCategory = 'greetings' | 'thanks' | 'directions' | 'numbers' | 'food' | 'help';

export interface Phrase {
  en: string;
  local: string;
  romanized?: string;
}

export interface CountryPhrases {
  country: string;
  language: string;
  categories: Record<PhraseCategory, Phrase[]>;
}

export const PHRASE_CATEGORIES: readonly PhraseCategory[] = [
  'greetings',
  'thanks',
  'directions',
  'numbers',
  'food',
  'help',
];

export const COUNTRY_PHRASES: CountryPhrases[] = [
  {
    country: 'Thailand',
    language: 'Thai',
    categories: {
      greetings: [
        { en: 'Hello', local: 'สวัสดีครับ/ค่ะ', romanized: 'sa-wat-dee khrap/kha' },
        { en: 'Good morning', local: 'สวัสดีครับ/ค่ะ', romanized: 'sa-wat-dee khrap/kha' },
        { en: 'Goodbye', local: 'สวัสดีครับ/ค่ะ', romanized: 'sa-wat-dee khrap/kha' },
        { en: 'How are you?', local: 'สบายดีไหมครับ/คะ', romanized: 'sa-baai dee mai khrap/kha' },
        { en: 'Yes', local: 'ใช่', romanized: 'chai' },
        { en: 'No', local: 'ไม่ใช่', romanized: 'mai chai' },
      ],
      thanks: [
        { en: 'Thank you', local: 'ขอบคุณครับ/ค่ะ', romanized: 'khop khun khrap/kha' },
        { en: 'Thank you very much', local: 'ขอบคุณมากครับ/ค่ะ', romanized: 'khop khun maak khrap/kha' },
        { en: "You're welcome / No problem", local: 'ไม่เป็นไรครับ/ค่ะ', romanized: 'mai pen rai khrap/kha' },
        { en: 'No, thank you', local: 'ไม่เอาครับ/ค่ะ ขอบคุณ', romanized: 'mai ao khrap/kha, khop khun' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...อยู่ที่ไหนครับ/คะ', romanized: '...yoo tee nai khrap/kha' },
        { en: 'Turn left', local: 'เลี้ยวซ้าย', romanized: 'liao saai' },
        { en: 'Turn right', local: 'เลี้ยวขวา', romanized: 'liao khwaa' },
        { en: 'Straight ahead', local: 'ตรงไป', romanized: 'trong pai' },
        { en: 'Stop here, please', local: 'จอดตรงนี้ครับ/ค่ะ', romanized: 'jot trong nee khrap/kha' },
        { en: 'Please use the meter', local: 'เปิดมิเตอร์ด้วยครับ/ค่ะ', romanized: 'poet mi-toe duay khrap/kha' },
      ],
      numbers: [
        { en: '1', local: 'หนึ่ง', romanized: 'nueng' },
        { en: '2', local: 'สอง', romanized: 'song' },
        { en: '3', local: 'สาม', romanized: 'saam' },
        { en: '4', local: 'สี่', romanized: 'see' },
        { en: '5', local: 'ห้า', romanized: 'haa' },
        { en: '10', local: 'สิบ', romanized: 'sip' },
        { en: '100', local: 'หนึ่งร้อย', romanized: 'nueng roi' },
      ],
      food: [
        { en: 'Not spicy, please', local: 'ไม่เอาเผ็ดครับ/ค่ะ', romanized: 'mai ao pet khrap/kha' },
        { en: 'No peanuts', local: 'ไม่ใส่ถั่วลิสงครับ/ค่ะ', romanized: 'mai sai tua li-song khrap/kha' },
        { en: 'The bill, please', local: 'เช็คบิลครับ/ค่ะ', romanized: 'check bin khrap/kha' },
        { en: 'Drinking water', local: 'น้ำเปล่า', romanized: 'nam plao' },
        { en: 'Delicious', local: 'อร่อย', romanized: 'a-roi' },
        { en: 'How much?', local: 'เท่าไหร่ครับ/คะ', romanized: 'tao rai khrap/kha' },
      ],
      help: [
        { en: 'Help!', local: 'ช่วยด้วย', romanized: 'chuay duay' },
        { en: 'I need a doctor', local: 'ต้องการหมอครับ/ค่ะ', romanized: 'tong-gaan mor khrap/kha' },
        { en: 'Please call the police', local: 'ช่วยเรียกตำรวจด้วย', romanized: 'chuay riak tam-ruat duay' },
        { en: 'Hospital', local: 'โรงพยาบาล', romanized: 'rong pa-yaa-baan' },
        { en: 'I am lost', local: 'หลงทางครับ/ค่ะ', romanized: 'long taang khrap/kha' },
        { en: 'Please call an ambulance', local: 'ช่วยเรียกรถพยาบาลด้วย', romanized: 'chuay riak rot pa-yaa-baan duay' },
        { en: 'My bag was stolen', local: 'กระเป๋าถูกขโมยครับ/ค่ะ', romanized: 'gra-pao took ka-moy khrap/kha' },
        { en: 'Please write that down', local: 'ช่วยเขียนให้หน่อยครับ/ค่ะ', romanized: 'chuay khian hai noi khrap/kha' },
        { en: 'Please point to the place on this map', local: 'ช่วยชี้สถานที่บนแผนที่นี้ให้หน่อยครับ/ค่ะ', romanized: 'chuay chee sa-thaan-tee bon phaeen-tee nee hai noi khrap/kha' },
        { en: 'I do not understand', local: 'ไม่เข้าใจครับ/ค่ะ', romanized: 'mai khao-jai khrap/kha' },
        { en: 'Please speak more slowly', local: 'ช่วยพูดช้าๆ หน่อยครับ/ค่ะ', romanized: 'chuay phoot chaa chaa noi khrap/kha' },
        { en: 'I have a reservation under this name', local: 'จองไว้ในชื่อนี้ครับ/ค่ะ', romanized: 'jong wai nai chue nee khrap/kha' },
      ],
    },
  },
  {
    country: 'Cambodia',
    language: 'Khmer',
    categories: {
      greetings: [
        { en: 'Hello', local: 'សួស្តី', romanized: 'suostei' },
        { en: 'Good morning', local: 'អរុណសួស្តី', romanized: 'arun suostei' },
        { en: 'Goodbye', local: 'លាហើយ', romanized: 'lea haey' },
        { en: 'How are you?', local: 'សុខសប្បាយទេ?', romanized: 'sok sa-baay te?' },
        { en: 'Yes', local: 'បាទ', romanized: 'baat' },
        { en: 'No', local: 'ទេ', romanized: 'tay' },
      ],
      thanks: [
        { en: 'Thank you', local: 'អរគុណ', romanized: 'orkun' },
        { en: 'Thank you very much', local: 'អរគុណច្រើន', romanized: 'orkun chraeun' },
        { en: 'No problem', local: 'អត់អីទេ', romanized: 'ot ei te' },
        { en: 'No, thank you', local: 'អត់ទេ អរគុណ', romanized: 'ot te, orkun' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...នៅឯណា?', romanized: '...nov ae na?' },
        { en: 'Turn left', local: 'បត់ឆ្វេង', romanized: 'bot chhveng' },
        { en: 'Turn right', local: 'បត់ស្តាំ', romanized: 'bot sdam' },
        { en: 'Straight ahead', local: 'ទៅត្រង់', romanized: 'tov trong' },
        { en: 'Stop here, please', local: 'ឈប់ត្រង់នេះ', romanized: 'chhop trong nih' },
        { en: 'How much to go to ...?', local: 'ទៅ... ប៉ុន្មាន?', romanized: 'tov ... ponman?' },
      ],
      numbers: [
        { en: '1', local: 'មួយ', romanized: 'muoy' },
        { en: '2', local: 'ពីរ', romanized: 'pii' },
        { en: '3', local: 'បី', romanized: 'bei' },
        { en: '4', local: 'បួន', romanized: 'buon' },
        { en: '5', local: 'ប្រាំ', romanized: 'pram' },
        { en: '10', local: 'ដប់', romanized: 'dob' },
        { en: '100', local: 'មួយរយ', romanized: 'muoy roy' },
        { en: '1,000', local: 'មួយពាន់', romanized: 'muoy poan' },
        { en: 'Dollars or riel?', local: 'ដុល្លារ ឬ រៀល?', romanized: 'dollar reu riel?' },
      ],
      food: [
        { en: 'Not spicy', local: 'អត់ហឹរទេ', romanized: 'ot huer te' },
        { en: 'The bill, please', local: 'សុំគិតលុយ', romanized: 'som kit luy' },
        { en: 'Drinking water', local: 'ទឹកសុទ្ធ', romanized: 'teuk sot' },
        { en: 'Vegetarian food', local: 'អាហារបួស', romanized: 'a-haa buos' },
        { en: 'Delicious', local: 'ឆ្ងាញ់', romanized: 'chhnganh' },
      ],
      help: [
        { en: 'Help!', local: 'ជួយផង', romanized: 'chuoy pong' },
        { en: 'I need a doctor', local: 'ខ្ញុំត្រូវការគ្រូពេទ្យ', romanized: 'khnhom trov-kaa kru pet' },
        { en: 'Please call the police', local: 'ជួយហៅប៉ូលីសផង', romanized: 'chuoy hav polis pong' },
        { en: 'Hospital', local: 'មន្ទីរពេទ្យ', romanized: 'monti pet' },
        { en: 'I am lost', local: 'ខ្ញុំវង្វេងផ្លូវ', romanized: 'khnhom vongveng plov' },
        { en: 'Please call an ambulance', local: 'ជួយហៅឡានពេទ្យផង', romanized: 'chuoy hav lan pet pong' },
        { en: 'My bag was stolen', local: 'កាបូបខ្ញុំត្រូវគេលួច', romanized: 'kabop khnhom trov ke luoch' },
        { en: 'Please write that down', local: 'សូមសរសេរឲ្យខ្ញុំ', romanized: 'som sro-ser oy khnhom' },
        { en: 'Please point to the place on this map', local: 'សូមចង្អុលកន្លែងនោះនៅលើផែនទីនេះ', romanized: 'som chong-ul kan-laeng noh nov leu phaeen-ti nih' },
        { en: 'I do not understand', local: 'ខ្ញុំមិនយល់ទេ', romanized: 'khnhom min yol te' },
        { en: 'Please speak more slowly', local: 'សូមនិយាយយឺតៗ', romanized: 'som ni-yay yuet yuet' },
        { en: 'I have a reservation under this name', local: 'ខ្ញុំបានកក់ទុកក្រោមឈ្មោះនេះ', romanized: 'khnhom ban kok tuk kraom chhmos nih' },
      ],
    },
  },
  {
    country: 'Vietnam',
    language: 'Vietnamese',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Xin chào' },
        { en: 'Good morning', local: 'Xin chào' },
        { en: 'Goodbye', local: 'Tạm biệt' },
        { en: 'How are you? (to a man / to a woman)', local: 'Anh khỏe không? / Chị khỏe không?' },
        { en: 'Yes', local: 'Vâng' },
        { en: 'No', local: 'Không' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Cảm ơn' },
        { en: 'Thank you very much', local: 'Cảm ơn nhiều' },
        { en: "You're welcome", local: 'Không có gì' },
        { en: "No, I don't need it, thank you", local: 'Không cần, cảm ơn' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...ở đâu?' },
        { en: 'Turn left', local: 'Rẽ trái' },
        { en: 'Turn right', local: 'Rẽ phải' },
        { en: 'Straight ahead', local: 'Đi thẳng' },
        { en: 'Stop here, please (let me off here)', local: 'Cho tôi xuống đây' },
        { en: 'Please use the meter', local: 'Làm ơn bật đồng hồ' },
      ],
      numbers: [
        { en: '1', local: 'Một' },
        { en: '2', local: 'Hai' },
        { en: '3', local: 'Ba' },
        { en: '4', local: 'Bốn' },
        { en: '5', local: 'Năm' },
        { en: '10', local: 'Mười' },
        { en: '100', local: 'Một trăm' },
        { en: '1,000 (dong)', local: 'Một nghìn' },
      ],
      food: [
        { en: 'Not spicy', local: 'Không cay' },
        { en: 'No peanuts', local: 'Không cho lạc (đậu phộng)' },
        { en: 'The bill, please', local: 'Tính tiền' },
        { en: 'Drinking water', local: 'Nước lọc' },
        { en: 'Delicious', local: 'Ngon' },
        { en: 'How much?', local: 'Bao nhiêu tiền?' },
      ],
      help: [
        { en: 'Help!', local: 'Cứu tôi với!' },
        { en: 'I need a doctor', local: 'Tôi cần bác sĩ' },
        { en: 'Please call the police', local: 'Gọi công an giúp tôi!' },
        { en: 'Hospital', local: 'Bệnh viện' },
        { en: 'I am lost', local: 'Tôi bị lạc' },
        { en: 'Please call an ambulance', local: 'Gọi xe cấp cứu giúp tôi!' },
        { en: 'My wallet was stolen', local: 'Tôi bị trộm mất ví' },
        { en: 'Please write that down', local: 'Xin hãy viết ra giúp tôi.' },
        { en: 'Please point to the place on this map', local: 'Xin hãy chỉ địa điểm đó trên bản đồ này.' },
        { en: 'I do not understand', local: 'Tôi không hiểu.' },
        { en: 'Please speak more slowly', local: 'Xin hãy nói chậm hơn.' },
        { en: 'I have a reservation under this name', local: 'Tôi đã đặt chỗ dưới tên này.' },
      ],
    },
  },
  {
    country: 'India',
    language: 'Hindi',
    categories: {
      greetings: [
        { en: 'Hello', local: 'नमस्ते', romanized: 'namaste' },
        { en: 'Good morning', local: 'नमस्ते', romanized: 'namaste' },
        { en: 'Goodbye', local: 'फिर मिलेंगे', romanized: 'phir milenge' },
        { en: 'How are you?', local: 'आप कैसे हैं?', romanized: 'aap kaise hain?' },
        { en: 'Yes', local: 'हाँ', romanized: 'haan' },
        { en: 'No', local: 'नहीं', romanized: 'naheen' },
      ],
      thanks: [
        { en: 'Thank you', local: 'धन्यवाद', romanized: 'dhanyavaad' },
        { en: 'Thank you very much', local: 'बहुत धन्यवाद', romanized: 'bahut dhanyavaad' },
        { en: 'No problem', local: 'कोई बात नहीं', romanized: 'koi baat nahi' },
        { en: "No, I don't want it", local: 'नहीं चाहिए', romanized: 'nahin chahiye' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...कहाँ है?', romanized: '...kahan hai?' },
        { en: 'Turn left', local: 'लेफ्ट लीजिए', romanized: 'left leejiye' },
        { en: 'Turn right', local: 'राइट लीजिए', romanized: 'right leejiye' },
        { en: 'Straight ahead', local: 'सीधे चलिए', romanized: 'seedhe chaliye' },
        { en: 'Stop here, please', local: 'भैया, यहीं रोक दीजिए', romanized: 'bhaiya, yahin rok deejiye' },
        { en: 'Go by the meter, please', local: 'मीटर से चलिए', romanized: 'meter se chaliye' },
      ],
      numbers: [
        { en: '1', local: 'एक', romanized: 'ek' },
        { en: '2', local: 'दो', romanized: 'do' },
        { en: '3', local: 'तीन', romanized: 'teen' },
        { en: '4', local: 'चार', romanized: 'chaar' },
        { en: '5', local: 'पाँच', romanized: 'paanch' },
        { en: '10', local: 'दस', romanized: 'das' },
        { en: '100', local: 'सौ', romanized: 'sau' },
        { en: '1,000', local: 'हज़ार', romanized: 'hazaar' },
      ],
      food: [
        { en: 'Less spicy, please', local: 'कम तीखा बनाइए', romanized: 'kam teekha banaaiye' },
        { en: 'I am vegetarian', local: 'मैं शाकाहारी हूँ', romanized: 'main shakahari hoon' },
        { en: 'The bill, please', local: 'बिल लाइए', romanized: 'bill laaiye' },
        { en: 'Water', local: 'पानी', romanized: 'paani' },
        { en: 'How much?', local: 'कितने पैसे?', romanized: 'kitne paise?' },
      ],
      help: [
        { en: 'Help!', local: 'बचाओ!', romanized: 'bachao!' },
        { en: 'I need a doctor', local: 'मुझे डॉक्टर चाहिए', romanized: 'mujhe doctor chaahiye' },
        { en: 'Call the police', local: 'पुलिस को बुलाइए', romanized: 'police ko bulaaiye' },
        { en: 'Hospital', local: 'अस्पताल', romanized: 'aspataal' },
        { en: 'I am lost (for a man speaker)', local: 'मैं रास्ता भूल गया हूँ', romanized: 'main raasta bhool gaya hoon' },
        {
          en: 'I am lost (for a woman speaker)',
          local: 'मैं रास्ता भूल गई हूँ',
          romanized: 'main raasta bhool gayi hoon',
        },
        { en: 'Please call an ambulance', local: 'एम्बुलेंस बुलाइए', romanized: 'ambulance bulaaiye' },
        { en: 'My bag was stolen', local: 'मेरा बैग चोरी हो गया', romanized: 'mera bag chori ho gaya' },
        { en: 'Please write that down', local: 'कृपया इसे लिख दीजिए।', romanized: 'kripya ise likh deejiye' },
        { en: 'Please point to the place on this map', local: 'कृपया इस नक्शे पर वह जगह दिखाइए।', romanized: 'kripya is nakshe par woh jagah dikhaaiye' },
        { en: 'I do not understand', local: 'मुझे समझ नहीं आया।', romanized: 'mujhe samajh nahin aaya' },
        { en: 'Please speak more slowly', local: 'कृपया थोड़ा धीरे बोलिए।', romanized: 'kripya thoda dheere boliye' },
        { en: 'I have a reservation under this name', local: 'मेरी इस नाम से बुकिंग है।', romanized: 'meri is naam se booking hai' },
      ],
    },
  },
  {
    country: 'China',
    language: 'Mandarin',
    categories: {
      greetings: [
        { en: 'Hello', local: '您好', romanized: 'nín hǎo' },
        { en: 'Good morning', local: '早上好', romanized: 'zǎoshang hǎo' },
        { en: 'Goodbye', local: '再见', romanized: 'zàijiàn' },
        { en: 'How are you?', local: '您好吗？', romanized: 'nín hǎo ma?' },
        { en: 'Yes', local: '是的', romanized: 'shì de' },
        { en: 'No', local: '不是', romanized: 'bú shì' },
      ],
      thanks: [
        { en: 'Thank you', local: '谢谢', romanized: 'xièxie' },
        { en: 'Thank you very much', local: '非常感谢', romanized: 'fēicháng gǎnxiè' },
        { en: "You're welcome", local: '不客气', romanized: 'bú kèqi' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...在哪里？', romanized: '...zài nǎlǐ?' },
        { en: 'Left', local: '左边', romanized: 'zuǒbian' },
        { en: 'Right', local: '右边', romanized: 'yòubian' },
        { en: 'Straight ahead', local: '一直走', romanized: 'yìzhí zǒu' },
        { en: 'Stop here, please', local: '请在这里停车', romanized: 'qǐng zài zhèlǐ tíngchē' },
      ],
      numbers: [
        { en: '1', local: '一', romanized: 'yī' },
        { en: '2', local: '二', romanized: 'èr' },
        { en: '3', local: '三', romanized: 'sān' },
        { en: '4', local: '四', romanized: 'sì' },
        { en: '5', local: '五', romanized: 'wǔ' },
        { en: '10', local: '十', romanized: 'shí' },
        { en: '100', local: '一百', romanized: 'yìbǎi' },
      ],
      food: [
        { en: 'Not spicy', local: '不要辣', romanized: 'bú yào là' },
        { en: 'No peanuts', local: '不要花生', romanized: 'bú yào huāshēng' },
        { en: 'The bill, please', local: '请买单', romanized: 'qǐng mǎidān' },
        { en: 'Water', local: '水', romanized: 'shuǐ' },
        { en: 'Delicious', local: '好吃', romanized: 'hǎochī' },
      ],
      help: [
        { en: 'Help!', local: '救命！', romanized: 'jiùmìng!' },
        { en: 'I need a doctor', local: '我需要医生', romanized: 'wǒ xūyào yīshēng' },
        { en: 'Call the police', local: '请报警', romanized: 'qǐng bàojǐng' },
        { en: 'Hospital', local: '医院', romanized: 'yīyuàn' },
        { en: 'I am lost', local: '我迷路了', romanized: 'wǒ mílù le' },
        { en: 'Please write that down', local: '请写下来。', romanized: 'qǐng xiě xiàlái' },
        { en: 'Please point to the place on this map', local: '请在这张地图上指出那个地方。', romanized: 'qǐng zài zhè zhāng dìtú shàng zhǐchū nàge dìfāng' },
        { en: 'I do not understand', local: '我不明白。', romanized: 'wǒ bù míngbái' },
        { en: 'Please speak more slowly', local: '请说慢一点。', romanized: 'qǐng shuō màn yīdiǎn' },
        { en: 'I have a reservation under this name', local: '我用这个名字预订了。', romanized: 'wǒ yòng zhège míngzi yùdìng le' },
      ],
    },
  },
  {
    country: 'Egypt',
    language: 'Arabic',
    categories: {
      greetings: [
        { en: 'Hello', local: 'السلام عليكم', romanized: 'as-salaam alaykum' },
        { en: 'Good morning', local: 'صباح الخير', romanized: 'sabaah el-kheer' },
        { en: 'Goodbye', local: 'مع السلامة', romanized: "ma'a salaama" },
        { en: 'How are you?', local: 'إزي حضرتك؟', romanized: 'ezzay hadretak?' },
        { en: 'Yes', local: 'نعم', romanized: 'na-am' },
        { en: 'No', local: 'لا', romanized: 'laa' },
      ],
      thanks: [
        { en: 'Thank you', local: 'شكراً', romanized: 'shukran' },
        { en: 'Thank you very much', local: 'شكراً جزيلاً', romanized: 'shukran gazeelan' },
        { en: "You're welcome", local: 'العفو', romanized: 'el-afw' },
      ],
      directions: [
        { en: 'Where is ...?', local: 'فين ...؟', romanized: 'feen ...?' },
        { en: 'Left', local: 'شمال', romanized: 'shemaal' },
        { en: 'Right', local: 'يمين', romanized: 'yemeen' },
        { en: 'Straight ahead', local: 'على طول', romanized: 'ala tool' },
        { en: 'Stop here, please', local: 'وقف هنا لو سمحت', romanized: "wa'-'af hena law samaht" },
      ],
      numbers: [
        { en: '1', local: 'واحد', romanized: 'waahed' },
        { en: '2', local: 'اتنين', romanized: 'etneen' },
        { en: '3', local: 'تلاتة', romanized: 'talaata' },
        { en: '4', local: 'أربعة', romanized: "arba'a" },
        { en: '5', local: 'خمسة', romanized: 'khamsa' },
        { en: '10', local: 'عشرة', romanized: 'ashara' },
        { en: '100', local: 'مية', romanized: 'meyya' },
      ],
      food: [
        { en: 'Not spicy', local: 'من غير شطة', romanized: 'men gheer shatta' },
        { en: 'No peanuts', local: 'من غير فول سوداني', romanized: 'men gheer fool sudaani' },
        { en: 'The bill, please', local: 'الحساب لو سمحت', romanized: 'el-hesaab law samaht' },
        { en: 'Water', local: 'مية', romanized: 'mayya' },
        { en: 'Delicious', local: 'لذيذ', romanized: 'lazeez' },
      ],
      help: [
        { en: 'Help!', local: 'الحقوني!', romanized: "el-ha'ooni!" },
        { en: 'I need a doctor', local: 'محتاج دكتور', romanized: 'mehtaag doktoor' },
        { en: 'Call the police', local: 'اطلب البوليس', romanized: 'otlob el-bolees' },
        { en: 'Hospital', local: 'مستشفى', romanized: 'mustashfa' },
        {
          en: 'I am lost (man speaker / woman speaker)',
          local: 'أنا تايه / أنا تايهة',
          romanized: 'ana taayeh / ana taayha',
        },
        { en: 'Please write that down', local: 'من فضلك اكتب ذلك.', romanized: 'min fadlak uktub dhalik' },
        { en: 'Please point to the place on this map', local: 'من فضلك أشر إلى المكان على هذه الخريطة.', romanized: 'min fadlak ashir ila al-makan ala hadhihi al-kharita' },
        { en: 'I do not understand', local: 'أنا لا أفهم.', romanized: 'ana la afham' },
        { en: 'Please speak more slowly', local: 'من فضلك تكلم ببطء أكثر.', romanized: 'min fadlak takallam bi-but akthar' },
        { en: 'I have a reservation under this name', local: 'لدي حجز بهذا الاسم.', romanized: 'ladayya hajz bi-hadha al-ism' },
      ],
    },
  },
  {
    country: 'Brazil',
    language: 'Portuguese',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Olá', romanized: 'oh-LAH' },
        { en: 'Good morning', local: 'Bom dia', romanized: 'bohn JEE-ah' },
        { en: 'Goodbye', local: 'Tchau', romanized: 'chow' },
        { en: 'How are you?', local: 'Tudo bem?', romanized: 'TOO-doo bayn?' },
        { en: 'Yes', local: 'Sim', romanized: 'SEENG' },
        { en: 'No', local: 'Não', romanized: 'NOWNG' },
      ],
      thanks: [
        {
          en: 'Thank you (man speaker / woman speaker)',
          local: 'Obrigado / Obrigada',
          romanized: 'oh-bree-GAH-doo / oh-bree-GAH-dah',
        },
        {
          en: 'Thank you very much (man speaker / woman speaker)',
          local: 'Muito obrigado / Muito obrigada',
          romanized: 'MWEEN-too oh-bree-GAH-doo / MWEEN-too oh-bree-GAH-dah',
        },
        { en: "You're welcome", local: 'De nada', romanized: 'jee NAH-dah' },
      ],
      directions: [
        { en: 'Where is ...?', local: 'Onde fica ...?', romanized: 'OHN-jee FEE-kah ...?' },
        { en: 'Left', local: 'Esquerda', romanized: 'es-KEHR-dah' },
        { en: 'Right', local: 'Direita', romanized: 'jee-RAY-tah' },
        { en: 'Straight ahead', local: 'Em frente', romanized: 'ayn FRAYN-chee' },
        { en: 'Stop here, please', local: 'Pode parar aqui, por favor', romanized: 'POH-jee pah-RAR ah-KEE, poor fah-VOR' },
      ],
      numbers: [
        { en: '1', local: 'Um', romanized: 'oong' },
        { en: '2', local: 'Dois', romanized: 'doyss' },
        { en: '3', local: 'Três', romanized: 'trayss' },
        { en: '4', local: 'Quatro', romanized: 'KWAH-troo' },
        { en: '5', local: 'Cinco', romanized: 'SEEN-koo' },
        { en: '10', local: 'Dez', romanized: 'dehss' },
        { en: '100', local: 'Cem', romanized: 'sayn' },
      ],
      food: [
        { en: 'Not spicy', local: 'Sem pimenta', romanized: 'sayn pee-MAYN-tah' },
        { en: 'No peanuts', local: 'Sem amendoim', romanized: 'sayn ah-mayn-doo-EEN' },
        { en: 'The bill, please', local: 'A conta, por favor', romanized: 'ah KOHN-tah, poor fah-VOR' },
        { en: 'Water', local: 'Água', romanized: 'AH-gwah' },
        { en: 'Delicious', local: 'Delicioso', romanized: 'deh-lee-see-OH-zoo' },
      ],
      help: [
        { en: 'Help!', local: 'Socorro!', romanized: 'soh-KOH-hoo!' },
        { en: 'I need a doctor', local: 'Preciso de um médico', romanized: 'preh-SEE-zoo jee oong MEH-jee-koo' },
        { en: 'Call the police', local: 'Chame a polícia', romanized: 'SHAH-mee ah poh-LEE-see-ah' },
        { en: 'Hospital', local: 'Hospital', romanized: 'ohs-pee-TOW' },
        {
          en: 'I am lost (man speaker / woman speaker)',
          local: 'Estou perdido / Estou perdida',
          romanized: 'es-TOH pehr-JEE-doo / es-TOH pehr-JEE-dah',
        },
        { en: 'Please write that down', local: 'Por favor, escreva isso.', romanized: 'pohr fah-VOHR, es-KREH-vah EE-soo' },
        { en: 'Please point to the place on this map', local: 'Por favor, aponte o lugar neste mapa.', romanized: 'pohr fah-VOHR, ah-POHN-chee oo loo-GAHR NEHS-chee MAH-pah' },
        { en: 'I do not understand', local: 'Eu não entendo.', romanized: 'eh-oo now en-TEN-doo' },
        { en: 'Please speak more slowly', local: 'Por favor, fale mais devagar.', romanized: 'pohr fah-VOHR, FAH-lee mice jee-vah-GAHR' },
        { en: 'I have a reservation under this name', local: 'Tenho uma reserva com este nome.', romanized: 'TEN-yoo OO-mah heh-ZEHR-vah kong EHS-chee NOH-mee' },
      ],
    },
  },
  {
    country: 'Spain',
    language: 'Spanish',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Hola', romanized: 'OH-lah' },
        { en: 'Good morning', local: 'Buenos días', romanized: 'BWEH-nohs DEE-ahs' },
        { en: 'Goodbye', local: 'Adiós', romanized: 'ah-DYOHS' },
        { en: 'How are you?', local: '¿Cómo está?', romanized: 'KOH-moh ehs-TAH?' },
        { en: 'Yes', local: 'Sí', romanized: 'SEE' },
        { en: 'No', local: 'No', romanized: 'NOH' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Gracias', romanized: 'GRAH-thyahs' },
        { en: 'Thank you very much', local: 'Muchas gracias', romanized: 'MOO-chahs GRAH-thyahs' },
        { en: "You're welcome", local: 'De nada', romanized: 'deh NAH-dah' },
      ],
      directions: [
        { en: 'Where is ...?', local: '¿Dónde está...?', romanized: 'DOHN-deh ehs-TAH...?' },
        { en: 'Left', local: 'A la izquierda', romanized: 'ah lah eeth-KYEHR-dah' },
        { en: 'Right', local: 'A la derecha', romanized: 'ah lah deh-REH-chah' },
        { en: 'Straight ahead', local: 'Todo recto', romanized: 'TOH-doh REHK-toh' },
        { en: 'Stop here, please', local: 'Pare aquí, por favor', romanized: 'PAH-reh ah-KEE, por fah-BOHR' },
      ],
      numbers: [
        { en: '1', local: 'Uno', romanized: 'OO-noh' },
        { en: '2', local: 'Dos', romanized: 'dohs' },
        { en: '3', local: 'Tres', romanized: 'trehs' },
        { en: '4', local: 'Cuatro', romanized: 'KWAH-troh' },
        { en: '5', local: 'Cinco', romanized: 'THEEN-koh' },
        { en: '10', local: 'Diez', romanized: 'dyeth' },
        { en: '100', local: 'Cien', romanized: 'thyehn' },
      ],
      food: [
        { en: "I don't eat meat", local: 'No como carne', romanized: 'noh KOH-moh KAR-neh' },
        { en: 'No peanuts', local: 'Sin cacahuetes, por favor', romanized: 'seen kah-kah-WEH-tehs, por fah-BOHR' },
        { en: 'The bill, please', local: 'La cuenta, por favor', romanized: 'lah KWEHN-tah, por fah-BOHR' },
        { en: 'Water', local: 'Agua', romanized: 'AH-gwah' },
        { en: 'Delicious', local: 'Delicioso', romanized: 'deh-lee-THYOH-soh' },
      ],
      help: [
        { en: 'Help!', local: '¡Socorro!', romanized: 'soh-KOH-rroh!' },
        { en: 'I need a doctor', local: 'Necesito un médico', romanized: 'neh-theh-SEE-toh oon MEH-dee-koh' },
        { en: 'Call the police', local: 'Llame a la policía', romanized: 'YAH-meh ah lah poh-lee-THEE-ah' },
        { en: 'Hospital', local: 'Hospital', romanized: 'ohs-pee-TAHL' },
        { en: 'I am lost', local: 'Me he perdido', romanized: 'meh eh pehr-DEE-doh' },
        { en: 'Please write that down', local: 'Por favor, escríbalo.', romanized: 'pohr fah-VOHR, es-KREE-bah-loh' },
        { en: 'Please point to the place on this map', local: 'Por favor, señale el lugar en este mapa.', romanized: 'pohr fah-VOHR, seh-NYAH-leh el loo-GAHR en EHS-teh MAH-pah' },
        { en: 'I do not understand', local: 'No entiendo.', romanized: 'noh en-tee-EN-doh' },
        { en: 'Please speak more slowly', local: 'Por favor, hable más despacio.', romanized: 'pohr fah-VOHR, AH-bleh mahs des-PAH-thee-oh' },
        { en: 'I have a reservation under this name', local: 'Tengo una reserva a este nombre.', romanized: 'TEN-goh OO-nah reh-SEHR-bah ah EHS-teh NOHM-breh' },
      ],
    },
  },
  {
    country: 'France',
    language: 'French',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Bonjour', romanized: 'bohn-ZHOOR' },
        { en: 'Good morning', local: 'Bonjour', romanized: 'bohn-ZHOOR' },
        { en: 'Goodbye', local: 'Au revoir', romanized: 'oh ruh-VWAHR' },
        { en: 'How are you?', local: 'Comment allez-vous ?', romanized: 'koh-mahn tah-lay VOO?' },
        { en: 'Yes', local: 'Oui', romanized: 'WEE' },
        { en: 'No', local: 'Non', romanized: 'NOHN' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Merci', romanized: 'mair-SEE' },
        { en: 'Thank you very much', local: 'Merci beaucoup', romanized: 'mair-SEE boh-KOO' },
        { en: "You're welcome", local: 'Je vous en prie', romanized: 'zhuh voo zahn PREE' },
      ],
      directions: [
        { en: 'Where is ...?', local: 'Où est... ?', romanized: 'oo eh...?' },
        { en: 'Left', local: 'À gauche', romanized: 'ah GOHSH' },
        { en: 'Right', local: 'À droite', romanized: 'ah DRWAHT' },
        { en: 'Straight ahead', local: 'Tout droit', romanized: 'too DRWAH' },
        { en: 'Stop here, please', local: "Arrêtez-vous ici, s'il vous plaît", romanized: 'ah-reh-tay voo ee-SEE, seel voo PLEH' },
      ],
      numbers: [
        { en: '1', local: 'Un', romanized: 'uhn' },
        { en: '2', local: 'Deux', romanized: 'duh' },
        { en: '3', local: 'Trois', romanized: 'trwah' },
        { en: '4', local: 'Quatre', romanized: 'KAH-truh' },
        { en: '5', local: 'Cinq', romanized: 'sank' },
        { en: '10', local: 'Dix', romanized: 'dees' },
        { en: '100', local: 'Cent', romanized: 'sahn' },
      ],
      food: [
        { en: "I don't eat meat", local: 'Je ne mange pas de viande', romanized: 'zhuh nuh mahnzh pah duh VYAHND' },
        { en: 'No peanuts', local: "Sans cacahuètes, s'il vous plaît", romanized: 'sahn kah-kah-WET, seel voo PLEH' },
        { en: 'The bill, please', local: "L'addition, s'il vous plaît", romanized: 'lah-dee-SYOHN, seel voo PLEH' },
        { en: 'Water', local: "De l'eau", romanized: 'duh LOH' },
        { en: 'Delicious', local: "C'est délicieux", romanized: 'seh day-lee-SYUH' },
      ],
      help: [
        { en: 'Help!', local: 'Au secours !', romanized: 'oh suh-KOOR!' },
        { en: 'I need a doctor', local: "J'ai besoin d'un médecin", romanized: 'zhay buh-ZWAN duhn mayd-SAN' },
        { en: 'Call the police', local: 'Appelez la police !', romanized: 'ah-puh-LAY lah poh-LEES!' },
        { en: 'Hospital', local: 'Hôpital', romanized: 'oh-pee-TAHL' },
        { en: 'I am lost', local: "J'ai perdu mon chemin", romanized: 'zhay pair-DEW mohn shuh-MAN' },
        { en: 'Please write that down', local: "Pouvez-vous l'écrire, s'il vous plaît ?", romanized: 'poo-vay-VOO lay-KREER, seel voo PLEH?' },
        { en: 'Please point to the place on this map', local: "Montrez-moi l'endroit sur cette carte, s'il vous plaît.", romanized: 'mohn-TRAY mwah lahn-DWAH syoor set KAHRT, seel voo PLEH' },
        { en: 'I do not understand', local: 'Je ne comprends pas.', romanized: 'zhuh nuh kohm-PRAHN pah' },
        { en: 'Please speak more slowly', local: "Parlez plus lentement, s'il vous plaît.", romanized: 'PAHR-lay plew lahn-tuh-MAHN, seel voo PLEH' },
        { en: 'I have a reservation under this name', local: "J'ai une réservation à ce nom.", romanized: 'zhay ewn ray-zair-vah-SYOHN ah suh NOHN' },
      ],
    },
  },
  {
    country: 'Japan',
    language: 'Japanese',
    categories: {
      greetings: [
        { en: 'Hello', local: 'こんにちは', romanized: 'konnichiwa' },
        { en: 'Good morning', local: 'おはようございます', romanized: 'ohayō gozaimasu' },
        { en: 'Goodbye', local: 'さようなら', romanized: 'sayōnara' },
        { en: 'How are you?', local: 'お元気ですか？', romanized: 'ogenki desu ka?' },
        { en: 'Yes', local: 'はい', romanized: 'hai' },
        { en: 'No', local: 'いいえ', romanized: 'iie' },
      ],
      thanks: [
        { en: 'Thank you', local: 'ありがとうございます', romanized: 'arigatō gozaimasu' },
        { en: 'Thank you very much', local: 'どうもありがとうございます', romanized: 'dōmo arigatō gozaimasu' },
        { en: "You're welcome", local: 'どういたしまして', romanized: 'dō itashimashite' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...はどこですか？', romanized: '...wa doko desu ka?' },
        { en: 'Left', local: '左', romanized: 'hidari' },
        { en: 'Right', local: '右', romanized: 'migi' },
        { en: 'Straight ahead', local: 'まっすぐ', romanized: 'massugu' },
        { en: 'Stop here, please', local: 'ここで止めてください', romanized: 'koko de tomete kudasai' },
      ],
      numbers: [
        { en: '1', local: '一', romanized: 'ichi' },
        { en: '2', local: '二', romanized: 'ni' },
        { en: '3', local: '三', romanized: 'san' },
        { en: '4', local: '四', romanized: 'yon' },
        { en: '5', local: '五', romanized: 'go' },
        { en: '10', local: '十', romanized: 'jū' },
        { en: '100', local: '百', romanized: 'hyaku' },
      ],
      food: [
        { en: "I don't eat meat", local: '肉は食べません', romanized: 'niku wa tabemasen' },
        { en: 'No peanuts', local: 'ピーナッツ抜きでお願いします', romanized: 'pīnattsu nuki de onegai shimasu' },
        { en: 'The bill, please', local: 'お会計お願いします', romanized: 'okaikei onegai shimasu' },
        { en: 'Water', local: 'お水', romanized: 'omizu' },
        { en: 'Delicious', local: 'おいしいです', romanized: 'oishii desu' },
      ],
      help: [
        { en: 'Help!', local: '助けて！', romanized: 'tasukete!' },
        { en: 'I need a doctor', local: '医者が必要です', romanized: 'isha ga hitsuyō desu' },
        { en: 'Call the police', local: '警察を呼んでください', romanized: 'keisatsu o yonde kudasai' },
        { en: 'Hospital', local: '病院', romanized: 'byōin' },
        { en: 'I am lost', local: '道に迷いました', romanized: 'michi ni mayoimashita' },
        { en: 'Please write that down', local: 'それを書いてください。', romanized: 'sore o kaite kudasai' },
        { en: 'Please point to the place on this map', local: 'この地図でその場所を指してください。', romanized: 'kono chizu de sono basho o sashite kudasai' },
        { en: 'I do not understand', local: 'わかりません。', romanized: 'wakarimasen' },
        { en: 'Please speak more slowly', local: 'もう少しゆっくり話してください。', romanized: 'mō sukoshi yukkuri hanashite kudasai' },
        { en: 'I have a reservation under this name', local: 'この名前で予約しています。', romanized: 'kono namae de yoyaku shite imasu' },
      ],
    },
  },
  {
    country: 'Italy',
    language: 'Italian',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Buongiorno', romanized: 'bwohn-JOHR-noh' },
        { en: 'Good morning', local: 'Buongiorno', romanized: 'bwohn-JOHR-noh' },
        { en: 'Goodbye', local: 'Arrivederci', romanized: 'ah-ree-veh-DEHR-chee' },
        { en: 'How are you?', local: 'Come sta?', romanized: 'KOH-meh STAH?' },
        { en: 'Yes', local: 'Sì', romanized: 'SEE' },
        { en: 'No', local: 'No', romanized: 'NOH' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Grazie', romanized: 'GRAHT-tsyeh' },
        { en: 'Thank you very much', local: 'Grazie mille', romanized: 'GRAHT-tsyeh MEEL-leh' },
        { en: "You're welcome", local: 'Prego', romanized: 'PREH-goh' },
      ],
      directions: [
        { en: 'Where is ...?', local: "Dov'è ...?", romanized: 'doh-VEH ...?' },
        { en: 'Left', local: 'A sinistra', romanized: 'ah see-NEE-strah' },
        { en: 'Right', local: 'A destra', romanized: 'ah DEH-strah' },
        { en: 'Straight ahead', local: 'Sempre dritto', romanized: 'SEHM-preh DREET-toh' },
        { en: 'Stop here, please', local: 'Si fermi qui, per favore', romanized: 'see FEHR-mee KWEE, pehr fah-VOH-reh' },
      ],
      numbers: [
        { en: '1', local: 'Uno', romanized: 'OO-noh' },
        { en: '2', local: 'Due', romanized: 'DOO-eh' },
        { en: '3', local: 'Tre', romanized: 'treh' },
        { en: '4', local: 'Quattro', romanized: 'KWAHT-troh' },
        { en: '5', local: 'Cinque', romanized: 'CHEEN-kweh' },
        { en: '10', local: 'Dieci', romanized: 'DYEH-chee' },
        { en: '100', local: 'Cento', romanized: 'CHEHN-toh' },
      ],
      food: [
        { en: "I don't eat meat", local: 'Non mangio carne', romanized: 'nohn MAHN-joh KAHR-neh' },
        { en: 'No peanuts', local: 'Senza arachidi, per favore', romanized: 'SEHN-tsah ah-RAH-kee-dee, pehr fah-VOH-reh' },
        { en: 'The bill, please', local: 'Il conto, per favore', romanized: 'eel KOHN-toh, pehr fah-VOH-reh' },
        { en: 'Water', local: 'Acqua', romanized: 'AHK-kwah' },
        { en: 'Delicious', local: 'Buonissimo', romanized: 'bwoh-NEES-see-moh' },
      ],
      help: [
        { en: 'Help!', local: 'Aiuto!', romanized: 'ah-YOO-toh!' },
        { en: 'I need a doctor', local: 'Ho bisogno di un medico', romanized: 'oh bee-ZOH-nyoh dee oon MEH-dee-koh' },
        { en: 'Call the police', local: 'Chiami la polizia!', romanized: 'KYAH-mee lah poh-lee-TSEE-ah!' },
        { en: 'Hospital', local: 'Ospedale', romanized: 'oh-speh-DAH-leh' },
        {
          en: 'I am lost (man speaker / woman speaker)',
          local: 'Mi sono perso / Mi sono persa',
          romanized: 'mee SOH-noh PEHR-soh / mee SOH-noh PEHR-sah',
        },
        { en: 'Please write that down', local: 'Per favore, lo scriva.', romanized: 'pehr fah-VOH-reh, loh SKREE-vah' },
        { en: 'Please point to the place on this map', local: 'Per favore, indichi il posto su questa mappa.', romanized: 'pehr fah-VOH-reh, EEN-dee-kee il POH-stoh soo KWES-tah MAHP-pah' },
        { en: 'I do not understand', local: 'Non capisco.', romanized: 'non kah-PEE-skoh' },
        { en: 'Please speak more slowly', local: 'Per favore, parli più lentamente.', romanized: 'pehr fah-VOH-reh, PAHR-lee pyoo len-tah-MEN-teh' },
        { en: 'I have a reservation under this name', local: 'Ho una prenotazione a questo nome.', romanized: 'oh OO-nah preh-noh-tah-TSEE-oh-neh ah KWES-toh NOH-meh' },
      ],
    },
  },
  {
    country: 'Germany',
    language: 'German',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Guten Tag', romanized: 'GOO-ten TAHK' },
        { en: 'Good morning', local: 'Guten Morgen', romanized: 'GOO-ten MOR-gen' },
        { en: 'Goodbye', local: 'Auf Wiedersehen', romanized: 'owf VEE-der-zayn' },
        { en: 'How are you?', local: 'Wie geht es Ihnen?', romanized: 'vee GAYT es EE-nen?' },
        { en: 'Yes', local: 'Ja', romanized: 'YAH' },
        { en: 'No', local: 'Nein', romanized: 'NINE' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Danke', romanized: 'DAHN-kuh' },
        { en: 'Thank you very much', local: 'Vielen Dank', romanized: 'FEE-len DAHNK' },
        { en: "You're welcome", local: 'Bitte', romanized: 'BIT-tuh' },
      ],
      directions: [
        { en: 'Where is ...?', local: 'Wo ist ...?', romanized: 'voh ist ...?' },
        { en: 'Left', local: 'Links', romanized: 'links' },
        { en: 'Right', local: 'Rechts', romanized: 'rekhts' },
        { en: 'Straight ahead', local: 'Geradeaus', romanized: 'geh-RAH-deh-OWS' },
        { en: 'Stop here, please', local: 'Halten Sie bitte hier', romanized: 'HAHL-ten zee BIT-tuh HEER' },
      ],
      numbers: [
        { en: '1', local: 'Eins', romanized: 'eyns' },
        { en: '2', local: 'Zwei', romanized: 'tsvy' },
        { en: '3', local: 'Drei', romanized: 'dry' },
        { en: '4', local: 'Vier', romanized: 'feer' },
        { en: '5', local: 'Fünf', romanized: 'fewnf' },
        { en: '10', local: 'Zehn', romanized: 'tsayn' },
        { en: '100', local: 'Hundert', romanized: 'HOON-dert' },
      ],
      food: [
        { en: "I don't eat meat", local: 'Ich esse kein Fleisch', romanized: 'ikh ES-suh kyn FLYSH' },
        { en: 'No peanuts', local: 'Ohne Erdnüsse, bitte', romanized: 'OH-nuh AIRT-new-suh, BIT-tuh' },
        { en: 'The bill, please', local: 'Die Rechnung, bitte', romanized: 'dee REKH-noong, BIT-tuh' },
        { en: 'Water', local: 'Wasser', romanized: 'VAHS-ser' },
        { en: 'Delicious', local: 'Das schmeckt sehr gut', romanized: 'dahs SHMEKT zair GOOT' },
      ],
      help: [
        { en: 'Help!', local: 'Hilfe!', romanized: 'HIL-fuh!' },
        { en: 'I need a doctor', local: 'Ich brauche einen Arzt', romanized: 'ikh BROW-khuh EYE-nen AHRTST' },
        { en: 'Call the police', local: 'Rufen Sie die Polizei!', romanized: 'ROO-fen zee dee poh-lee-TSY!' },
        { en: 'Hospital', local: 'Krankenhaus', romanized: 'KRAHN-ken-hows' },
        { en: 'I am lost', local: 'Ich habe mich verlaufen', romanized: 'ikh HAH-buh mikh fer-LOW-fen' },
        { en: 'Please write that down', local: 'Bitte schreiben Sie das auf.', romanized: 'BIT-tuh SHRY-ben zee dahs owf' },
        { en: 'Please point to the place on this map', local: 'Bitte zeigen Sie mir den Ort auf dieser Karte.', romanized: 'BIT-tuh TSY-gen zee meer den ORT owf DEE-zer KAHR-tuh' },
        { en: 'I do not understand', local: 'Ich verstehe nicht.', romanized: 'ikh fer-SHTAY-uh nikht' },
        { en: 'Please speak more slowly', local: 'Bitte sprechen Sie langsamer.', romanized: 'BIT-tuh SHPREH-khen zee LAHNG-zah-mer' },
        { en: 'I have a reservation under this name', local: 'Ich habe eine Reservierung unter diesem Namen.', romanized: 'ikh HAH-buh EYE-nuh reh-zer-VEE-roong OON-ter DEE-zem NAH-men' },
      ],
    },
  },
  {
    country: 'South Korea',
    language: 'Korean',
    categories: {
      greetings: [
        { en: 'Hello', local: '안녕하세요', romanized: 'annyeonghaseyo' },
        { en: 'Good morning', local: '안녕하세요', romanized: 'annyeonghaseyo' },
        {
          en: 'Goodbye (you leave / they leave)',
          local: '안녕히 계세요 / 안녕히 가세요',
          romanized: 'annyeonghi gyeseyo / annyeonghi gaseyo',
        },
        { en: 'How are you?', local: '잘 지내세요?', romanized: 'jal jinaeseyo?' },
        { en: 'Yes', local: '네', romanized: 'ne' },
        { en: 'No', local: '아니요', romanized: 'aniyo' },
      ],
      thanks: [
        { en: 'Thank you', local: '감사합니다', romanized: 'gamsahamnida' },
        { en: 'Thank you very much', local: '정말 감사합니다', romanized: 'jeongmal gamsahamnida' },
        { en: "You're welcome", local: '천만에요', romanized: 'cheonmaneyo' },
      ],
      directions: [
        { en: 'Where is ...?', local: '...어디에 있어요?', romanized: '...eodie isseoyo?' },
        { en: 'Left', local: '왼쪽', romanized: 'oenjjok' },
        { en: 'Right', local: '오른쪽', romanized: 'oreunjjok' },
        { en: 'Straight ahead', local: '직진', romanized: 'jikjin' },
        { en: 'Stop here, please', local: '여기서 세워 주세요', romanized: 'yeogiseo sewo juseyo' },
      ],
      numbers: [
        { en: '1', local: '일', romanized: 'il' },
        { en: '2', local: '이', romanized: 'i' },
        { en: '3', local: '삼', romanized: 'sam' },
        { en: '4', local: '사', romanized: 'sa' },
        { en: '5', local: '오', romanized: 'o' },
        { en: '10', local: '십', romanized: 'sip' },
        { en: '100', local: '백', romanized: 'baek' },
      ],
      food: [
        { en: "I don't eat meat", local: '고기 안 먹어요', romanized: 'gogi an meogeoyo' },
        { en: 'No peanuts, please', local: '땅콩 빼 주세요', romanized: 'ttangkong ppae juseyo' },
        { en: 'The bill, please', local: '계산해 주세요', romanized: 'gyesanhae juseyo' },
        { en: 'Water', local: '물', romanized: 'mul' },
        { en: 'Delicious', local: '맛있어요', romanized: 'masisseoyo' },
      ],
      help: [
        { en: 'Help!', local: '도와주세요!', romanized: 'dowajuseyo!' },
        { en: 'I need a doctor', local: '의사가 필요해요', romanized: 'uisaga piryohaeyo' },
        { en: 'Call the police', local: '경찰 불러 주세요!', romanized: 'gyeongchal bulleo juseyo!' },
        { en: 'Hospital', local: '병원', romanized: 'byeongwon' },
        { en: 'I am lost', local: '길을 잃었어요', romanized: 'gireul ireosseoyo' },
        { en: 'Please write that down', local: '적어 주실 수 있나요?', romanized: 'jeogeo jusil su innayo?' },
        { en: 'Please point to the place on this map', local: '이 지도에서 그곳을 가리켜 주세요.', romanized: 'i jidoeseo geugoseul garikyeo juseyo' },
        { en: 'I do not understand', local: '이해가 안 돼요.', romanized: 'ihaega an dwaeyo' },
        { en: 'Please speak more slowly', local: '좀 천천히 말씀해 주실 수 있나요?', romanized: 'jom cheoncheonhi malsseumhae jusil su innayo?' },
        { en: 'I have a reservation under this name', local: '이 이름으로 예약했습니다.', romanized: 'i ireumeuro yeyakhaetseumnida' },
      ],
    },
  },
  {
    country: 'Turkey',
    language: 'Turkish',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Merhaba', romanized: 'mehr-hah-BAH' },
        { en: 'Good morning', local: 'Günaydın', romanized: 'gew-nai-DUHN' },
        { en: 'Goodbye (said by the one leaving)', local: 'Hoşça kalın', romanized: 'HOHSH-chah kah-LUHN' },
        { en: 'How are you?', local: 'Nasılsınız?', romanized: 'NAH-suhl-suh-nuhz?' },
        { en: 'Yes', local: 'Evet', romanized: 'eh-VET' },
        { en: 'No', local: 'Hayır', romanized: 'hah-YUHR' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Teşekkür ederim', romanized: 'teh-shek-KEWR eh-deh-REEM' },
        { en: 'Thank you very much', local: 'Çok teşekkür ederim', romanized: 'CHOHK teh-shek-KEWR eh-deh-REEM' },
        { en: "You're welcome", local: 'Rica ederim', romanized: 'ree-JAH eh-deh-REEM' },
        { en: 'No, thank you', local: 'Hayır, teşekkür ederim', romanized: 'HAH-yuhr, teh-shek-KEWR eh-deh-REEM' },
      ],
      directions: [
        { en: 'Where is ...?', local: '... nerede?', romanized: '... NEH-reh-deh?' },
        { en: 'Turn left', local: 'Sola dönün', romanized: 'soh-LAH duh-NEWN' },
        { en: 'Turn right', local: 'Sağa dönün', romanized: 'SAA-ah duh-NEWN' },
        { en: 'Straight ahead', local: 'Düz gidin', romanized: 'DEWZ gee-DEEN' },
        { en: 'Stop here, please', local: 'Burada durun, lütfen', romanized: 'BOO-rah-dah doo-ROON, LEWT-fen' },
        {
          en: 'Please use the meter',
          local: 'Taksimetreyi açar mısınız, lütfen?',
          romanized: 'tahk-see-met-reh-YEE ah-CHAR muh-suh-nuhz, LEWT-fen?',
        },
      ],
      numbers: [
        { en: '1', local: 'Bir', romanized: 'beer' },
        { en: '2', local: 'İki', romanized: 'ee-KEE' },
        { en: '3', local: 'Üç', romanized: 'ewch' },
        { en: '4', local: 'Dört', romanized: 'durt' },
        { en: '5', local: 'Beş', romanized: 'besh' },
        { en: '10', local: 'On', romanized: 'ohn' },
        { en: '100', local: 'Yüz', romanized: 'yewz' },
        { en: '1,000', local: 'Bin', romanized: 'been' },
      ],
      food: [
        { en: 'Not spicy, please', local: 'Acısız olsun, lütfen', romanized: 'ah-juh-SUHZ ohl-SOON, LEWT-fen' },
        { en: 'No peanuts', local: 'Yer fıstığı olmasın, lütfen', romanized: 'YEHR fuhs-tuh-UH ohl-mah-SUHN, LEWT-fen' },
        { en: 'The bill, please', local: 'Hesap, lütfen', romanized: 'heh-SAHP, LEWT-fen' },
        { en: 'Water', local: 'Su', romanized: 'soo' },
        { en: 'Delicious', local: 'Çok lezzetli', romanized: 'chohk lez-zet-LEE' },
        { en: 'How much?', local: 'Ne kadar?', romanized: 'NEH kah-dar?' },
      ],
      help: [
        { en: 'Help!', local: 'İmdat!', romanized: 'eem-DAHT!' },
        { en: 'I need a doctor', local: 'Doktora ihtiyacım var', romanized: 'dohk-toh-RAH eeh-tee-yah-JUHM vahr' },
        { en: 'Please call the police', local: 'Polis çağırın!', romanized: 'poh-LEES chaa-uh-RUHN!' },
        { en: 'Hospital', local: 'Hastane', romanized: 'hahs-tah-NEH' },
        { en: 'I am lost', local: 'Kayboldum', romanized: 'kai-bohl-DOOM' },
        { en: 'Please call an ambulance', local: 'Ambulans çağırın!', romanized: 'ahm-boo-LAHNS chaa-uh-RUHN!' },
        { en: 'My bag was stolen', local: 'Çantam çalındı', romanized: 'chahn-TAHM chah-luhn-DUH' },
        { en: 'Please write that down', local: 'Lütfen bunu yazar mısınız?', romanized: 'LEWT-fen BOO-noo yah-ZAHR muh-suh-nuhz?' },
        { en: 'Please point to the place on this map', local: 'Lütfen yeri bu haritada gösterin.', romanized: 'LEWT-fen YEH-ree boo hah-REE-tah-dah geus-TEH-reen' },
        { en: 'I do not understand', local: 'Anlamıyorum.', romanized: 'ahn-lah-MUH-yoh-room' },
        { en: 'Please speak more slowly', local: 'Lütfen daha yavaş konuşun.', romanized: 'LEWT-fen dah-HAH yah-VAHSH koh-NOO-shoon' },
        { en: 'I have a reservation under this name', local: 'Bu isimle rezervasyonum var.', romanized: 'boo ee-SEEM-leh reh-zehr-vahs-YOH-noom vahr' },
      ],
    },
  },
  {
    country: 'Indonesia',
    language: 'Indonesian',
    categories: {
      greetings: [
        { en: 'Hello', local: 'Halo', romanized: 'HAH-loh' },
        { en: 'Good morning', local: 'Selamat pagi', romanized: 'suh-LAH-maht PAH-gee' },
        { en: 'Goodbye', local: 'Sampai jumpa', romanized: 'SAHM-pai JOOM-pah' },
        { en: 'How are you?', local: 'Apa kabar?', romanized: 'AH-pah KAH-bar?' },
        { en: 'Yes', local: 'Ya', romanized: 'YAH' },
        { en: 'No', local: 'Tidak', romanized: 'TEE-dahk' },
      ],
      thanks: [
        { en: 'Thank you', local: 'Terima kasih', romanized: 'tuh-REE-mah KAH-see' },
        { en: 'Thank you very much', local: 'Terima kasih banyak', romanized: 'tuh-REE-mah KAH-see BAHN-yahk' },
        { en: "You're welcome", local: 'Sama-sama', romanized: 'SAH-mah SAH-mah' },
        { en: 'No, thank you', local: 'Tidak, terima kasih', romanized: 'TEE-dahk, tuh-REE-mah KAH-see' },
      ],
      directions: [
        { en: 'Where is ...?', local: 'Di mana ...?', romanized: 'dee MAH-nah ...?' },
        { en: 'Turn left', local: 'Belok kiri', romanized: 'BEH-lohk KEE-ree' },
        { en: 'Turn right', local: 'Belok kanan', romanized: 'BEH-lohk KAH-nahn' },
        { en: 'Straight ahead', local: 'Lurus', romanized: 'LOO-roos' },
        {
          en: 'Stop here, please (to a man / to a woman)',
          local: 'Berhenti di sini, Pak/Bu',
          romanized: 'bur-HEN-tee dee SEE-nee, pahk/boo',
        },
        { en: 'Please use the meter', local: 'Pakai argo, ya, Pak/Bu', romanized: 'PAH-kai AR-goh, yah, pahk/boo' },
      ],
      numbers: [
        { en: '1', local: 'Satu', romanized: 'SAH-too' },
        { en: '2', local: 'Dua', romanized: 'DOO-ah' },
        { en: '3', local: 'Tiga', romanized: 'TEE-gah' },
        { en: '4', local: 'Empat', romanized: 'um-PAHT' },
        { en: '5', local: 'Lima', romanized: 'LEE-mah' },
        { en: '10', local: 'Sepuluh', romanized: 'suh-POO-looh' },
        { en: '100', local: 'Seratus', romanized: 'suh-RAH-toos' },
        { en: '1,000 (rupiah)', local: 'Seribu', romanized: 'suh-REE-boo' },
      ],
      food: [
        { en: 'Not spicy, please', local: 'Tidak pedas, ya', romanized: 'TEE-dahk puh-DAHS, yah' },
        { en: 'No peanuts', local: 'Tanpa kacang tanah', romanized: 'TAHN-pah KAH-chahng TAH-nah' },
        { en: 'The bill, please', local: 'Minta bon, ya', romanized: 'MIN-tah BOHN, yah' },
        { en: 'Drinking water', local: 'Air putih', romanized: 'AH-eer POO-teeh' },
        { en: 'Delicious', local: 'Enak', romanized: 'EH-nahk' },
        { en: 'How much?', local: 'Berapa harganya?', romanized: 'buh-RAH-pah har-GAH-nyah?' },
      ],
      help: [
        { en: 'Help!', local: 'Tolong!', romanized: 'TOH-lohng!' },
        { en: 'I need a doctor', local: 'Saya perlu dokter', romanized: 'SAH-yah pur-LOO DOK-ter' },
        { en: 'Please call the police', local: 'Tolong panggil polisi!', romanized: 'TOH-lohng PAHNG-gil poh-LEE-see!' },
        { en: 'Hospital', local: 'Rumah sakit', romanized: 'ROO-mah SAH-kit' },
        { en: 'I am lost', local: 'Saya tersesat', romanized: 'SAH-yah tur-suh-SAHT' },
        { en: 'Please call an ambulance', local: 'Tolong panggil ambulans!', romanized: 'TOH-lohng PAHNG-gil AHM-boo-lahns!' },
        { en: 'My bag was stolen', local: 'Tas saya dicuri', romanized: 'TAHS SAH-yah dee-CHOO-ree' },
        { en: 'Please write that down', local: 'Tolong tuliskan itu.', romanized: 'TOH-lohng too-LEES-kan EE-too' },
        { en: 'Please point to the place on this map', local: 'Tolong tunjukkan tempatnya di peta ini.', romanized: 'TOH-lohng toon-JOOK-kan tem-PAHT-nyah dee PEH-tah EE-nee' },
        { en: 'I do not understand', local: 'Saya tidak mengerti.', romanized: 'SAH-yah TEE-dak meng-ER-tee' },
        { en: 'Please speak more slowly', local: 'Tolong bicara lebih pelan.', romanized: 'TOH-lohng bee-CHAH-rah LEH-bih peh-LAHN' },
        { en: 'I have a reservation under this name', local: 'Saya punya reservasi atas nama ini.', romanized: 'SAH-yah POO-nyah reh-ser-VAH-see AH-tas NAH-mah EE-nee' },
      ],
    },
  },
];

// Country name spellings that name one country. The bundled
// datasets disagree on this one: the phrase pack and the dish
// records key the country 'Turkey', while the place catalog,
// embassies, and lodging areas say 'Türkiye'. Renaming the stored
// data across files is a data decision; until then every country
// comparison goes through the fold below so the two spellings
// resolve to the same country (slice 19b record, defect 7).
const COUNTRY_SPELLING_ALIASES: Readonly<Record<string, string>> = {
  turkey: 'türkiye',
};

/** The comparison key for a country name: trimmed, lowercased, and
 *  folded through the spelling aliases above. */
export function countryKey(country: string): string {
  const key = country.trim().toLowerCase();
  return Object.hasOwn(COUNTRY_SPELLING_ALIASES, key)
    ? COUNTRY_SPELLING_ALIASES[key]
    : key;
}

/** Whether two country names name the same country, spelling
 *  aliases included. */
export function sameCountry(a: string, b: string): boolean {
  return countryKey(a) === countryKey(b);
}

/** Case insensitive lookup by country name. Null when no pack exists. */
export function phrasesFor(country: string): CountryPhrases | null {
  const wanted = countryKey(country);
  if (!wanted) return null;
  return COUNTRY_PHRASES.find((c) => countryKey(c.country) === wanted) ?? null;
}

// City to country for the covered region, keyed by lowercased city name.
// Trip destinations usually name cities, not countries, so the place
// lookup needs this step before it can find a pack.
const CITY_TO_COUNTRY: Readonly<Record<string, string>> = {
  bangkok: 'Thailand',
  'chiang mai': 'Thailand',
  phuket: 'Thailand',
  krabi: 'Thailand',
  ayutthaya: 'Thailand',
  'siem reap': 'Cambodia',
  'phnom penh': 'Cambodia',
  kampot: 'Cambodia',
  hanoi: 'Vietnam',
  'ho chi minh city': 'Vietnam',
  saigon: 'Vietnam',
  'da nang': 'Vietnam',
  'hoi an': 'Vietnam',
  'can tho': 'Vietnam',
  'ninh binh': 'Vietnam',
  delhi: 'India',
  'new delhi': 'India',
  mumbai: 'India',
  bengaluru: 'India',
  bangalore: 'India',
  mangalore: 'India',
  manipal: 'India',
  kochi: 'India',
  chennai: 'India',
  jaipur: 'India',
  beijing: 'China',
  shanghai: 'China',
  cairo: 'Egypt',
  'rio de janeiro': 'Brazil',
  'sao paulo': 'Brazil',
  'são paulo': 'Brazil',
  madrid: 'Spain',
  barcelona: 'Spain',
  paris: 'France',
  lyon: 'France',
  tokyo: 'Japan',
  kyoto: 'Japan',
  osaka: 'Japan',
  rome: 'Italy',
  milan: 'Italy',
  berlin: 'Germany',
  munich: 'Germany',
  seoul: 'South Korea',
  busan: 'South Korea',
  istanbul: 'Turkey',
  ankara: 'Turkey',
  jakarta: 'Indonesia',
  bali: 'Indonesia',
};

/**
 * Lookup by any place name: a country name resolves directly, and a
 * known city in the covered region resolves to its country's pack.
 * Matching is trimmed and case insensitive. Unknown places return null.
 */
export function phrasesForPlace(place: string): CountryPhrases | null {
  const direct = phrasesFor(place);
  if (direct) return direct;
  const wanted = place.trim().toLowerCase();
  if (!wanted) return null;
  const country = Object.hasOwn(CITY_TO_COUNTRY, wanted)
    ? CITY_TO_COUNTRY[wanted]
    : undefined;
  return country ? phrasesFor(country) : null;
}
