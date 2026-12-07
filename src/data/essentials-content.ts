// Essentials content: emergency numbers, safety and scam notes, and
// health notes per country, plus city specific safety notes. Reference
// data only, bundled with the app so Essentials works fully offline.
//
// Accuracy discipline: emergency numbers are stable public facts and
// are the real numbers a traveler dials in that country. A tourist
// police or tourist help line is listed only where one genuinely
// exists and is published for visitors; nothing is invented to fill a
// slot. Scam notes name the scams that are actually common in that
// country, in plain words, so the traveler can recognize them in the
// moment.
//
// Hong Kong is its own entry: the catalog lists it under country
// "China", but its emergency number (999) and services differ from the
// mainland, so place lookups for Hong Kong resolve here, not to the
// mainland China entry.

import { countryForPlace as countryForPlaceShared } from './gazetteer';
import type { Trip } from '../core/types';
import { PLACE_CANDIDATES } from './places';
import { countryKey } from './phrases';

export interface EmergencyNumber {
  /** What the number is for, in plain words: "All emergencies", "Police". */
  label: string;
  /**
   * The dial string exactly as tapped: digits only, with a leading +
   * only when the number is a full international format number. This
   * string is used verbatim in the tel: link.
   */
  number: string;
  /** Optional plain note, e.g. that the line is an advice line. */
  note?: string;
}

/**
 * Where every entry's content came from, stated as a source and
 * nothing stronger: the Essentials emergency and safety content was
 * authored from the Southeast Asia handbook content atlas
 * (docs/content-atlas.md) on Nov 28, 2026. The atlas is named as
 * the source of the content; it is not a verification of it, and
 * this note must never be read or reworded as one.
 */
export const ESSENTIALS_CONTENT_SOURCE_NOTE =
  'Written for this app from general travel guidance in November 2026, ' +
  'not as a verification. Confirm emergency numbers and rules with an ' +
  'official source before you rely on them.';

export interface CountryEssentials {
  /** Display name; also the lookup key for country named destinations. */
  country: string;
  /** Provenance of this entry's content: a source, not a verification. */
  sourceNote: string;
  emergency: EmergencyNumber[];
  /** 3 to 5 short safety and scam notes, specific to this country. */
  safetyNotes: string[];
  /** 2 to 3 short health notes, specific to this country. */
  healthNotes: string[];
  /** Safety notes for specific cities, keyed by city name. */
  cityNotes: Record<string, string[]>;
}

