# Dark Tales — हिंदी ऑडियो स्टोरीज़ ऐप

यह एक सादा वेब ऐप है। कोई लाइब्रेरी नहीं, कोई CDN नहीं, कोई सर्वर नहीं।
फ़ोल्डर जैसा है वैसा ही किसी भी फ्री स्टैटिक होस्ट पर डाल दो, बस।

## फ़ाइलें

```
index.html      ऐप का पेज
app.css         सारा डिज़ाइन
app.js          सारा लॉजिक (लिस्ट, प्लेयर, खोज, सेवन, सेव)
stories.json    कहानियों की सूची  ← नई कहानी यहाँ जोड़नी है
audio/          सारी mp3 फ़ाइलें
```

## नई कहानी जोड़ना (सिर्फ़ 2 काम)

1. mp3 फ़ाइल को `audio/` फ़ोल्डर में डालो। नाम आसान रखो, जैसे `khh-part2.mp3`।
2. `stories.json` खोलो और `stories` वाली सूची में एक हिस्सा जोड़ दो:

```json
{
  "id": "khh-2",
  "title": "खून का हिसाब — भाग 2",
  "description": "दो लाइन में कहानी का हुक।",
  "duration": 1174,
  "audio": "audio/khh-part2.mp3",
  "genre": "crime",
  "series": "खून का हिसाब",
  "part": 2,
  "cover": { "from": "#7a0c16", "to": "#080405", "label": "भाग 2" },
  "added": "2026-12-21"
}
```

बस। लेआउट में कुछ नहीं बदलना। ऐप खुद उसे सही सेवन में डाल देगा और
सीरीज़ में भाग 2 के तौर पर जोड़ देगा।

**खानों का मतलब**

| खाना | क्या डालना है |
|---|---|
| `id` | कोई भी अनोखा नाम। दो कहानियों का id एक जैसा न हो। |
| `duration` | सेकंड में। 19:33 = 1173। गलत हो तो भी चलेगा, ऐप असली लंबाई खुद ले लेता है। |
| `genre` | `crime`, `thriller`, `action`, `horror` — इनमें से एक। |
| `series` | सीरीज़ का नाम। अलग कहानी है तो यह पूरी लाइन हटा दो। |
| `part` | भाग नंबर। |
| `cover` | `from`/`to` दो रंग, टाइल उनसे बनती है। `label` टाइल पर लिखा शब्द। |
| `added` | तारीख़। नई कहानी ऊपर दिखाने के लिए। |

चाहो तो `cover` में `"image": "audio/cover.jpg"` भी दे सकते हो — तब रंग की जगह फ़ोटो दिखेगी।

## ऑनलाइन डालना — तीन रास्ते, तीनों फ्री

एक बात पहले साफ़: सिर्फ़ पेज होस्ट करने से कुछ नहीं होगा। **mp3 फ़ाइल भी
उसी जगह रहनी चाहिए** जहाँ पेज है, तभी दूसरे लोग सुन पाएँगे। नीचे के तीनों
तरीक़ों में mp3 अपने आप साथ चली जाती है, क्योंकि वो उसी फ़ोल्डर में है।

### 1. GitHub Pages — फ़ोन से भी हो जाता है

