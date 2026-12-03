// Round 2 simulated traveler corpus (Gemini generated, Nov 30, 2026),
// embedded for the on device scoring harness. Source of record:
// files/simulated-travelers-gemini-2026-11-30.md in the apps goal;
// regenerate with tools/ondevice-score/extract-cases.py. All fictional.

export interface OnDeviceCase {
  id: string;
  traveler: string;
  title: string;
  text: string;
}

export const ONDEVICE_CASES: OnDeviceCase[] = [
  {
    id: 'maren-1',
    traveler: "Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)",
    title: "1: Multi-Leg Flight Confirmation",
    text: "From: booking@nordhavnair.fo\nSubject: B\u00f3kingarv\u00e1ttan / Booking Confirmation: NHV-9942-X\nDate: 14 Feb 2027, 09:12 WET\n\nG\u00f3\u00f0an dagin SOLBERG/MAREN MS,\nTakk fyri at t\u00fa velur Nordhavn Air. Vi\u00f0fest er t\u00edn fer\u00f0ase\u00f0il (E-Ticket: 704-2188490122).\n\nFER\u00d0A\u00c6TLAN / ITINERARY\n\nLeg 1: NH 402 (Operated by Nordhavn Regional)\n\nFr\u00e1fer\u00f0 / Dep: 12/05/2027 14:25 (Oslo Gardermoen - OSL, Terminal D)\n\nKoma / Arr: 12/05/2027 15:10 (V\u00e1gar Airport - FAE)\n\nNote: All times local. OSL is UTC+2; FAE is UTC+1. Aircraft: Dash 8-Q400. Baggage: 1x 20kg checked, 1x 8kg cabin (max 55x40x23cm).\n\nLeg 2: NH 881 (Arctic Charter Codeshare - Subject to Ice/Fog Window)\n\nFr\u00e1fer\u00f0 / Dep: 15. mai 2027 kl. 07:40 (V\u00e1gar Airport - FAE)\n\nKoma / Arr: 15. mai 2027 kl. 08:55 (Nerlerit Inaat / Constable Pynt - CNP)\n\nCRITICAL: CNP operates on UTC+0 (Scoresbysund Summer Time), 1 hour behind FAE and 2 hours ahead of Nuuk. No public road exists between CNP and Ittoqqortoormiit.\n\nGJALD / PAYMENT: DKK 6,840.00 (Paid via Mastercard ****8812). PNR / Ref: K9L2QP",
  },
  {
    id: 'maren-2',
    traveler: "Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)",
    title: "2: Inter-Island Helicopter & Ferry Transfer (Faroe Islands)",
    text: "From: strandfaraskip@ssl-fict.fo\nSubject: Kvittan fyri b\u00edlegging #SSL-2027-04119\nDate: 18 Feb 2027, 16:45 WET\n\nHetta er t\u00edn v\u00e1ttan fyri flutningi til Mykines og Kalsoy.\n\nTyrlan (Helicopter) - Route 50\n\nDato: 13-05-2027\n\nRutan: Klaksv\u00edk Heliport (KLK) -> Mykines Heliport (MYK)\n\nFr\u00e1fer\u00f0: 11:15 | Koma: 11:38\n\nSetur: 1 Adult (B\u00edleggingarnr: TYR-7731)\n\nRegluger\u00f0: T\u00fa kanst ikki b\u00edleggja tyrlu b\u00e1\u00f0ar vegir sama dag. T\u00fa m\u00e1st sigla heim vi\u00f0 b\u00e1ti. (One-way flight restriction applies; return via sea required).\n\nFerja (Ferry) - M/F J\u00f3sup (Private Operator)\n\nDato: 13.05.27\n\nRutan: Mykines Havn -> S\u00f8rv\u00e1gur\n\nFr\u00e1fer\u00f0: 17:00 (Check-in at pier 30 mins prior; swell advisory active).\n\nRef: JOS-5509-B",
  },
  {
    id: 'maren-3',
    traveler: "Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)",
    title: "3: Guesthouse Confirmation (T\u00f3rshavn, Faroe Islands)",
    text: "From: info@gjaargardur-trollanes.fo\nSubject: Reservation #88412-FO - Guesthouse Undir Kletti\nDate: 19 Feb 2027, 10:03 WET\n\nDear Maren Solberg,\nWe confirm your stay at Guesthouse Undir Kletti, Gongin 14, FO-100 T\u00f3rshavn.\n\nCheck-in: Wednesday, May 12, 2027 (from 16:00 UTC+1)\n\nCheck-out: Saturday, May 15, 2027 (before 10:00 UTC+1 \u2014 Early breakfast box must be requested 24h in advance for 07:40 FAE flight).\n\nRoom: Single Attic Room (Shared Bath, No. 4B)\n\nKeybox Code: #4910* (Main entrance on the harbor side; ring bell twice if frozen).\n\nTotal Due on Arrival: 2,450 DKK (Cash or local Dankort preferred; 3.5% surcharge on foreign credit cards).",
  },
  {
    id: 'maren-4',
    traveler: "Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)",
    title: "4: Arctic Helicopter & Snowmobile Transfer (Greenland)",
    text: "From: dispatch@scoresby-heli.gl\nSubject: Tikillugit / Transfer Manifest: CNP -> ITQ [REF: GL-0092]\nDate: 02 Mar 2027, 13:20 -02\n\nPASSENGER: Solberg, Maren\nVOUCHER: SCB-2027-991A\n\nSegment A: Bell 212 Helicopter\n\nDate: 2027-05-15\n\nOrigin: Nerlerit Inaat (CNP) \u2014 Meets NH 881 arrival\n\nDestination: Ittoqqortoormiit Heliport (OBY)\n\nETD: 09:45 UTC+0 | ETA: 10:02 UTC+0\n\nMax Weight Allowance: 15kg total including hand luggage. Excess cargo held at CNP hangar at owner's risk.\n\nSegment B: Tracked Snowmobile Sledge Transfer\n\nDate: 15/05/27\n\nRoute: OBY Heliport -> Illoqarfiup Guesthouse (Town Center)\n\nTime: ~10:20 UTC+0 (Driver: Malik; look for red Nansen sled).",
  },
  {
    id: 'maren-5',
    traveler: "Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)",
    title: "5: Expedition Stay & Guided Polar Bear Watch (East Greenland)",
    text: "From: post@illoqarfiup-lodge.gl\nSubject: Booking Confirmed: Illoqarfiup Guesthouse & Kangertittivaq Fjord Trek\nDate: 04 Mar 2027, 18:11 +00\n\nQujanaq / Thank you for booking with us in the world's most isolated town.\n\nGuest: Dr. Maren Solberg\n\nBooking ID: ITQ-27-440\n\nDates: 15.05.2027 \u2013 22.05.2027 (7 Nights)\n\nAccommodation: Room 2 (Main Wooden House). Note: Dry toilet system only; meltwater rationed at 15L/day per guest.\n\nIncluded Expedition: 3-Day Dog Sled & Glacier Camp (17 May \u2013 19 May).\n\nGuide: Qupanuk O. (Licensed Armed Bear Guard).\n\nGear Check: 16.05.2027 at 19:00 local time (UTC+0) in the equipment shed. Mandatory rifle safety briefing for all clients.\n\nReturn Transfer: Helicopter OBY -> CNP scheduled for 22-MAY-2027 at 13:15 UTC+0 (Ref: GL-0148).\n\nBalance Paid: EUR 3,190.00 (Bank Wire #SEPA-9920184).",
  },
  {
    id: 'kenji-1',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "1: Multi-Carrier Flight & Transit Confirmation",
    text: "From: e-ticket@steppewings.kz\nSubject: \u0411\u0440\u043e\u043d\u0434\u0430\u0443 \u0440\u0430\u0441\u0442\u0430\u043b\u0434\u044b / Itinerary Receipt: PNR Z7M4VR\nDate: 2027.08.19 22:14 JST\n\n\u0416\u043e\u043b\u0430\u0443\u0448\u044b / Passenger: TAKAHASHI / KENJI MR\nE-Ticket Number: 652-9011847362\n\nFlight 1: SW 108 (SteppeWings)\n\nDepart: 04 SEP 2027, 23:50 (Tokyo Narita - NRT, Terminal 1) [UTC+9]\n\nArrive: 05 SEP 2027, 05:15 (Almaty International - ALA, Terminal 2) [UTC+5]\n\nDuration: 9h 25m. Note: Kazakhstan operates on unified UTC+5 nationwide.\n\nFlight 2: SW 714 (SteppeWings Domestic)\n\nDepart: 05.09.2027, 08:30 (Almaty - ALA, Terminal 1 \u2014 15 min outdoor walk from T2)\n\nArrive: 05.09.2027, 11:45 (Aktau International - SCO) [UTC+5]\n\nFare Class: Economy Flex (Y). Baggage: 23kg.",
  },
  {
    id: 'kenji-2',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "2: 4x4 Overland Expedition & Yurt Camp (Mangystau, Kazakhstan)",
    text: "From: dispatch@ustyurt-nomad.kz\nSubject: \u0412\u0430\u0443\u0447\u0435\u0440 \u2116 KZ-8821-MNG / Mangystau Plateau 4x4 Expedition\nDate: 22/08/2027 14:09 +05\n\n\u049a\u04b1\u0440\u043c\u0435\u0442\u0442\u0456 Kenji Takahashi,\nYour private overland expedition across the Mangystau Peninsula is confirmed.\n\nVoucher Code: MNG-0905-KT\n\nVehicle: Modified Toyota Land Cruiser 76 (4WD + Winch + Dual Spare Tanks)\n\nDriver/Guide: Bauyrzhan K. (Kazakh/Russian speaking; basic English; Sat-Phone: +8816-314-99201)\n\nPickup: 05/09/2027 at 12:15 (Aktau Airport Arrivals Hall; sign reading \"TAKAHASHI / USTYURT\").\n\nRoute & Overnights:\n\nNight 1 (05.09 \u2013 06.09): Torysh (Valley of Balls) & Sherkala Mountain \u2014 Wild Tent Camp (Coords: 44.2481\u00b0 N, 51.9942\u00b0 E).\n\nNight 2 (06.09 \u2013 07.09): Bozzhyra Tract (Upper Ridge Camp) \u2014 Wind warning: gusts up to 22 m/s expected after sunset.\n\nNight 3 (07.09 \u2013 08.09): Beket-Ata Underground Mosque & Kyzylkup (Tiramisu Canyon) \u2014 Kogez Ethno-Village Yurt #7.\n\nDrop-off: 08 Sep 2027 at 16:30 at Beyneu Railway Station (\u0411\u0435\u0439\u043d\u0435\u0443 \u0442\u0435\u043c\u0456\u0440\u0436\u043e\u043b \u0432\u043e\u043a\u0437\u0430\u043b\u044b).\n\nTotal Cost: 485,000 KZT (Deposit 150,000 KZT received; 335,000 KZT cash due in KZT or USD crisp bills printed after 2013).",
  },
  {
    id: 'kenji-3',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "3: Overnight Cross-Border Train Ticket (Kazakhstan to Uzbekistan)",
    text: "From: tickets@temirzholy-rail.kz\nSubject: \u042d\u041b\u0415\u041a\u0422\u0420\u041e\u041d\u0414\u042b\u049a \u0411\u0418\u041b\u0415\u0422 / E-TICKET \u2116 77401928374610\nDate: 25.08.2027 09:33 (AST/UTC+5)\n\n\u041f\u041e\u0419\u042b\u0417 / TRAIN: 324\u0429 (Volgograd \u2013 Tashkent Transit Service)\n\u0412\u0410\u0413\u041e\u041d / CARRIAGE: 06 (\u041a\u0443\u043f\u0435 / 4-Berth Coupe) | \u041e\u0420\u042b\u041d / SEAT: 014 (Upper Berth / \u0416\u043e\u0493\u0430\u0440\u0493\u044b)\n\n\u0416\u04e9\u043d\u0435\u043b\u0442\u0443 / Departure: BEYNEU (\u0411\u0415\u0419\u041d\u0415\u0423) \u2014 08.09.2027 at 21:40 (UTC+5)\n\n\u041a\u0435\u043b\u0443 / Arrival: KUNGRAD (\u049a\u041e\u04a2\u042b\u0420\u0410\u0422 / \u041a\u0423\u041d\u0413\u0420\u0410\u0414) \u2014 09.09.2027 at 06:12 (UTC+5)\n\nBORDER CONTROL NOTICE: Train stops at Oasis (\u041e\u0430\u0437\u0438\u0441) from 00:15 to 02:30 for Kazakh exit immigration, and at Karakalpakiya (\u049a\u0430\u0440\u0430\u049b\u0430\u043b\u043f\u0430\u049b\u0441\u0442\u0430\u043d) from 03:10 to 05:05 for Uzbek entry customs. Toilets locked during all border stops. Keep Uzbek E-Visa printout (UZB-2027-994012) and migration slip accessible.\n\nTicket Price: 14,820 KZT (Electronic registration completed \u2014 \u042d\u0420 active; boarding with passport TK9928410 directly at carriage door).",
  },
  {
    id: 'kenji-4',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "4: Private Transfer & Aral Sea Yurt Camp (Karakalpakstan, Uzbekistan)",
    text: "From: info@aral-expeditions.uz\nSubject: Tasdiqlash / Confirmation: Kungrad -> Moynaq -> Aral Seabed Camp [Ref: UZB-512]\nDate: 2027-08-28 17:50 UZT\n\nAssalomu alaykum Mr. Kenji Takahashi,\n\nStation Pickup & Moynaq Transit\n\nDate: 09/09/2027\n\nTime: 06:30 UZT (UTC+5) \u2014 Driver Ruslan will wait outside Kungrad Railway Station by the blue Soviet mosaic wall (Car: White Chevrolet Cobalt 95 R 412 BA).\n\nStop 1: Moynaq Ship Graveyard & Aral Sea Museum (08:30 \u2013 10:15).\n\nTransfer at Moynaq: Switch to UAZ-452 (\"Bukhanka\" 4WD van) for off-road seabed crossing across the Aralkum Desert (approx. 4.5 hours).\n\nOvernight Stay: Besqala Yurt Camp (Former Shoreline, Western Basin)\n\nCheck-in: 09 Sep 2027, ~15:00\n\nCheck-out: 10 Sep 2027, 09:00\n\nAccommodation: Traditional Karakalpak Felt Yurt #3 (No electricity 23:00\u201306:00; no cellular signal).\n\nRef: BSQ-909\n\nOnward Drop-off:\n\nDate: 10-09-2027\n\nRoute: Besqala Camp -> Mizdakhan Necropolis -> Nukus (Hotel Jipek Joli)\n\nETA Nukus: 16:45 UZT.",
  },
  {
    id: 'kenji-5',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "5: Boutique Hotel & Savitsky Museum Ticket (Nukus, Uzbekistan)",
    text: "From: reception@jipekjoli-nukus.uz\nSubject: Bron / Booking #JJ-2027-1184 + Savitsky Museum Entry\nDate: 29 Aug 2027, 11:04 +05\n\nDear Mr. Takahashi,\nWe look forward to welcoming you to Hotel Jipek Joli, A. Dosnazarov Street 48, 230100 Nukus, Republic of Karakalpakstan.\n\nConfirmation Code: JJ-NKS-883\n\nCheck-In: 10.09.2027 (14:00)\n\nCheck-Out: 12.09.2027 (12:00)\n\nRoom Type: Standard Twin (Single Use) \u2014 Includes breakfast (07:00\u201309:30).\n\nRoom Rate: 640,000 UZS / night + 38,000 UZS tourist tax per night (Payable in UZS cash or Uzcard/Visa; ATMs in Nukus frequently run out of cash on weekends).\n\nPre-Booked Cultural Pass: State Museum of Arts of the Republic of Karakalpakstan (I.V. Savitsky Collection)\n\nEntry Date: 11/09/2027 at 10:00 (Closed Mondays; Building 2 storage vault tour included under pass #SAV-4091).",
  },
  {
    id: 'kenji-6',
    traveler: "Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)",
    title: "6: Return Flight Confirmation (Nukus to Tashkent to Tokyo)",
    text: "From: noreply@uzairways-fict.uz\nSubject: Elektron chipta / Electronic Ticket: PNR W8P3QN\nDate: 30/08/2027 20:18 +05\n\nPASSENGER: TAKAHASHI KENJI\nBOOKING REF: W8P3QN\n\nSegment 1: HY 014 (Uzbekistan Airways)\n\nDep: 12 SEP 2027, 11:20 (Nukus - NCU) [UTC+5]\n\nArr: 12 SEP 2027, 12:55 (Tashkent Islam Karimov Intl - TAS, Terminal 3 Domestic) [UTC+5]\n\nTRANSFER NOTE: You must collect baggage at T3 and take the shuttle bus (Route 67, 15 mins) to Terminal 2 International.\n\nSegment 2: HY 527 (Uzbekistan Airways)\n\nDep: 12 SEP 2027, 22:05 (Tashkent - TAS, Terminal 2) [UTC+5]\n\nArr: 13 SEP 2027, 09:40 (Tokyo Narita - NRT, Terminal 1) [UTC+9]\n\nSeat: 18A. Meal: Asian Vegetarian (AVML) confirmed.",
  },
];