export const ESSENTIALS_CONTENT: Record<string, CountryEssentials> = {
  Portugal: {
    country: 'Portugal',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      {
        label: 'Health advice line (SNS 24)',
        // Displayed grouped the way Portugal prints it; the tel: href
        // is built from the digits alone (see essentials-safety.ts).
        number: '808 24 24 24',
        note: 'Nurses advise on non-urgent health problems, day and night.',
      },
    ],
    safetyNotes: [
      'Pickpockets work Lisbon trams and metro cars, Tram 28 above all. Keep your bag in front of you and your phone off the table edge.',
      'Men in downtown Lisbon may offer you "hashish" or other drugs. It is fake, and engaging can end in threats. Walk on without stopping.',
      'Clipboard petition and "charity" collectors near sights are a distraction for theft. Do not stop to sign anything in the street.',
      'Restaurants often bring bread, olives, and cheese unasked (couvert). It is not free, and it is not a scam: you pay only for what you eat, or ask them to take it back.',
    ],
    healthNotes: [
      'Tap water is safe to drink everywhere in Portugal.',
      'Pharmacies (green cross sign) give good free advice and handle most minor problems; one in each area stays open all night on a rota posted in the window.',
      'Lisbon and Porto are steep and the polished stone pavements are slippery when wet. Wear shoes with grip.',
    ],
    cityNotes: {
      Lisbon: [
        'Tram 28 and the metro at rush hour are the top pickpocket spots in the city. Wear your bag across your body.',
        'In Baixa and Alfama, strangers offering drugs are persistent. A flat "no" without stopping ends it.',
      ],
      Porto: [
        'Watch your bag around São Bento station and the Ribeira riverfront crowds.',
        'Port cellar tours end with tastings. The measures add up faster than they look.',
      ],
    },
  },

  Japan: {
    country: 'Japan',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '110' },
      { label: 'Ambulance and fire', number: '119' },
    ],
    safetyNotes: [
      'Never follow a bar tout in Shinjuku Kabukicho, Roppongi or similar nightlife districts. The known pattern is a spiked drink and a bill for hundreds of thousands of yen.',
      'People in monk dress near temples who press a charm or bracelet on you and then demand a "donation" are not monks. Hand it back and walk on.',
      'Japan is very safe overall, and lost wallets and phones are usually handed in. Ask at the nearest police box (koban) before giving up on anything lost.',
      'In Gion and other old districts, lanes marked as private are closed to visitors and photography there is banned. Respect the signs.',
    ],
    healthNotes: [
      'Some medicines that are common elsewhere are restricted or banned in Japan. Check the rules for yours with the Japanese health ministry before you travel, and carry prescriptions in their original packaging.',
      'Summer heat and humidity cause real heatstroke. Carry water and use the shade; convenience stores are everywhere.',
      'In an earthquake, follow the building staff guidance and do not use lifts. Hotels brief the procedure at check in.',
    ],
    cityNotes: {
      Kyoto: [
        'Fushimi Inari and Kiyomizu are quietest before 8 AM; by midday the lanes are shoulder to shoulder.',
        'Private lanes in Gion are closed to tourists. Stay on the public streets for photos.',
      ],
      Tokyo: [
        'Kabukicho touts are the one real hazard in an otherwise safe city. Do not follow anyone to a bar.',
        'Rush hour trains are packed tight. Keep your bag in front of you and your phone put away at the doors.',
      ],
    },
  },

  Mexico: {
    country: 'Mexico',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '911' },
      {
        label: 'Tourist assistance',
        number: '078',
        note: 'The federal tourist assistance line, from Mexican phones.',
      },
    ],
    safetyNotes: [
      'In Mexico City, use rideshare apps or authorized taxi stands (sitios). Do not hail a cab off the street at night.',
      'Keep your phone in your pocket on the street and in the Metro; snatching at doors and in crowds is the common theft.',
      'Only exchange money at banks or established exchange houses, and use ATMs inside banks or malls, in daylight.',
      'If police or anyone official demands an on the spot cash fine, ask to settle it at the station instead. Legitimate fines are paid at a bank or office, not in the street.',
    ],
    healthNotes: [
      'Mexico City sits at about 2,240 m. Take the first day gently, drink water, and go easy on alcohol until you adjust.',
      'Do not drink the tap water. Bottled or purified water (agua purificada) is cheap everywhere, and ice in established places is made from it.',
      'For street food, pick stalls with a queue and food cooked in front of you. That is where the city itself eats.',
    ],
    cityNotes: {
      'Mexico City': [
        'Metro pickpockets work the rush hour crush, especially at transfer stations like Hidalgo and Balderas.',
        'The historic center is fine by day and busy into the evening; side streets empty out late, so ride back after dark.',
      ],
    },
  },

  Thailand: {
    country: 'Thailand',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '191' },
      { label: 'Tourist police', number: '1155' },
      { label: 'Ambulance', number: '1669' },
    ],
    safetyNotes: [
      'The gem scam: a friendly stranger says today is a special government gem sale, and a tuk tuk takes you to a shop. The gems are near worthless. There is no such sale.',
      'Anyone outside a major sight who says it is "closed today" for a holiday or ceremony is starting a detour to shops. Walk to the gate and check yourself.',
      'Jet ski and motorbike rental damage scams are common at beach resorts. Photograph every panel before you take the vehicle, and never hand over your passport as a deposit.',
      'Agree the tuk tuk fare before you get in, and in taxis insist on the meter ("meter, please") or walk away.',
    ],
    healthNotes: [
      'Dengue fever is present year round. Use mosquito repellent, especially at dawn and dusk.',
      'Do not drink tap water. Bottled water is cheap; ice from factories (round cubes with a hole) is safe.',
      'The heat is serious. Carry water, and treat headaches and dizziness as a stop now signal, not a push through one.',
    ],
    cityNotes: {
      Bangkok: [
        'The Grand Palace is almost never closed, whatever the man outside says. Dress code is enforced at the gate: cover shoulders and knees.',
        'Chatuchak market and the Skytrain at rush hour are pickpocket territory. Bag in front, phone away.',
      ],
    },
  },

  France: {
    country: 'France',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      { label: 'Medical emergency (SAMU)', number: '15' },
      { label: 'Police', number: '17' },
      { label: 'Fire and rescue', number: '18' },
    ],
    safetyNotes: [
      'The gold ring trick: someone "finds" a ring at your feet and offers it to you, then demands money. Do not take it; keep walking.',
      'Clipboard petition collectors, often in groups around major sights, are a distraction while a partner lifts a wallet or phone. Do not stop.',
      'At Sacré-Cœur and other viewpoints, men tie a string bracelet on your wrist before you can refuse, then demand payment. Keep hands in pockets and say no firmly.',
      'Pickpockets work the Metro and the RER B line from the airport hard. Bag zipped and in front, nothing in back pockets.',
    ],
    healthNotes: [
      'Pharmacies (green cross) give skilled free advice and will direct you to a doctor; one per area is on duty at night, listed in the window.',
      'Tap water is safe everywhere in France.',
    ],
    cityNotes: {
      Paris: [
        'The steps and terraces around Sacré-Cœur carry the bracelet scam and petition crews. Walk through without engaging.',
        'On Metro line 1 and at Châtelet and Gare du Nord, keep your phone away from the doors as they close.',
      ],
    },
  },

  Netherlands: {
    country: 'Netherlands',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      {
        label: 'Police, non emergency',
        number: '09008844',
        note: 'For reports that are not urgent.',
      },
    ],
    safetyNotes: [
      'The real street hazard is the bike lane. Look both ways every time you cross one, and never walk or stand in a lane marked red or with bike symbols.',
      'Pickpockets work Amsterdam Centraal, the trams, and the crowds around Dam Square. Keep your bag zipped in front of you.',
      'Strangers in the Red Light District offering drugs are selling fakes at best. Ignore and walk on.',
      'At night around the canals, mind the unguarded edges, especially after drinking. People do fall in.',
    ],
    healthNotes: [
      'Tap water is excellent; the cold tap is some of the best drinking water in Europe.',
      'Pharmacies (apotheek) keep limited hours. The duty pharmacy for nights is posted in every pharmacy window.',
    ],
    cityNotes: {
      Amsterdam: [
        'Trams and the station are the pickpocket hotspots. The rest of the center is calm by big city standards.',
        'Canal bridges get slippery with frost and rain. Take the steps slowly.',
      ],
    },
  },

  Greece: {
    country: 'Greece',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      { label: 'Tourist police', number: '1571' },
      { label: 'Ambulance', number: '166' },
      { label: 'Police', number: '100' },
    ],
    safetyNotes: [
      'A friendly man near Syntagma or Plaka who invites you to "his" bar for a drink is running a bill scam: the drink comes with a huge charge and pressure to pay. Decline and leave.',
      'Pickpockets work the Athens metro, especially the line to Piraeus and the Monastiraki and Omonia stations. Bag in front at the doors.',
      'Use the posted fixed fares for airport and port taxis where they exist, or agree the fare before the doors close. Meters "forgotten" at the port are a known pattern.',
      'Only use ATMs attached to banks. Standalone Euronet style machines charge poor rates and high fees; always choose to be charged in euros, not your home currency.',
    ],
    healthNotes: [
      'Summer heat in Athens regularly passes 35 C. Do the exposed ancient sites early, carry water, and wear a hat; there is almost no shade on the Acropolis.',
      'Pharmacies are plentiful and helpful; the duty rota for nights is posted in the window. Tap water in Athens is safe.',
    ],
    cityNotes: {
      Athens: [
        'The Acropolis metro and the climb itself are pickpocket spots. Keep the phone put away in the crush at the gate.',
        'Some blocks around Omonia feel rough after dark. Stay on the lit main streets or take a taxi late.',
      ],
    },
  },

  Spain: {
    country: 'Spain',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [{ label: 'All emergencies', number: '112' }],
    safetyNotes: [
      'Barcelona has some of the most skilled pickpockets in Europe, on La Rambla, in the metro, and at Sagrada Família. Bag across your body, phone never on the café table.',
      'The "bird dropping" trick: something lands on you, a helpful stranger wipes it off, and your bag is gone. Keep hold of your bag and clean up somewhere private.',
      'Anyone claiming to be plain clothes police who asks to see your wallet or cash "for inspection" is a thief. Real officers do not do this on the street. Say you will go to the police station.',
      'Club promoters handing out "free entry" wristbands on the beach are not a scam as such, but the clubs are where spiked drinks and phone theft cluster. Watch your drink and your phone.',
    ],
    healthNotes: [
      'Tap water is safe, though Barcelona tap water tastes of minerals and many people buy bottled.',
      'Pharmacies (green cross) are skilled and one per district is open 24 hours on a posted rota. Small shops and sights close for a few hours mid afternoon.',
    ],
    cityNotes: {
      Barcelona: [
        'La Rambla and the metro stations around it are the peak pickpocket zone. Nothing valuable in outside pockets, ever.',
        'On the beach, take turns swimming. Bags left on towels walk away.',
      ],
    },
  },

  Germany: {
    country: 'Germany',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '110' },
      { label: 'Fire and ambulance', number: '112' },
    ],
    safetyNotes: [
      'Clipboard petition collectors at the Brandenburg Gate and other Berlin sights are a distraction for theft. Do not stop or sign.',
      'Pickpockets work Alexanderplatz, the Ring lines, and crowded U Bahn interchanges. Bag in front at the doors.',
      'At Hauptbahnhof and other big stations, one person asking for help with a ticket machine while a partner takes your bag is a known pattern. Keep luggage between your feet and zipped.',
      'Card payment is common now but not universal; small bars and bakeries may be cash only. Carry some euros.',
    ],
    healthNotes: [
      'Pharmacies (Apotheke, red A sign) are highly trained; the night and Sunday duty pharmacy (Notdienst) is posted in every window.',
      'Almost everything closes on Sundays. Buy medicines and essentials on Saturday.',
      'Tap water is safe and good everywhere.',
    ],
    cityNotes: {
      Berlin: [
        'The petition crews and "deaf charity" collectors around the Brandenburg Gate are persistent. A head shake and walking on ends it.',
        'Late night U Bahn is generally fine; sit in cars with other people in them.',
      ],
    },
  },

  'United Kingdom': {
    country: 'United Kingdom',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '999' },
      {
        label: 'Urgent health advice (NHS 111)',
        number: '111',
        note: 'Free advice line for urgent but not life threatening problems.',
      },
    ],
    safetyNotes: [
      'Phone snatching by riders on e bikes and mopeds is the signature London street crime. Keep your phone away from the kerb edge and do not walk along reading it.',
      'Pickpockets work Oxford Street, the Tube at rush hour, and theatre crowds. Bag zipped and in front.',
      'Buy theatre and event tickets from the venue box office or its official seller. Street "ticket agents" sell fakes.',
      'Only use licensed black cabs or minicabs you booked. Unbooked minicabs touting at the kerb are unlicensed and uninsured.',
    ],
    healthNotes: [
      'Pharmacies give free advice and many treat minor illnesses on the spot. For anything urgent but not an emergency, NHS 111 (above) will direct you.',
      'Tap water is safe everywhere.',
    ],
    cityNotes: {
      London: [
        'Hold your phone with both hands or not at all near the kerb in the center; snatch riders mount pavements too.',
        'The Tube is safe late, but the walk from smaller stations can be quiet. Plan the last stretch before you set out.',
      ],
    },
  },

  'United States': {
    country: 'United States',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [{ label: 'All emergencies', number: '911' }],
    safetyNotes: [
      'In San Francisco, car break ins are constant: never leave anything visible in a parked car, not even a cable or a jacket. Take bags with you or leave them at the hotel.',
      'In New York, costumed characters in Times Square who pose with you will demand payment afterwards, sometimes aggressively. Do not stop for the photo unless you mean to pay.',
      'Keep bags in front of you on subway platforms and in rush hour crowds in both cities; phone snatching at closing doors happens.',
      'Only use marked taxis or rideshare apps you called. Drivers touting rides inside airport terminals are unlicensed.',
    ],
    healthNotes: [
      'Healthcare is very expensive without insurance. Even a short emergency room visit can run to thousands of dollars; make sure your travel insurance covers the US.',
      'Pharmacy chains (CVS, Walgreens) have walk in clinics for minor problems and are far cheaper than an emergency room.',
      'Tap water is safe in both New York and San Francisco.',
    ],
    cityNotes: {
      'New York City': [
        'On late night subway rides, the car nearest the conductor (usually the middle, marked by a black and white board on the platform wall) is the staffed one.',
        'Times Square crowds are pickpocket friendly. Bag in front, phone away.',
      ],
      'San Francisco': [
        'Some blocks in and around the Tenderloin are rough, especially after dark. Route around them rather than through.',
        'Never leave luggage in a rental car, even in the trunk, in tourist areas. Break ins take seconds.',
      ],
    },
  },

  Italy: {
    country: 'Italy',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      { label: 'Ambulance', number: '118' },
    ],
    safetyNotes: [
      'Rome bus 64 and the Termini station area are famous pickpocket ground. Bag across your body, nothing in back pockets.',
      'Anyone claiming to be plain clothes police who wants to inspect your wallet or cash is a thief. Real officers do not do this. Offer to go to the station.',
      'The costumed "gladiators" at the Colosseum demand steep payment after a photo. Agree a price first or do not pose.',
      'A cover charge (coperto) on a restaurant bill is normal and legal. What is not normal is prices that differ from the menu you were shown; check the menu before ordering near major sights.',
    ],
    healthNotes: [
      'Pharmacies (green cross) advise well and can measure blood pressure and handle minor problems; the night rota is posted in the window.',
      'Tap water is safe, including Rome public drinking fountains (nasoni), which run constantly and are clean.',
      'Summer heat in Rome is heavy. Carry water and plan shade into the middle of the day.',
    ],
    cityNotes: {
      Rome: [
        'Termini station and the metro line to the Vatican are the pickpocket peak. Keep your phone away from the doors.',
        'Around the Colosseum, ignore anyone who tries to hand you a rose or bracelet "for free". It will not stay free.',
      ],
    },
  },

  Egypt: {
    country: 'Egypt',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '122' },
      { label: 'Tourist police', number: '126' },
      { label: 'Ambulance', number: '123' },
      { label: 'Fire', number: '180' },
    ],
    safetyNotes: [
      'At Giza and other sites, self appointed "guides" and helpers will grab your camera to take your photo, walk you somewhere "secret", or insist a path is closed, all for a fee. A firm "la shukran" (no thank you) and walking on is the answer.',
      'For camel and horse rides, agree the total price, including getting off, before you mount. The dismount fee is the oldest trick at the pyramids.',
      'Agree taxi fares before the doors close, or use Uber or Careem in Cairo, where the price is set in the app.',
      'Shop "gifts" of perfume or papyrus offered by new friends are a funnel into a hard sell. There is no obligation; leave when you want.',
    ],
    healthNotes: [
      'Do not drink tap water, and check bottled water seals. Ice in established places is factory made and fine.',
      'Stomach upsets are common in the first days. Pharmacies are plentiful, cheap, and used to exactly this; ask there first.',
      'The sun and dry heat dehydrate quietly. Carry water even on short outings.',
    ],
    cityNotes: {
      Cairo: [
        'The Giza plateau touts are the most persistent in the country. Book an official guide or none, and keep tickets bought only at the official booth.',
        'Crossing big Cairo roads takes nerve: walk steadily at an even pace and let traffic flow around you, as locals do.',
      ],
    },
  },

  Morocco: {
    country: 'Morocco',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police (in cities)', number: '19' },
      { label: 'Ambulance and fire', number: '15' },
      {
        label: 'Gendarmerie (outside cities)',
        number: '177',
        note: 'For roads and rural areas.',
      },
    ],
    safetyNotes: [
      'In the Marrakech medina, young men will insist you are going the wrong way ("that street is closed") and lead you to a tannery or shop, then demand payment. Smile, keep walking your own route.',
      'Henna artists may grab your hand and start drawing before you agree, then charge heavily. Keep hands free and agree any price in full before anything starts.',
      'In taxis, insist on the meter (compteur) or agree the full fare before moving. A "broken" meter at the medina gates is a routine overcharge.',
      'Haggling in the souks is expected and good natured; start well below the first price. In fixed price shops the tag is the price.',
    ],
    healthNotes: [
      'Drink bottled water. Mint tea is made with boiled water and is safe and offered everywhere.',
      'If your stomach is delicate, skip raw salads and unpeeled fruit in the first days, and eat where the turnover is fast.',
      'Pharmacies (green crescent or cross) are plentiful and helpful; one per area is on night duty, posted in the window.',
    ],
    cityNotes: {
      Marrakech: [
        'The lanes around the tanneries are where the "helpful guide" pattern is strongest. You do not need a guide for the medina; a map app works.',
        'Jemaa el Fnaa at night is wonderful and chaotic. Keep your phone and wallet in front pockets or a zipped bag.',
      ],
    },
  },

  India: {
    country: 'India',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '112' },
      { label: 'Ambulance', number: '108' },
      {
        label: 'Tourist infoline',
        number: '1800111363',
        note: 'The national tourist help line, free, in several languages.',
      },
    ],
    safetyNotes: [
      'A taxi or rickshaw driver who says your hotel is closed, burned down, or full is running a commission detour to another hotel or a travel shop. Insist on your destination or get out.',
      'At airports and stations, use the prepaid taxi booth inside the terminal; the fare is fixed and receipted.',
      'Auto rickshaws should run on the meter ("meter se chalo"). If the meter is "broken", agree the fare in full before you move.',
      'Strangers offering a gem export "business opportunity" or a government emporium sale are running a classic scam. There is no easy export profit.',
    ],
    healthNotes: [
      'Drink bottled (check the seal) or properly filtered water only, and skip ice outside established places.',
      'In monsoon months, dengue and malaria are real risks in cities too. Use repellent and cover up at dawn and dusk.',
      'Pharmacies sell a great deal over the counter and are a good first stop for minor problems, but carry your specific prescriptions from home.',
    ],
    cityNotes: {
      Mumbai: [
        'The prepaid taxi counter inside the airport arrivals hall is the calm way into the city; ignore the drivers touting outside.',
        'Local trains are the city lifeline but brutally crowded at peak hours. First class or off peak is worth it with luggage.',
      ],
    },
  },

  China: {
    country: 'China',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '110' },
      { label: 'Ambulance', number: '120' },
      { label: 'Fire', number: '119' },
    ],
    safetyNotes: [
      'The tea house scam: friendly young people invite you to practice English over tea, and the bill arrives at hundreds of dollars. Decline invitations from strangers near major sights.',
      'The "art student" version invites you to an exhibition that ends in pressure to buy overpriced paintings. Same answer: decline.',
      'Use the DiDi app or metered taxis, and have your destination written in Chinese characters; most drivers do not read pinyin or speak English.',
      'Many Western apps and sites are blocked. Sort a VPN before you arrive, and download offline maps and translation packs.',
    ],
    healthNotes: [
      'Drink bottled water; tap water is not for drinking.',
      'Air quality in northern cities can be poor in winter. A mask on hazy days is normal local practice.',
      'Big city hospitals have international clinics with English speaking staff; your hotel can direct you.',
    ],
    cityNotes: {},
  },

  'Hong Kong': {
    country: 'Hong Kong',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [{ label: 'All emergencies', number: '999' }],
    safetyNotes: [
      'Hong Kong is very safe; street crime against visitors is rare. The common losses are phones and wallets left on café tables and in bars.',
      'People in monk dress asking for money on the street are fakes; ordained monks do not solicit cash. Walk on.',
      'Compare rates at a few money changers before exchanging cash; the spread between shops, including in Chungking Mansions, is wide. Count your money at the counter.',
      'If a taxi driver refuses your destination or the meter, note the plate number on the door card; reporting it is normal and taken seriously.',
    ],
    healthNotes: [
      'Tap water meets international standards, though many locals drink bottled or boiled. Either is fine.',
      'In summer, typhoon signals change transport fast. At signal 8 and above, stay in and follow hotel guidance.',
      'Mosquitoes in country parks can carry dengue, rarely. Use repellent on hikes.',
    ],
    cityNotes: {
      'Hong Kong': [
        'Tsim Sha Tsui camera and electronics shops with "special today only" prices are the classic tourist trap. Buy electronics from the big chains (Fortress, Broadway) instead.',
      ],
    },
  },

  Singapore: {
    country: 'Singapore',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '999' },
      { label: 'Ambulance and fire', number: '995' },
    ],
    safetyNotes: [
      'Singapore is exceptionally safe and strictly policed. Fines for littering and smoking outside designated areas are real and enforced.',
      'Never carry packages or anything else across a border for someone else. Drug trafficking carries the death penalty, and ignorance is not a defense.',
      'Almost all scams targeting visitors are phone and online (fake officials, fake delivery fees). Nobody official will ever ask you to move money by phone.',
      'Chewing gum is not sold, and vaping is illegal, including for visitors. Leave vapes at home; they are confiscated.',
    ],
    healthNotes: [
      'Tap water is safe and good.',
      'Dengue exists in Singapore. Use repellent in parks and green areas, and see a doctor promptly for a sudden high fever.',
      'The heat and humidity are year round and deceptive. Drink water steadily, not just when thirsty.',
    ],
    cityNotes: {
      Singapore: [
        'Sim Lim Square has a better reputation than it once did, but for electronics the big chains are still the safe buy.',
      ],
    },
  },

  'South Korea': {
    country: 'South Korea',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '112' },
      { label: 'Fire and ambulance', number: '119' },
      {
        label: 'Tourist information hotline',
        number: '1330',
        note: 'Travel help and interpretation, day and night.',
      },
    ],
    safetyNotes: [
      'Seoul is very safe, including at night. The main visitor losses are phones and wallets left behind in bars and taxis; the 1330 hotline can help you call around for them.',
      'In Itaewon and Hongdae, bar touts promising cheap drinks can lead to inflated bills. Choose your own bar and check prices on the menu.',
      'Taxis are metered and generally honest; use the Kakao T or UT apps if you want the fare and route on record.',
      'Watch your drink in nightlife districts, as anywhere. Spiking is uncommon but reported.',
    ],
    healthNotes: [
      'Pharmacies (yakguk, red cross style sign) are plentiful; many common remedies need a quick doctor visit first, which is cheap and fast at clinics.',
      'Tap water is safe, though many locals use filtered water at home.',
      'Winter in Seoul is bitterly cold and summer is humid with heavy rain. Dress for the actual season, not the calendar.',
    ],
    cityNotes: {
      Seoul: [
        'Myeongdong cosmetic shops run constant "one day sales". Prices are fine to compare across the street before buying.',
      ],
    },
  },

  Australia: {
    country: 'Australia',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'All emergencies', number: '000' },
      {
        label: 'All emergencies from a mobile',
        number: '112',
        note: 'Works from mobile phones as an alternative to 000.',
      },
    ],
    safetyNotes: [
      'Sydney is safe by big city standards. Standard care applies: valuables out of sight in parked cars, and awareness late at night around Kings Cross and Oxford Street.',
      'Card skimming and fake "ATO" or bank phone scams are the common frauds; no bank or agency will ask you to move money by phone.',
      'In the surf, the danger is real: swim between the red and yellow flags at patrolled beaches. Rips pull even strong swimmers out fast.',
    ],
    healthNotes: [
      'The sun is the main health risk. UV is extreme even on cloudy days: SPF 50 sunscreen, a hat, and water are not optional.',
      'Pharmacists give excellent free advice and are the right first stop for minor problems.',
      'Tap water is safe everywhere.',
    ],
    cityNotes: {
      Sydney: [
        'At unpatrolled beaches, do not swim. The flags mark the watched, safer water, and they move with conditions.',
      ],
    },
  },

  Argentina: {
    country: 'Argentina',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '911' },
      { label: 'Police (alternate)', number: '101' },
      { label: 'Ambulance', number: '107' },
      { label: 'Fire', number: '100' },
      {
        label: 'Tourist police (Buenos Aires)',
        number: '+54 911 5050 9260',
        note: 'The Comisaría del Turista, for visitor crime reports in the capital. Answered 24 hours, also on WhatsApp.',
      },
    ],
    safetyNotes: [
      'The mustard trick: someone squirts sauce or liquid on you, and a "helpful" stranger cleans it off while a partner takes your bag. Keep hold of your bag, walk into a shop, and clean up there.',
      'Phone snatching by passing motorbike riders ("motochorros") is common in central Buenos Aires. Do not walk along with your phone out; step into a doorway to check it.',
      'Use radio taxis you or the restaurant called, or rideshare apps, especially at night. Do not hail from the street in the center.',
      'Change money only at banks or established exchange houses. Street changers on Calle Florida hand out fake notes, and informal rates are never worth the risk for a visitor.',
    ],
    healthNotes: [
      'Tap water in Buenos Aires is safe to drink.',
      'Dengue occurs in the warm months. Use repellent, especially at dawn and dusk.',
      'Pharmacies are plentiful and pharmacists can supply and advise on a wide range of remedies.',
    ],
    cityNotes: {
      'Buenos Aires': [
        'Around Retiro station and the Florida pedestrian street, keep your phone pocketed and your bag in front.',
        'La Boca is for daytime, on the main colorful streets around Caminito. Do not wander its side streets.',
      ],
    },
  },

  Brazil: {
    country: 'Brazil',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '190' },
      { label: 'Ambulance (SAMU)', number: '192' },
      { label: 'Fire', number: '193' },
      {
        label: 'Tourist police (Rio de Janeiro)',
        number: '+552123322924',
        note: 'The DEAT tourist police station line in Rio.',
      },
    ],
    safetyNotes: [
      'In Rio, keep your phone out of sight on the street and on buses. Snatch theft, including from car windows, is the everyday crime; check your phone inside a shop, not at the kerb.',
      'Take minimal valuables to the beach: no jewelry, one card or a little cash, and use a kiosk or a friend as your base rather than an unattended towel.',
      'Use Uber or taxis from official ranks, especially at night and from the airport. Do not accept rides from drivers touting inside terminals.',
      'Do not wander into favelas on your own. Visits go with a reputable local guide from the community, booked in advance.',
    ],
    healthNotes: [
      'Dengue is common, including in Rio. Use repellent daily and see a doctor for a sudden fever with aches.',
      'Drink bottled or filtered water. Most restaurants serve filtered water and ice made from it.',
      'The sun at Rio latitude burns fast, even through cloud. Reapply sunscreen after swimming.',
    ],
    cityNotes: {
      'Rio de Janeiro': [
        'The Centro business district empties at night and on Sundays. Sightsee there in working hours and ride out after dark.',
        'At Carnival and big events, carry only what you can afford to lose, in a front pocket or money belt.',
      ],
    },
  },

  'South Africa': {
    country: 'South Africa',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [
      { label: 'Police', number: '10111' },
      { label: 'Ambulance', number: '10177' },
      {
        label: 'All emergencies from a mobile',
        number: '112',
        note: 'The mobile network emergency number.',
      },
    ],
    safetyNotes: [
      'On Table Mountain and Lion Head, hikers do get mugged, usually alone and off the busy routes. Hike in a group, on popular paths, in daylight, and tell your lodging your plan.',
      'Smash and grab theft from cars at traffic lights happens in city centers. Keep doors locked and everything, including bags, in the boot or out of sight.',
      'Use Uber or a hotel arranged car rather than hailing taxis, and avoid walking in downtown business districts after dark, even short distances.',
      'Do not display cash, jewelry, or a phone on the street in busy centers. Draw money at ATMs inside malls or bank branches.',
    ],
    healthNotes: [
      'Tap water in Cape Town and the main cities is safe to drink.',
      'The Cape sun is fierce and the wind hides the burn. Sunscreen and water on every hike.',
      'Pharmacy chains (Clicks, Dis-Chem) give good advice; private hospitals in Cape Town are excellent if you need one.',
    ],
    cityNotes: {
      'Cape Town': [
        'Start Table Mountain routes early, check the wind forecast first, and come down before dark. The cable car stops in high wind, sometimes suddenly.',
        'Long Street is lively at night; keep the same phone and bag discipline as any big nightlife strip.',
      ],
    },
  },

  Iceland: {
    country: 'Iceland',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [{ label: 'All emergencies', number: '112' }],
    safetyNotes: [
      'Reykjavik is very safe. In Iceland the dangers are natural, not criminal, and they are not exaggerated on the signs.',
      'At Reynisfjara black beach, sneaker waves have killed visitors who stood at the waterline for photos. Stay well back from the water, always.',
      'Weather changes in minutes and closes roads, especially in winter. Check road.is and vedur.is before any drive, and never cross a barrier or a closed road sign.',
      'Register your travel plan at safetravel.is when hiking or driving the highlands, and carry a charged phone; coverage is good but rescue is far away.',
    ],
    healthNotes: [
      'Cold tap water is pure spring water and excellent. The hot tap smells of sulfur; that is normal geothermal water and safe, but drink from the cold tap.',
      'Pharmacies (apótek) exist in towns only. Carry your regular medicines with you; the next town can be hours away.',
    ],
    cityNotes: {
      Reykjavik: [
        'The main street, Laugavegur, is calm; the practical note is ice. Pavements freeze hard in winter, and shoe grips are worth packing.',
      ],
    },
  },

  Türkiye: {
    country: 'Türkiye',
    sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
    emergency: [{ label: 'All emergencies', number: '112' }],
    safetyNotes: [
      'The shoe shine trick in Istanbul: a brush "accidentally" drops in front of you; when you return it, your shoes are shined and a large payment is demanded for the "free" service. Do not pick up the brush.',
      'A friendly stranger who steers you to a bar in Beyoğlu or around Taksim, orders drinks, and leaves you with a bill for hundreds is running a well worn scam. Choose your own places.',
      'Carpet and leather shops offer tea and wonderful stories. Browsing obliges you to nothing; the pressure is theater. Walk out when you are done.',
      'In taxis, insist the meter runs, and follow the route on your own map. The scenic detour is the common overcharge.',
    ],
    healthNotes: [
      'Most visitors drink bottled water; tap water is treated but often heavily chlorinated. Bottled is cheap everywhere.',
      'Pharmacies (eczane, red E sign) are skilled and plentiful; the night duty pharmacy (nöbetçi) is posted in the window.',
      'Summer in Istanbul is hot and the city is steep. Pace the hills and carry water.',
    ],
    cityNotes: {
      Istanbul: [
        'Around the Grand Bazaar and Sultanahmet, "helpful" men steering you to a cousin shop are on commission. Thank them and keep your own plan.',
        'The tram and the Taksim crush are pickpocket friendly. Bag in front at the doors.',
      ],
    },
  },
};