1. [github.com](https://github.com) पर फ्री अकाउंट बनाओ। कार्ड नहीं माँगता।
2. **New repository** → नाम `kahaniyan` → **Public** → Create.
3. **Add file → Upload files** → यह पूरा फ़ोल्डर खींच कर डालो (फ़ोन पर
   "Choose your files" से चुनो) → **Commit changes**.
4. **Settings → Pages** → Branch: `main`, folder: `/ (root)` → **Save**.
5. 1-2 मिनट बाद लिंक मिलेगा:
   `https://<तुम्हारा-नाम>.github.io/kahaniyan/`

सीमा: 1 GB तक फ़ाइलें, महीने में ~100 GB तक सुनवाई। 14 MB की एक कहानी
पूरी सुनने पर 14 MB जाता है — यानी महीने में लगभग 7,000 बार पूरी कहानी।
शुरू के लिए बहुत है।

### 2. Netlify — सबसे तेज़, कंप्यूटर पर आसान

1. [app.netlify.com/drop](https://app.netlify.com/drop) खोलो।
2. पूरा फ़ोल्डर उस बॉक्स में खींच दो।
3. फ़ौरन लिंक मिल जाएगा, जैसे `https://random-naam-123.netlify.app`.
4. फ्री अकाउंट बना लो तो लिंक पक्का रहेगा और नाम बदल सकोगे।

सीमा: महीने में ~100 GB.

### 3. Cloudflare Pages — जब सुनने वाले बढ़ जाएँ

[pages.cloudflare.com](https://pages.cloudflare.com) — फ्री, और बैंडविड्थ की
कोई सीमा नहीं। शुरू में ज़रूरत नहीं, बाद में यहाँ आ जाना।

### खर्च

₹0. तीनों फ्री हैं, कार्ड नहीं माँगते। पैसा सिर्फ़ तब लगेगा जब अपना नाम
(`tumharikahaniyan.com`) चाहो — साल का ₹700-1000.

## दो बातें जो पहले से जान लो

- **म्यूज़िक:** कहानी तुम्हारी है, वो तुम्हारी ही रहेगी। पर जो background
  music या sound effects तुम मिलाते हो, अगर वो किसी और का है और उसका
  license नहीं है, तो यह problem किसी भी प्लैटफ़ॉर्म पर आ सकती है — YouTube
  पर भी, अपनी साइट पर भी। royalty-free लाइब्रेरी (Pixabay, Free Music
  Archive) से लो या खुद बनाओ।
- **डेटा:** हर कहानी 14-20 MB की है। 96 kbps mono ठीक है। सुनने वाले के
  फ़ोन का डेटा जाता है, इसलिए बहुत लंबी फ़ाइल एक ही बार में न डालो।

## ऐप में क्या-क्या है

- ऊपर खोज, नीचे सेवन के चिप्स (सभी / क्राइम / थ्रिलर / एक्शन / हॉरर)
- "जहाँ छोड़ा था वहीं से" कार्ड — एक टैप में वहीं से चालू
- सीरीज़ एक कार्ड में, भाग 1, भाग 2… क्रम से; भाग ख़त्म होने पर अगला भाग
  अपने आप चालू
- प्लेयर: प्ले/पॉज़, आगे-पीछे सीक, 15 सेकंड पीछे, 15 सेकंड आगे
- जगह फ़ोन में सेव रहती है (localStorage), ऐप बंद करके खोलो तो वहीं से
- फ़ोन के lock screen से भी चलाया-रोका जा सकता है (Media Session)
- ＋ से नई कहानी: शीर्षक, विवरण, सेवन, भाग, ऑडियो — फ़ोन में सेव होकर
  तुरंत चलती है, और आगे होस्ट करने के लिए तैयार JSON दे देती है

## एक सीमा जो साफ़ बता देनी चाहिए

＋ वाला "नई कहानी" फ़ॉर्म कहानी को **उसी फ़ोन में** सेव करता है, जहाँ वो
भरा गया। स्टैटिक होस्ट पर सर्वर नहीं होता, इसलिए वो अपने आप सबको नहीं
दिखेगी। सबको दिखाने के लिए ऊपर बताए दो काम करने पड़ते हैं: mp3 को
`audio/` में डालना और `stories.json` में एक हिस्सा जोड़ना। फ़ॉर्म यही
हिस्सा तैयार करके दे देता है, ताकि हाथ से न लिखना पड़े।

## लोकल में चलाना

`index.html` को सीधे खोलने से काम नहीं चलेगा, क्योंकि ब्राउज़र `stories.json`
पढ़ने नहीं देता। फ़ोल्डर के अंदर यह चलाओ:

```bash
python3 -m http.server 8000
```

फिर `http://localhost:8000` खोलो।

## Android APK banana (naya version)

APK PWABuilder se banta hai. Sabse zaroori baat: **wahi signing key use karni hai jo pehli
baar bani thi.** Nayi key se APK banaya to purana app uske upar install nahi hoga — logon
ko pehle uninstall karna padega.

1. [pwabuilder.com](https://www.pwabuilder.com) kholo.
2. Site ka URL daalo: `https://kuldeepuranw089-sys.github.io/kahaniyan/`
3. **Package For Stores → Google Play → All Settings** kholo.
4. Signing key me **"Use mine"** chuno.
5. `signing.keystore` file yahan se lo — private repo hai:
   `github.com/kuldeepuranw089-sys/dark-tales-keys`
6. Alias: `my-key-alias`
7. Store password aur key password: usi private repo ki `signing-key-info.txt` file me
   hain. Yahan public README me jaan-boojh kar nahi likhe. Wo file public repo me ya
   kisi public jagah par kabhi mat daalna.
8. Package ID: `io.github.kuldeepuranw089_sys.twa`
9. **Download Package** dabao. Zip me naya `.apk` (phone me daalne ke liye) aur `.aab`
   (Google Play ke liye) milega.

Key ka SHA-256 fingerprint — `.well-known/assetlinks.json` me yahi hai:
`FC:2A:DD:BE:67:03:0B:C7:DB:23:9E:2E:F1:3F:88:91:C8:33:3B:7F:99:B8:01:74:39:90:3D:67:21:E4:05:EC`

Agar kabhi nayi key banani pade, to assetlinks.json me naya fingerprint daalna hoga,
warna app browser bar ke saath khulega (full screen nahi).

## Install karne ka tarika

APK phone me kholo. Android "unknown app" ki warning dega — Settings me us app (Chrome ya
Files) ke liye "Install unknown apps" allow karna padega. Play Store se nahi aaya, isliye
auto-update nahi hoga; naya APK haath se daalna padega.
