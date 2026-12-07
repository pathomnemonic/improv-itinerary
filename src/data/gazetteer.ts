// One shared answer to "which country is this place in?". Every offline feature that keys on a
// country (Essentials, phrases, dishes, Learn, readiness, Wrapped) used to carry its own short
// list of cities, built around the first trip the app was tested with, so a trip anywhere else
// silently got nothing. This table is the single fallback they all use now: major cities and
// destinations, airport codes, and the common spellings of country names. It is a lookup, not a
// guide: it only says where a place is. Unknown places return null, never a guess.

const CITIES: Readonly<Record<string, string>> = {
  Portugal: 'Lisbon|Porto|Faro|Funchal|Coimbra|Braga|Sintra|Lagos|Albufeira|Cascais|Evora|Aveiro|Guimaraes|Ponta Delgada|Nazare|Tavira',
  Spain: 'Madrid|Barcelona|Seville|Valencia|Granada|Malaga|Bilbao|San Sebastian|Palma|Ibiza|Toledo|Cordoba|Zaragoza|Santiago de Compostela|Tenerife|Las Palmas|Girona|Salamanca|Cadiz|Marbella',
  France: 'Paris|Lyon|Marseille|Nice|Bordeaux|Toulouse|Strasbourg|Nantes|Lille|Cannes|Avignon|Montpellier|Annecy|Chamonix|Biarritz|Rouen|Dijon|Reims|Colmar',
  Italy: 'Rome|Milan|Florence|Venice|Naples|Turin|Bologna|Verona|Pisa|Siena|Genoa|Palermo|Catania|Cagliari|Bari|Amalfi|Sorrento|Positano|Como|Lecce|Matera|Taormina',
  Germany: 'Berlin|Munich|Hamburg|Frankfurt|Cologne|Dusseldorf|Stuttgart|Dresden|Leipzig|Nuremberg|Heidelberg|Bremen|Hanover|Freiburg',
  Netherlands: 'Amsterdam|Rotterdam|The Hague|Utrecht|Eindhoven|Maastricht|Haarlem|Delft|Leiden|Groningen',
  Belgium: 'Brussels|Bruges|Antwerp|Ghent|Liege|Leuven',
  Switzerland: 'Zurich|Geneva|Bern|Basel|Lucerne|Zermatt|Interlaken|Lausanne|Lugano|Davos',
  Austria: 'Vienna|Salzburg|Innsbruck|Graz|Hallstatt|Linz',
  'Czech Republic': 'Prague|Brno|Cesky Krumlov|Karlovy Vary',
  Poland: 'Warsaw|Krakow|Gdansk|Wroclaw|Poznan|Lodz',
  Hungary: 'Budapest|Debrecen|Eger',
  Greece: 'Athens|Thessaloniki|Santorini|Mykonos|Crete|Heraklion|Chania|Rhodes|Corfu|Naxos|Delphi|Meteora|Nafplio|Paros',
  Croatia: 'Zagreb|Dubrovnik|Split|Zadar|Hvar|Pula|Rovinj|Plitvice',
  Slovenia: 'Ljubljana|Bled',
  Montenegro: 'Kotor|Budva|Podgorica',
  Albania: 'Tirana|Saranda|Berat',
  Romania: 'Bucharest|Cluj-Napoca|Brasov|Sibiu|Timisoara',
  Bulgaria: 'Sofia|Plovdiv|Varna',
  Serbia: 'Belgrade|Novi Sad',
  'Bosnia and Herzegovina': 'Sarajevo|Mostar',
  Ireland: 'Dublin|Galway|Cork|Killarney|Dingle',
  'United Kingdom': 'London|Edinburgh|Manchester|Liverpool|Glasgow|Birmingham|Bristol|Oxford|Cambridge|Bath|York|Brighton|Cardiff|Belfast|Inverness|Leeds|Newcastle|Canterbury|Stonehenge|Aberdeen',
  Iceland: 'Reykjavik|Akureyri|Vik|Keflavik',
  Norway: 'Oslo|Bergen|Tromso|Stavanger|Trondheim|Alesund|Lofoten',
  Sweden: 'Stockholm|Gothenburg|Malmo|Uppsala|Kiruna',
  Denmark: 'Copenhagen|Aarhus|Odense|Aalborg',
  Finland: 'Helsinki|Rovaniemi|Tampere|Turku',
  Estonia: 'Tallinn|Tartu',
  Latvia: 'Riga',
  Lithuania: 'Vilnius|Kaunas',
  Malta: 'Valletta|Sliema',
  Cyprus: 'Nicosia|Paphos|Limassol|Larnaca',
  'Türkiye': 'Istanbul|Ankara|Izmir|Antalya|Cappadocia|Goreme|Bodrum|Pamukkale|Fethiye|Marmaris|Bursa|Ephesus|Trabzon',
  Georgia: 'Tbilisi|Batumi|Kutaisi|Kazbegi',
  Armenia: 'Yerevan',
  Azerbaijan: 'Baku',
  Russia: 'Moscow|Saint Petersburg|St Petersburg|Kazan|Sochi',
  Ukraine: 'Kyiv|Kiev|Lviv|Odesa',
  Morocco: 'Marrakech|Marrakesh|Casablanca|Fez|Fes|Rabat|Tangier|Chefchaouen|Essaouira|Agadir|Merzouga|Ouarzazate',
  Egypt: 'Cairo|Giza|Luxor|Aswan|Alexandria|Sharm El Sheikh|Hurghada|Dahab|Abu Simbel',
  Tunisia: 'Tunis|Djerba|Sousse|Hammamet',
  Jordan: 'Amman|Petra|Aqaba|Wadi Rum|Jerash',
  Israel: 'Jerusalem|Tel Aviv|Haifa|Eilat',
  'United Arab Emirates': 'Dubai|Abu Dhabi|Sharjah',
  Oman: 'Muscat|Salalah',
  Qatar: 'Doha',
  'Saudi Arabia': 'Riyadh|Jeddah|Mecca|Medina|AlUla',
  Kenya: 'Nairobi|Mombasa|Masai Mara|Maasai Mara|Amboseli|Diani',
  Tanzania: 'Dar es Salaam|Zanzibar|Arusha|Serengeti|Kilimanjaro|Ngorongoro',
  Uganda: 'Kampala|Entebbe',
  Rwanda: 'Kigali',
  Ethiopia: 'Addis Ababa|Lalibela',
  Ghana: 'Accra|Kumasi',
  Senegal: 'Dakar',
  Namibia: 'Windhoek|Swakopmund|Sossusvlei',
  Botswana: 'Gaborone|Maun|Chobe',
  Zambia: 'Lusaka|Livingstone',
  Zimbabwe: 'Harare|Victoria Falls',
  Mauritius: 'Port Louis',
  Seychelles: 'Victoria|Mahe|Praslin',
  Madagascar: 'Antananarivo',
  'South Africa': 'Cape Town|Johannesburg|Durban|Pretoria|Stellenbosch|Port Elizabeth|Kruger|Franschhoek|Hermanus|Knysna',
  'United States': 'Puerto Rico|San Juan|Ponce|US Virgin Islands|Saint Thomas|Saint Croix|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|West Virginia|Wisconsin|Wyoming|Great Smoky Mountains|Outer Banks|Napa|Key West|Cape Cod|Hot Springs|Little Rock|Memphis|Minneapolis|Kansas City|St Louis|Pittsburgh|Cleveland|Detroit|Baltimore|Tampa|Raleigh|Asheville|Santa Fe|Albuquerque|Tucson|Reno|Boise|Omaha|Milwaukee|Indianapolis|Columbus|Cincinnati|Louisville|Richmond|San Antonio|Sacramento|San Jose|Oakland|Santa Barbara|Palm Springs|Zion|Bryce Canyon|Moab|Glacier|Jackson Hole|Rapid City|Mount Rushmore|Bar Harbor|Burlington|New York|New York City|NYC|Los Angeles|San Francisco|Chicago|Las Vegas|Miami|Boston|Seattle|Washington|Washington DC|San Diego|New Orleans|Austin|Nashville|Orlando|Honolulu|Denver|Portland|Atlanta|Dallas|Houston|Phoenix|Philadelphia|Savannah|Yellowstone|Grand Canyon|Sedona|Maui|Anchorage|Salt Lake City|Charleston|Yosemite',
  Canada: 'Ontario|Quebec|British Columbia|Alberta|Nova Scotia|Manitoba|Saskatchewan|Newfoundland|Toronto|Vancouver|Montreal|Quebec City|Calgary|Banff|Ottawa|Victoria|Whistler|Halifax|Edmonton|Jasper|Niagara Falls',
  Mexico: 'Mexico City|Cancun|Tulum|Oaxaca|Guadalajara|Merida|Playa del Carmen|Puerto Vallarta|San Miguel de Allende|Monterrey|Puebla|Cabo San Lucas|Los Cabos|Guanajuato|Chichen Itza|San Cristobal de las Casas|Cozumel|Mazatlan|Tijuana|Isla Mujeres',
  Guatemala: 'Guatemala City|Antigua Guatemala|Antigua|Flores|Tikal|Lake Atitlan',
  Belize: 'Belize City|San Pedro|Caye Caulker',
  'Costa Rica': 'San Jose|La Fortuna|Monteverde|Tamarindo|Manuel Antonio|Arenal',
  Panama: 'Panama City|Bocas del Toro',
  Cuba: 'Havana|Trinidad|Varadero|Vinales',
  'Dominican Republic': 'Santo Domingo|Punta Cana|Puerto Plata',
  Jamaica: 'Kingston|Montego Bay|Negril',
  Bahamas: 'Nassau',
  Colombia: 'Bogota|Medellin|Cartagena|Cali|Santa Marta|Salento',
  Peru: 'Lima|Cusco|Cuzco|Machu Picchu|Arequipa|Aguas Calientes|Puno|Iquitos|Ollantaytambo',
  Ecuador: 'Quito|Guayaquil|Galapagos|Cuenca|Banos',
  Bolivia: 'La Paz|Uyuni|Sucre|Santa Cruz de la Sierra',
  Chile: 'Santiago|Valparaiso|Punta Arenas|San Pedro de Atacama|Puerto Varas|Torres del Paine|Easter Island',
  Argentina: 'Buenos Aires|Mendoza|Bariloche|Cordoba|Salta|Ushuaia|El Calafate|Iguazu|Rosario|El Chalten',
  Uruguay: 'Montevideo|Punta del Este|Colonia del Sacramento',
  Paraguay: 'Asuncion',
  Brazil: 'Rio de Janeiro|Sao Paulo|Salvador|Brasilia|Florianopolis|Recife|Fortaleza|Manaus|Foz do Iguacu|Belo Horizonte|Paraty|Curitiba|Natal|Porto Alegre',
  Japan: 'Tokyo|Kyoto|Osaka|Hiroshima|Nara|Sapporo|Fukuoka|Nagoya|Yokohama|Kobe|Nikko|Kanazawa|Okinawa|Naha|Hakone|Takayama|Nagasaki|Sendai|Kamakura|Koyasan',
  'South Korea': 'Seoul|Busan|Jeju|Incheon|Gyeongju|Daegu|Jeonju',
  China: 'Beijing|Shanghai|Guangzhou|Shenzhen|Chengdu|Xian|Xi\'an|Guilin|Hangzhou|Suzhou|Chongqing|Kunming|Lijiang|Yangshuo|Harbin|Nanjing|Macau|Wuhan|Zhangjiajie',
  'Hong Kong': 'Hong Kong|Kowloon',
  Taiwan: 'Taipei|Taichung|Tainan|Kaohsiung|Hualien',
  Mongolia: 'Ulaanbaatar',
  Thailand: 'Bangkok|Chiang Mai|Phuket|Krabi|Koh Samui|Pattaya|Ayutthaya|Chiang Rai|Koh Phi Phi|Koh Tao|Hua Hin|Pai|Kanchanaburi|Sukhothai|Koh Lanta|Koh Phangan',
  Vietnam: 'Hanoi|Ho Chi Minh City|Saigon|Da Nang|Hoi An|Hue|Nha Trang|Sapa|Ha Long|Halong Bay|Can Tho|Ninh Binh|Phu Quoc|Dalat|Phong Nha',
  Cambodia: 'Phnom Penh|Siem Reap|Sihanoukville|Kampot|Battambang|Koh Rong',
  Laos: 'Vientiane|Luang Prabang|Vang Vieng',
  Myanmar: 'Yangon|Mandalay|Bagan|Inle Lake',
  Malaysia: 'Kuala Lumpur|Penang|George Town|Langkawi|Malacca|Melaka|Kota Kinabalu|Kuching|Johor Bahru|Cameron Highlands',
  Singapore: 'Singapore',
  Indonesia: 'Jakarta|Bali|Ubud|Denpasar|Seminyak|Canggu|Yogyakarta|Surabaya|Lombok|Gili Islands|Komodo|Labuan Bajo|Bandung|Nusa Penida',
  Philippines: 'Manila|Cebu|Boracay|Palawan|El Nido|Coron|Davao|Siargao|Bohol',
  India: 'Delhi|New Delhi|Mumbai|Bengaluru|Bangalore|Chennai|Kolkata|Jaipur|Agra|Goa|Varanasi|Udaipur|Jodhpur|Kochi|Hyderabad|Pune|Rishikesh|Amritsar|Mysore|Manipal|Mangalore|Pushkar|Jaisalmer|Darjeeling|Leh|Shimla|Manali|Ahmedabad|Kerala|Munnar|Hampi|Lucknow|Chandigarh|Gokarna',
  Nepal: 'Kathmandu|Pokhara|Lukla|Namche Bazaar',
  'Sri Lanka': 'Colombo|Kandy|Galle|Ella|Sigiriya|Negombo|Nuwara Eliya',
  Maldives: 'Male',
  Bhutan: 'Thimphu|Paro',
  Bangladesh: 'Dhaka',
  Pakistan: 'Islamabad|Lahore|Karachi',
  Uzbekistan: 'Tashkent|Samarkand|Bukhara|Khiva',
  Kazakhstan: 'Almaty|Astana',
  Australia: 'Queensland|Tasmania|New South Wales|Western Australia|South Australia|Northern Territory|Sydney|Melbourne|Brisbane|Perth|Adelaide|Cairns|Gold Coast|Uluru|Alice Springs|Darwin|Hobart|Canberra|Byron Bay|Broome|Great Barrier Reef',
  'New Zealand': 'Auckland|Wellington|Queenstown|Christchurch|Rotorua|Milford Sound|Wanaka|Dunedin|Fiordland|Franz Josef|Kaikoura',
  Fiji: 'Suva|Nadi',
  'French Polynesia': 'Papeete|Bora Bora|Moorea',
  // Added Dec 7 to reach every sovereign country and the territories travelers book most.
  Luxembourg: 'Luxembourg City|Vianden|Echternach',
  Liechtenstein: 'Vaduz',
  Monaco: 'Monte Carlo|Monaco-Ville',
  'San Marino': 'San Marino',
  Andorra: 'Andorra la Vella|Grandvalira|Ordino',
  'Vatican City': 'Vatican City|Holy See',
  Slovakia: 'Bratislava|Kosice|Poprad|High Tatras|Banska Bystrica',
  'North Macedonia': 'Skopje|Ohrid|Bitola',
  Kosovo: 'Pristina|Prizren',
  Moldova: 'Chisinau|Orheiul Vechi',
  Belarus: 'Minsk|Brest|Grodno',
  Lebanon: 'Beirut|Byblos|Baalbek|Tripoli Lebanon',
  Syria: 'Damascus|Aleppo|Palmyra',
  Iraq: 'Baghdad|Erbil|Basra|Najaf|Karbala',
  Iran: 'Tehran|Isfahan|Shiraz|Yazd|Tabriz|Mashhad|Persepolis',
  Kuwait: 'Kuwait City',
  Bahrain: 'Manama',
  Yemen: 'Sanaa|Aden|Socotra',
  Afghanistan: 'Kabul|Kandahar|Herat|Mazar-i-Sharif',
  Turkmenistan: 'Ashgabat|Darvaza',
  Kyrgyzstan: 'Bishkek|Issyk-Kul|Karakol|Osh',
  Tajikistan: 'Dushanbe|Khujand|Pamir',
  'North Korea': 'Pyongyang',
  Brunei: 'Bandar Seri Begawan',
  'Timor-Leste': 'Dili',
  Macau: 'Macau|Macao|Taipa',
  Algeria: 'Algiers|Oran|Constantine|Tamanrasset',
  Libya: 'Tripoli|Benghazi|Leptis Magna',
  Sudan: 'Khartoum|Omdurman|Port Sudan',
  'South Sudan': 'Juba',
  Eritrea: 'Asmara|Massawa',
  Djibouti: 'Djibouti City',
  Somalia: 'Mogadishu|Hargeisa',
  Mauritania: 'Nouakchott|Nouadhibou',
  Mali: 'Bamako|Timbuktu|Djenne',
  'Burkina Faso': 'Ouagadougou|Bobo-Dioulasso',
  Niger: 'Niamey|Agadez',
  Nigeria: 'Lagos|Abuja|Port Harcourt|Kano|Ibadan|Calabar',
  Chad: "N'Djamena|Ndjamena",
  Cameroon: 'Yaounde|Douala|Limbe',
  'Central African Republic': 'Bangui',
  Gabon: 'Libreville|Lambarene',
  'Republic of the Congo': 'Brazzaville|Pointe-Noire',
  'Democratic Republic of the Congo': 'Kinshasa|Goma|Lubumbashi|Kisangani',
  'Equatorial Guinea': 'Malabo|Bata',
  Angola: 'Luanda|Benguela|Lubango',
  Mozambique: 'Maputo|Beira|Vilankulo|Tofo|Pemba|Bazaruto',
  Malawi: 'Lilongwe|Blantyre|Lake Malawi|Cape Maclear',
  Lesotho: 'Maseru',
  Eswatini: 'Mbabane|Manzini|Swaziland',
  Burundi: 'Gitega|Bujumbura',
  Togo: 'Lome|Kpalime',
  Benin: 'Cotonou|Porto-Novo|Ouidah',
  'Ivory Coast': 'Abidjan|Yamoussoukro|Grand-Bassam',
  Liberia: 'Monrovia',
  'Sierra Leone': 'Freetown',
  Guinea: 'Conakry',
  'Guinea-Bissau': 'Bissau',
  Gambia: 'Banjul|Serekunda',
  'Cape Verde': 'Praia|Mindelo|Sal|Boa Vista|Santo Antao',
  'Sao Tome and Principe': 'Sao Tome',
  Comoros: 'Moroni',
  Honduras: 'Tegucigalpa|San Pedro Sula|Roatan|Copan',
  'El Salvador': 'San Salvador|El Tunco|Santa Ana|Suchitoto',
  Nicaragua: 'Managua|Granada Nicaragua|Leon Nicaragua|San Juan del Sur|Ometepe',
  Haiti: 'Port-au-Prince|Cap-Haitien',
  'Trinidad and Tobago': 'Port of Spain|Tobago|San Fernando|Scarborough',
  Barbados: 'Bridgetown|Holetown|Oistins',
  'Saint Lucia': 'Castries|Soufriere|Rodney Bay',
  Grenada: "St George's|Saint George's",
  'Antigua and Barbuda': "St John's Antigua|Antigua|Barbuda|English Harbour",
  'Saint Kitts and Nevis': 'Basseterre|Charlestown|Nevis',
  'Saint Vincent and the Grenadines': 'Kingstown|Bequia|Mustique',
  Dominica: 'Roseau',
  Guyana: 'Georgetown Guyana|Kaieteur',
  Suriname: 'Paramaribo',
  Venezuela: 'Caracas|Maracaibo|Merida Venezuela|Angel Falls|Margarita Island|Los Roques',
  Bermuda: 'Hamilton Bermuda|Bermuda',
  'Cayman Islands': 'Grand Cayman|George Town Cayman|Cayman Brac',
  Aruba: 'Oranjestad|Aruba',
  'Curacao': 'Willemstad|Curacao',
  'Sint Maarten': 'Philipsburg|Sint Maarten|Saint Martin',
  'British Virgin Islands': 'Tortola|Virgin Gorda|Road Town',
  'Turks and Caicos': 'Providenciales|Grace Bay|Grand Turk',
  Greenland: 'Nuuk|Ilulissat|Kangerlussuaq',
  'Faroe Islands': 'Torshavn|Faroe Islands',
  Gibraltar: 'Gibraltar',
  'Papua New Guinea': 'Port Moresby|Mount Hagen|Kokopo',
  Samoa: 'Apia|Upolu|Savai',
  Tonga: 'Nukualofa|Vavau|Tongatapu',
  Vanuatu: 'Port Vila|Espiritu Santo|Tanna',
  'Solomon Islands': 'Honiara',
  Palau: 'Koror',
  Micronesia: 'Pohnpei|Chuuk|Yap|Kosrae',
  Kiribati: 'Tarawa|Kiritimati',
  Nauru: 'Nauru',
  Tuvalu: 'Funafuti',
  'Marshall Islands': 'Majuro',
  'Cook Islands': 'Rarotonga|Aitutaki',
  'New Caledonia': 'Noumea|Isle of Pines',
  Guam: 'Guam|Tumon|Hagatna',
};

