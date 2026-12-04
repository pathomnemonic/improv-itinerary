# Phrase merge log: disagreements and choices

Merge of docs/panel/18-phrase-review-existing-packs.md (review of the Thailand,
Cambodia, Vietnam, and India packs), docs/panel/26-phrase-packs-wave-b.md
(China, Egypt, Brazil), and docs/panel/29-phrase-packs-wave-a.md (Spain,
France, Japan) into src/data/phrases.ts.

1. **Single response set per export.** Each panel export file contains one
   assistant response set, not two separable model columns. No entry where
   the two models gave materially different corrected text was present in
   the files to adjudicate, so the exported text was treated as the panel
   consensus the brief described. If the second model's column is later
   recovered from the chats, this merge should be rechecked against it.

2. **Three entries pinned by earlier tests were superseded by this review.**
   Thai Goodbye: earlier test pinned local 'สวัสดี'; the review adds the
   politeness particle, giving 'สวัสดีครับ/ค่ะ'. Khmer I am lost: earlier
   test pinned romanized 'khnhom vongveng phlov'; the review corrects the
   misleading "ph" to 'khnhom vongveng plov' (local unchanged). Hindi
   Straight ahead: earlier test pinned 'सीधे' / 'seedhe'; the review gives
   the driver form 'सीधे चलिए' / 'seedhe chaliye'. The tests were updated
   to the review versions; the earlier checks' intent (no permanent
   farewell words ลาก่อน or अलविदा anywhere) still holds and still passes.

3. **Gendered speaker forms in the Egypt and Brazil packs kept as the
   panel's single male forms.** Egypt: 'محتاج دكتور' / 'mehtaag doktoor'
   and 'أنا تايه' / 'ana taayeh' are male speaker forms, and
   'إزي حضرتك؟' / 'ezzay hadretak?' addresses a man. Brazil: 'Obrigado',
   'Muito obrigado', and 'Estou perdido' are male speaker forms (women
   say obrigada, perdida). The panel noted the female variants but
   supplied single entries; the merge kept single entries for shape
   consistency and flags these packs for the native review pass.

4. **Romanized respellings kept for Latin script packs.** The original
   file convention was romanization only for non Latin scripts
   (Vietnamese has none). Both wave prompts explicitly requested
   respellings for Portuguese, Spanish, and French, and the panels
   supplied them, so they were kept and the header comment in phrases.ts
   was updated to say so.

5. **Wave A food slot differs from the older packs.** Spain, France, and
   Japan use "I don't eat meat" as the first food entry where the older
   packs and wave B use "Not spicy". Kept as the panel supplied it;
   category counts are unchanged (5 food entries each).

6. **Vietnamese "How are you?" kept as one combined entry.** The review
   replaced the peer register 'Bạn có khỏe không?' with the split
   addressee form 'Anh khỏe không? / Chị khỏe không?' under the gloss
   'How are you? (to a man / to a woman)'. Kept as a single entry rather
   than splitting into two, matching the panel's paste ready shape.

7. **Thai politeness particles use the slash form in single entries.**
   The review's recommended convention, ครับ/ค่ะ for statements and
   ครับ/คะ for questions (men say khrap, women say kha), was applied
   instead of doubling the pack with gender split entries. The Hindi
   pack's existing split for "I am lost" was kept, and its masculine
   entry was relabelled '(for a man speaker)' as the review directed.

8. **Category placement for the panel's uncategorised missing phrases.**
   The review listed five missing phrases per existing country without
   category assignments. Placements chosen: ambulance and theft phrases
   in help; firm refusals in thanks; meter phrases in directions;
   "How much?" in food (beside the bill), except Cambodia, where
   "How much to go to ...?" is a tuk tuk fare and sits in directions,
   and "Dollars or riel?" sits in numbers.

## Wave C and D merge (Italy, Germany, South Korea, Turkey, Indonesia)

Merge of docs/panel/35-phrase-packs-wave-c.md (Italy, Germany, South Korea)
and docs/panel/34-phrase-packs-wave-d.md (Turkey, Indonesia) into
src/data/phrases.ts.

9. **Single response set per export, again.** Each of the wave C and wave
   D export files contains one assistant response set, not two separable
   model columns, the same loss recorded in item 1 for the earlier waves.
   No entry where two models gave materially different text was present
   in either file to adjudicate, so each pack below is single column:
   Italy, Germany, South Korea (wave C) and Turkey, Indonesia (wave D)
   were all taken from the one response set in their export, treated as
   the panel consensus the brief described. If the second model's column
   is later recovered from the chats, this merge should be rechecked
   against it, in particular the Korean romanization and the Turkish
   respellings, where a second opinion carries the most weight.

10. **Per pack entry counts differ between the waves, kept as supplied.**
    Wave C follows the wave A and B pattern (4 greetings, 3 thanks,
    5 directions, 7 numbers, 5 food, 5 help; 29 entries per pack). Wave D
    follows the fuller Thailand pattern (4 greetings, 4 thanks,
    6 directions, 8 numbers, 6 food, 7 help; 35 entries per pack, adding
    a firm refusal in thanks, a meter phrase in directions, "How much?"
    in food, and ambulance and theft phrases in help). No entries were
    cut or padded to force the waves to match; the shape test only
    requires at least 3 entries per category.

11. **Combined variant entries kept as single entries.** Italian
    "I am lost" carries both speaker forms in one entry ('Mi sono
    perso / Mi sono persa', glossed 'man speaker / woman speaker');
    Korean "Goodbye" carries both forms in one entry ('안녕히 계세요 /
    안녕히 가세요', glossed 'you leave / they leave', because Korean
    chooses by who is leaving, not by gender); Indonesian "Stop here,
    please" carries the Pak/Bu addressee pair in one entry. These follow
    the precedents in item 6 (Vietnamese combined addressee form) and
    item 7 (Thai slash form). The Hindi pack's split entries for
    "I am lost" were not remodelled.

12. **Romanized respellings kept for the Latin script wave C and D
    packs, and the header comment updated.** Italian, German, Turkish,
    and Indonesian are Latin script, but both wave prompts requested
    respellings and the panels supplied them, extending the item 4
    precedent. The header comment in phrases.ts now lists Italian,
    German, Turkish, and Indonesian alongside Spanish, French, and
    Portuguese. Turkish respelling matters most: ş, ç, c, ğ, and ı do
    not sound as an English reader expects.

13. **Korean romanization is Revised Romanization, as briefed.** The
    wave C pack's romanized field follows Revised Romanization
    throughout (annyeonghaseyo, gamsahamnida, oenjjok, oreunjjok,
    gyesanhae juseyo), not McCune Reischauer, matching the instruction
    in the wave prompt and the standard form preference in the merge
    rules. Korean numbers use the Sino Korean system (il, i, sam, sa,
    o, sip, baek), the system used for prices, as the panel's notes
    state.

14. **Turkish and Indonesian standard orthography kept in local.**
    Turkish local strings keep the standard dotted and dotless letters
    (İki, Üç, Hoşça kalın, Nasılsınız) and the polite siz register
    (dönün, gidin, çağırın) with lütfen, as supplied. Indonesian local
    strings keep standard spelling and the Pak/Bu politeness pair, the
    way the Thai pack uses khrap/kha. No ASCII folding was applied to
    either pack.

15. **Wave C and D food slots follow their own wave patterns.** Italy,
    Germany, and South Korea open food with "I don't eat meat", like
    wave A (item 5); Turkey and Indonesia open with "Not spicy, please",
    like the older packs and wave B. Kept as supplied in both cases.