// City to content key, built from the builder catalog so the two never
// drift: every catalog city resolves to its country's content. The
// extras cover places the catalog or the sample trips name that are
// not catalog cities themselves, and the one catalog city whose
// services differ from its catalog country (Hong Kong).
/** The date the content was written, stated as a writing date and never as a verification date. */
export const ESSENTIALS_CONTENT_WRITTEN_ON = '2026-11-28';

/**
 * Per country provenance: when this entry was written, and the named official pages to check it
 * against. It says plainly that the content has not been checked against them on a recorded date.
 */
export function essentialsSourceNote(country: string): string {
  return (
    country +
    ': written for this app on 28 November 2026 from general travel guidance, ' +
    'not as a verification and not checked against an official page on any recorded date, so the date is when it was written, ' +
    'not when it was verified. To check it: the UK foreign travel advice for ' + country +
    ', the US State Department travel advisory for ' + country +
    ', and the CDC travelers health page for ' + country +
    '. Confirm emergency numbers and rules with an official source before you rely on them.'
  );
}

for (const entry of Object.values(ESSENTIALS_CONTENT)) entry.sourceNote = essentialsSourceNote(entry.country);

const CITY_TO_CONTENT_KEY: Readonly<Record<string, string>> = (() => {
  const map: Record<string, string> = {};
  for (const candidate of PLACE_CANDIDATES) {
    map[candidate.city.trim().toLowerCase()] = candidate.country;
  }
  map['hong kong'] = 'Hong Kong';
  map['osaka'] = 'Japan';
  map['porto'] = 'Portugal';
  map['teotihuacan'] = 'Mexico';
  map['teotihuacán'] = 'Mexico';
  return map;
})();