// Airport codes for the same destinations; a booking often names only the airport.
const AIRPORTS: Readonly<Record<string, string>> = {
  Portugal: 'LIS OPO FAO FNC PDL',
  Spain: 'MAD BCN SVQ VLC AGP BIO PMI IBZ TFS LPA GRX',
  France: 'CDG ORY LYS MRS NCE BOD TLS SXB NTE',
  Italy: 'FCO CIA MXP LIN VCE FLR NAP TRN BLQ PSA PMO CTA',
  Germany: 'FRA MUC BER TXL HAM DUS CGN STR',
  Netherlands: 'AMS RTM EIN',
  Belgium: 'BRU CRL',
  Switzerland: 'ZRH GVA BSL',
  Austria: 'VIE SZG INN',
  'Czech Republic': 'PRG',
  Poland: 'WAW KRK GDN',
  Hungary: 'BUD',
  Greece: 'ATH SKG JTR JMK HER CHQ RHO CFU',
  Croatia: 'ZAG DBV SPU',
  Ireland: 'DUB SNN ORK',
  'United Kingdom': 'LHR LGW STN LTN LCY MAN EDI GLA BHX BRS',
  Iceland: 'KEF',
  Norway: 'OSL BGO TOS',
  Sweden: 'ARN GOT',
  Denmark: 'CPH',
  Finland: 'HEL',
  'Türkiye': 'IST SAW AYT ESB ADB DLM BJV',
  Morocco: 'CMN RAK FEZ TNG AGA RBA',
  Egypt: 'CAI HRG SSH LXR ASW',
  Jordan: 'AMM AQJ',
  Israel: 'TLV',
  'United Arab Emirates': 'DXB AUH SHJ',
  Qatar: 'DOH',
  Kenya: 'NBO MBA',
  Tanzania: 'DAR ZNZ JRO',
  Ethiopia: 'ADD',
  'South Africa': 'CPT JNB DUR',
  'United States': 'JFK LGA EWR LAX SFO ORD LAS MIA BOS SEA IAD DCA SAN MSY AUS BNA MCO HNL DEN PDX ATL DFW IAH PHX PHL',
  Canada: 'YYZ YVR YUL YYC YOW YHZ YQB',
  Mexico: 'MEX CUN GDL MID PVR SJD OAX TQO',
  'Costa Rica': 'SJO LIR',
  Cuba: 'HAV',
  Colombia: 'BOG MDE CTG',
  Peru: 'LIM CUZ AQP',
  Ecuador: 'UIO GYE GPS',
  Chile: 'SCL PUQ IPC',
  Argentina: 'EZE AEP MDZ COR USH FTE',
  Uruguay: 'MVD',
  Brazil: 'GRU GIG CGH BSB SSA FLN REC FOR IGU',
  Japan: 'HND NRT KIX ITM KMI CTS FUK NGO OKA',
  'South Korea': 'ICN GMP PUS CJU',
  China: 'PEK PKX PVG SHA CAN SZX CTU XIY CKG KMG',
  'Hong Kong': 'HKG',
  Taiwan: 'TPE KHH',
  Thailand: 'BKK DMK CNX HKT KBV USM',
  Vietnam: 'HAN SGN DAD CXR PQC',
  Cambodia: 'PNH REP',
  Laos: 'VTE LPQ',
  Myanmar: 'RGN',
  Malaysia: 'KUL PEN LGK BKI',
  Singapore: 'SIN',
  Indonesia: 'CGK DPS JOG SUB LOP',
  Philippines: 'MNL CEB MPH PPS',
  India: 'DEL BOM BLR MAA CCU JAI GOI COK HYD IXE ATQ',
  Nepal: 'KTM',
  'Sri Lanka': 'CMB',
  Maldives: 'MLE',
  Australia: 'SYD MEL BSB BNE PER ADL CNS OOL ULU DRW HBA CBR',
  'New Zealand': 'AKL WLG ZQN CHC',
  Fiji: 'NAN',
  Luxembourg: 'LUX',
  Slovakia: 'BTS KSC',
  'North Macedonia': 'SKP OHD',
  Kosovo: 'PRN',
  Moldova: 'KIV',
  Belarus: 'MSQ',
  Lebanon: 'BEY',
  Iraq: 'BGW EBL',
  Iran: 'IKA THR IFN SYZ',
  Kuwait: 'KWI',
  Bahrain: 'BAH',
  Afghanistan: 'KBL',
  Kyrgyzstan: 'FRU',
  Brunei: 'BWN',
  Macau: 'MFM',
  Algeria: 'ALG ORN',
  Libya: 'TIP',
  Sudan: 'KRT',
  Mali: 'BKO',
  'Burkina Faso': 'OUA',
  Nigeria: 'LOS ABV PHC',
  Cameroon: 'DLA NSI',
  'Democratic Republic of the Congo': 'FIH',
  Angola: 'LAD',
  Mozambique: 'MPM VNX',
  Malawi: 'LLW BLZ',
  'Ivory Coast': 'ABJ',
  Liberia: 'ROB',
  'Sierra Leone': 'FNA',
  Gambia: 'BJL',
  'Cape Verde': 'SID RAI BVC VXE',
  Honduras: 'TGU SAP RTB',
  'El Salvador': 'SAL',
  Nicaragua: 'MGA',
  Haiti: 'PAP',
  'Trinidad and Tobago': 'POS TAB',
  Barbados: 'BGI',
  'Saint Lucia': 'UVF SLU',
  Grenada: 'GND',
  'Antigua and Barbuda': 'ANU',
  Guyana: 'GEO',
  Suriname: 'PBM',
  Venezuela: 'CCS MAR PMV',
  Bermuda: 'BDA',
  'Cayman Islands': 'GCM',
  Aruba: 'AUA',
  'Curacao': 'CUR',
  'Sint Maarten': 'SXM',
  'Turks and Caicos': 'PLS',
  Greenland: 'GOH SFJ',
  Gibraltar: 'GIB',
  'Papua New Guinea': 'POM',
  Samoa: 'APW',
  Tonga: 'TBU',
  Vanuatu: 'VLI',
  'New Caledonia': 'NOU',
  'Cook Islands': 'RAR',
  Guam: 'GUM',
};

const COUNTRY_ALIASES: Readonly<Record<string, string>> = {
  usa: 'United States', us: 'United States', 'u.s.': 'United States', 'u.s.a.': 'United States', america: 'United States',
  'united states of america': 'United States',
  uk: 'United Kingdom', 'u.k.': 'United Kingdom', england: 'United Kingdom', scotland: 'United Kingdom', wales: 'United Kingdom',
  'northern ireland': 'United Kingdom', 'great britain': 'United Kingdom', britain: 'United Kingdom',
  turkey: 'Türkiye', turkiye: 'Türkiye', 'türkiye': 'Türkiye',
  holland: 'Netherlands', 'the netherlands': 'Netherlands',
  czechia: 'Czech Republic', 'czech republic': 'Czech Republic',
  uae: 'United Arab Emirates', emirates: 'United Arab Emirates',
  korea: 'South Korea', 'republic of korea': 'South Korea', 'south korea': 'South Korea',
  'viet nam': 'Vietnam', swaziland: 'Eswatini', "cote d'ivoire": 'Ivory Coast', 'ivory coast': 'Ivory Coast', 'cabo verde': 'Cape Verde', 'cape verde': 'Cape Verde', drc: 'Democratic Republic of the Congo', 'dr congo': 'Democratic Republic of the Congo', 'congo-kinshasa': 'Democratic Republic of the Congo', 'congo-brazzaville': 'Republic of the Congo', 'congo': 'Republic of the Congo', 'east timor': 'Timor-Leste', 'timor leste': 'Timor-Leste', 'macao': 'Macau', 'holy see': 'Vatican City', vatican: 'Vatican City', 'north macedonia': 'North Macedonia', macedonia: 'North Macedonia', 'the gambia': 'Gambia', 'the bahamas': 'Bahamas', 'sao tome': 'Sao Tome and Principe', 'st lucia': 'Saint Lucia', 'st kitts': 'Saint Kitts and Nevis', 'trinidad': 'Trinidad and Tobago', 'curaçao': 'Curacao', 'netherlands antilles': 'Curacao', 'bvi': 'British Virgin Islands', 'federated states of micronesia': 'Micronesia', 'puerto rico': 'United States', burma: 'Myanmar', 'sri lanka': 'Sri Lanka',
  'hong kong sar': 'Hong Kong', prc: 'China', 'people\'s republic of china': 'China',
  'republic of ireland': 'Ireland', bosnia: 'Bosnia and Herzegovina',
};