/** Every country named in the builder places catalog, in catalog order. */
export function catalogCountries(): string[] {
  const seen: string[] = [];
  for (const candidate of PLACE_CANDIDATES) {
    if (!seen.includes(candidate.country)) seen.push(candidate.country);
  }
  return seen;
}

/** Content for a country name, spelled as the catalog spells it or
 *  through the countryKey fold: the content is keyed 'Türkiye' while
 *  other datasets and callers may say 'Turkey', and the unmodified
 *  exact-key lookup returned null for the other spelling (pass 3,
 *  slice 28). */
export function essentialsForCountry(country: string): CountryEssentials | null {
  const exact = ESSENTIALS_CONTENT[country.trim()];
  if (exact) return exact;
  const wanted = countryKey(country);
  if (!wanted) return null;
  for (const content of Object.values(ESSENTIALS_CONTENT)) {
    if (countryKey(content.country) === wanted) return content;
  }
  return null;
}

/**
 * Content for a place a traveler might name: a catalog city, one of
 * the extra places above, or a country itself. Case insensitive.
 * Returns null when the place is not covered, never a guess.
 */
export function contentForPlace(place: string): CountryEssentials | null {
  const wanted = place.trim().toLowerCase();
  if (!wanted) return null;
  const key = CITY_TO_CONTENT_KEY[wanted];
  if (key) return ESSENTIALS_CONTENT[key] ?? null;
  for (const content of Object.values(ESSENTIALS_CONTENT)) {
    if (content.country.toLowerCase() === wanted) return content;
  }
  // The shared gazetteer knows far more cities, airport codes and spellings than the list above.
  const country = countryForPlaceShared(place);
  if (country) {
    for (const content of Object.values(ESSENTIALS_CONTENT)) {
      if (content.country === country) return content;
    }
  }
  return null;
}