export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9' .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CITY_MAP: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const [country, list] of Object.entries(CITIES)) {
    for (const c of list.split('|')) {
      const key = fold(c);
      const had = m.get(key);
      if (had !== undefined && had !== country) ambiguous.add(key);
      m.set(key, country);
    }
  }
  // A name two countries share (Victoria, Cordoba, San Jose, Antigua) is never guessed.
  for (const key of ambiguous) m.delete(key);
  return m;
})();
const AIRPORT_MAP: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [country, list] of Object.entries(AIRPORTS)) for (const c of list.split(' ')) m.set(c, country);
  return m;
})();
const COUNTRY_MAP: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const country of new Set([...Object.keys(CITIES), ...Object.keys(AIRPORTS)])) m.set(fold(country), country);
  for (const [alias, country] of Object.entries(COUNTRY_ALIASES)) m.set(fold(alias), country);
  return m;
})();

/** All countries this table knows, in canonical spelling. */
export function gazetteerCountries(): string[] {
  return [...new Set([...Object.keys(CITIES), ...Object.keys(AIRPORTS)])].sort();
}

/** The canonical name for a country as written (spelling, case, common aliases), or null. */
export function canonicalCountry(name: string): string | null {
  return COUNTRY_MAP.get(fold(name)) ?? null;
}