/** The country key a destination string resolves to, or null. */
function contentKeyForPlace(place: string): string | null {
  const content = contentForPlace(place);
  return content ? content.country : null;
}

export interface EssentialsSection {
  content: CountryEssentials;
  /** The trip's destinations (as written) that fall in this country. */
  cities: string[];
}

/**
 * The Essentials sections for a trip: one per country the trip visits,
 * in first visit order (the order its destinations first name a place
 * in that country). Destinations that resolve to no content are
 * skipped silently; the view shows what exists and nothing invented.
 */
export function essentialsForTrip(trip: Trip): EssentialsSection[] {
  const sections: EssentialsSection[] = [];
  const byKey = new Map<string, EssentialsSection>();
  for (const destination of trip.destinations) {
    const key = contentKeyForPlace(destination);
    if (!key) continue;
    let section = byKey.get(key);
    if (!section) {
      const content = ESSENTIALS_CONTENT[key];
      if (!content) continue;
      section = { content, cities: [] };
      byKey.set(key, section);
      sections.push(section);
    }
    if (!section.cities.includes(destination)) section.cities.push(destination);
  }
  return sections;
}

export interface UncoveredDestination {
  destination: string;
  /** The country the gazetteer resolves it to, or null when the place is not recognised at all. */
  country: string | null;
}

/**
 * Destinations of the trip that have no offline safety guide. The view says so out loud
 * (with honest generic steps) instead of leaving the country out and letting a traveler
 * assume it was checked.
 */
export function uncoveredForTrip(trip: Trip): UncoveredDestination[] {
  const out: UncoveredDestination[] = [];
  const seen = new Set<string>();
  for (const destination of trip.destinations) {
    if (contentKeyForPlace(destination)) continue;
    const country = countryForPlaceShared(destination);
    const key = (country ?? destination).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ destination, country });
  }
  return out;
}

/** City safety notes for one named city, or an empty list. */
export function cityNotesFor(city: string): string[] {
  const content = contentForPlace(city);
  if (!content) return [];
  for (const [name, notes] of Object.entries(content.cityNotes)) {
    if (name.toLowerCase() === city.trim().toLowerCase()) return notes;
  }
  return [];
}