/**
 * The country for one place string: a city, a country, an airport code, or any of those with a
 * trailing country or code ("Porto, Portugal", "Lisbon (LIS)"). Null when nothing is recognised.
 */
export function countryForPlace(place: string): string | null {
  const raw = place.trim();
  if (!raw) return null;
  if (/^[A-Za-z]{3}$/.test(raw)) {
    const byCode = AIRPORT_MAP.get(raw.toUpperCase());
    if (byCode) return byCode;
  }
  const whole = fold(raw);
  const direct = CITY_MAP.get(whole) ?? COUNTRY_MAP.get(whole);
  if (direct) return direct;
  // "City, Country" or "City (CODE)": try each piece, country part first.
  const parts = raw.split(/[,(\/–—-]\s*|\)\s*/).map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (/^[A-Za-z]{3}$/.test(p) && AIRPORT_MAP.has(p.toUpperCase())) return AIRPORT_MAP.get(p.toUpperCase()) ?? null;
    const f = fold(p);
    const hit = COUNTRY_MAP.get(f) ?? CITY_MAP.get(f);
    if (hit) return hit;
  }
  return null;
}

const LONGEST_FIRST: readonly string[] = [...CITY_MAP.keys(), ...COUNTRY_MAP.keys()].sort((a, b) => b.length - a.length);

/** The first country named anywhere in free text (longest names first, whole words only). */
export function countryInText(text: string): string | null {
  const hay = ' ' + fold(text) + ' ';
  for (const name of LONGEST_FIRST) {
    if (name.length < 4) continue;
    if (hay.includes(' ' + name + ' ')) return CITY_MAP.get(name) ?? COUNTRY_MAP.get(name) ?? null;
  }
  return null;
}
