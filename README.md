# Dhwani: A Voice for All

Fill government forms by speaking.

Dhwani helps people who **cannot read or write** fill an official government form
by voice in their own language, in **Kannada, Hindi and English**. Three Karnataka forms
are available, chosen on the home screen:

- **Form 6**: new voter registration (Election Commission), printed in English, Hindi or Kannada.
- **Gruha Lakshmi**: the state scheme's application, printed on the official Kannada form.
  The woman head of the family answers 19 questions: name and address, both Aadhaar
  numbers, bank and account number, husband's name, category, mobile, whether the Aadhaar
  copies are attached, and the income tax / GST declaration. The helper adds the IFSC code
  from the passbook. Income tax or GST payers, and a husband's Aadhaar equal to hers, are
  flagged for the helper.
- **Form 8**: moving house, correcting a voter list entry, a new voter ID card, or marking a
  disability (Election Commission), printed in English or Hindi. The older Kannada Form 8 has only
  the corrections section, so it is offered only for corrections.

The app asks each question aloud, listens to the answer, **reads it back** and waits
for the voter to say "yes" or "no". At the end it prints the answers onto the
**official Election Commission Form 6**, ready for the voter's signature or thumb
impression. A helper (BLO, teacher, volunteer) only checks highlighted answers instead
of writing every form by hand.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

- The Docker build serves static files only, so it uses the browser's built-in speech
  recognition (Chrome, Edge). For Sarvam / Azure recognition in every browser, run it on
  Vercel or with `vercel dev` (see below).
- The microphone works only on `http://localhost` or `https://`. Opening the app by
  LAN IP over plain http blocks the microphone; the app then falls back to tap and type.

Without Docker: `cd public && python -m http.server 3000`, then open http://localhost:3000.

### Speech recognition keys (Vercel)

Answers are turned into text by `api/transcribe.js`, a Vercel serverless function.
It tries **Sarvam AI** first and **Microsoft Azure Speech** only if Sarvam fails or takes
more than 8 seconds. Copy `.env.example` to `.env` and fill in the keys for `vercel dev`, and add
the same variables in the Vercel project settings for the live site. Keys stay on the
server and never reach the browser.

If the function is missing or both services are down, the app switches to the browser's
built-in recognition (Chrome, Edge), and otherwise to tap and type.

### Protecting the speech credits

The function only accepts requests from the app's own pages, but a script can still call
it directly. With **Upstash Redis** configured, each visitor gets 20 requests a minute and
300 a day, and the whole site 5,000 a day (change with `RATE_PER_MINUTE`, `RATE_PER_DAY`,
`RATE_GLOBAL_PER_DAY`). Only a hash of the visitor's address is stored, and every counter
expires. Past a limit, the app switches to the browser's built-in recognition.

1. In Vercel, open the project → **Storage** → **Create** → **Upstash for Redis** (free plan),
   and connect it to the project. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
   Or create a database at upstash.com and add `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN` yourself.
2. Redeploy.

Without Redis, or if Redis is down, requests are let through. Set spending limits in the
Sarvam and Azure dashboards as the final backstop. `STT_DISABLED=1` switches server
recognition off entirely.

## What a voter does

The site opens on a landing page with a short animated demo (in Kannada, Hindi or English) of a form being filled by voice. **Get started** leads to the form and language choice (`#/start`).

1. Taps their language (ಕನ್ನಡ / हिन्दी / English). Every later step is spoken, so reading is never needed.
2. Hears a question, then a beep, then answers aloud.
3. Hears the answer read back ("ನೀವು ಹೇಳಿದ್ದು … ಇದು ಸರಿಯೇ?") and says yes or no, or taps the green tick or red cross button.
4. If the answer was wrong, the app offers the recogniser's next-best guess, then asks again.
   After 3 failures, or on "ಗೊತ್ತಿಲ್ಲ / don't know", the field is left for the helper and marked.
5. Hands the device to the helper, who reviews and prints the form.

At any point the voter can say the three button actions instead of tapping them:

| Action | Kannada | Hindi | English |
|---|---|---|---|
| Ask again | ಮತ್ತೆ ಹೇಳಿ, ಇನ್ನೊಮ್ಮೆ | फिर से बोलो, दोबारा | repeat, again |
| Type the answer | ಟೈಪ್ ಮಾಡಿ | टाइप करें, लिख दो | type |
| Skip the question | ಬಿಡಿ, ಮುಂದಿನ ಪ್ರಶ್ನೆ | छोड़ दो, आगे बढ़ो | skip, next |

A command only counts when it is the whole reply, so a name or address that contains one of
these words is still taken as an answer.

### Hearing quieter or hesitant voices

- The beep plays only once the microphone is actually open, so the first words are not cut off.
- On computers the app keeps listening through short pauses (longer pauses for numbers said
  digit by digit) and stops after a silence. Android listens one phrase at a time, because
  Chrome there repeats results otherwise.
- If the recogniser stops before it is sure, the words it heard are still used, and the answer
  is flagged for the helper.
- If nothing was heard, the app listens once more without interrupting. Only then does it ask
  the voter to speak louder and closer to the phone.

## Built for the risks of speech recognition on official forms

| Risk | What the app does |
|---|---|
| A misheard name | Every answer is read back and must be confirmed. Low-confidence answers are flagged for the helper. |
| Misheard numbers | Numbers are read back one digit at a time. Number words are understood in Kannada (`ಸಾವಿರದ ಒಂಬೈನೂರ ಎಪ್ಪತ್ತೈದು`), Hindi (`उन्नीस सौ पचहत्तर`) and English (`nineteen seventy five`, `double eight`), as well as Kannada and Devanagari digits. |
| A wrong ID number | Mobile numbers (10 digits, starting 6–9), PIN codes and Aadhaar numbers (Verhoeff checksum) are checked before the read-back. |
| Logically impossible answers | Impossible dates, applicants under 17, PIN codes outside Karnataka, and "living here since" a year before birth are all flagged. |
| A device with no Kannada voice | Questions are pre-recorded MP3s, so they always play. To read back free text such as names, the app uses a Kannada voice if the device has one, otherwise a Hindi voice reading the name converted to Devanagari, otherwise it flags the field for the helper. |
| Privacy | A spoken consent step comes first. Each spoken answer is sent to Sarvam AI (or Azure as backup) only to be turned into text; Dhwani's server passes the audio through and keeps nothing. Answers stay in the browser tab only (`sessionStorage`), and closing the tab erases everything. |
| Legal validity | The app never signs and never submits. The voter signs or puts a thumb impression on the printed form and submits it to the BLO/ERO as usual. |

## How the printed form is made

### Adding another form

1. Put the blank PDF in `source-forms/` and run `python tools/render_pages.py <pdf> public/forms/<id>/<lang>`.
2. Write `public/forms/<id>/schema.json` (copy `gruhalakshmi` as a start): the questions in all
   three languages, an `audioPrefix` so its clips don't clash with other forms (a field can
   reuse an identical question with `"clip": "q_pin"`), and the print positions. Check the
   positions with `python tools/preview_layout.py public/forms/<id> <out_dir> <edition>`.
   Layout kinds: `text` (with optional `prefix` and `"format": "group4"`), `boxes`, `tick`, and
   `circle` for forms that print "YES / NO".
3. Add the id to `FORMS` in `public/js/app.js`, then run `python tools/generate_audio.py`,
   `node tools/build-sw.mjs` and `node --test tests/*.mjs` (`tests/forms.test.mjs` checks every
   schema, clip and position).

### Form 6

`source-forms/Form_6_English.pdf` is the official blank Form 6 (the 2022 revision).
`tools/render_pages.py` turns each page into an image, and `tools/find_boxes.py` reads the
exact position of every character box and tick box from the PDF's own drawing. Those
positions are stored in `public/forms/form6/schema.json`. The app writes:

- the name in Kannada, one akshara per box, in (1)(a) "Name in official language of State";
- the same name transliterated into English block letters in (1)(b), which the helper can edit (`ರಾಮಪ್ಪ ಗೌಡ → RAMAPPA GOWDA`);
- ticks, the mobile number, Aadhaar number, date of birth, address and the declaration on page 2.

The browser renders the Kannada text, so conjuncts like ಕ್ಷ್ಮಿ display correctly, and
printing gives the official form filled in.

On a phone without a printer, **Share PDF** draws the filled pages into a PDF on the device
and opens the share sheet (WhatsApp, Drive, Bluetooth), so the helper can send it to the
BLO or to a print shop. Where files cannot be shared, the PDF is downloaded instead. The
form is never uploaded anywhere by the app.

## Install and offline use

Dhwani is a Progressive Web App: Chrome on Android offers **Install app** / **Add to Home
screen**, and it then opens fullscreen like an app. A service worker (`public/sw.js`) keeps
the app on the phone:

- The app itself is fetched fresh when online, and from the phone when the network is down
  or slower than 4 seconds, so a new deploy shows up at once.
- When a voter picks a language, that language's audio prompts and form pages are saved in
  the background (about 2 MB; skipped in data-saver mode).
- Speech recognition is never cached. Without a network it falls back to the browser's own
  recognition where that works offline, and otherwise to tap and type.

After adding, removing or changing any file in `public/`, run `node tools/build-sw.mjs` to
update the service worker's file list. A test fails if you forget.

### Form language and lettering

The same answers can be printed on any official edition of Form 6. Each edition is listed
under `editions` in `schema.json`, with its own page images and box positions:

| Edition | Source | Notes |
|---|---|---|
| English | `source-forms/Form_6_English.pdf` (2022) | current form |
| हिन्दी | `source-forms/Form_6_Hindi.pdf` (2022) | current form |
| ಕನ್ನಡ (old version) | `source-forms/Form_6_Kannada_2018_old.pdf` (2018) | older form; the app warns the helper to check the BLO / ERO accepts it |

On the "Check and print" screen the helper picks two things:

- **Form language**: which printed form to use. It starts in the voter's language.
- **Answers written in**: the lettering of the answers in the fields (Kannada, Devanagari or
  English block letters). It follows the form language unless the helper changes it. Spoken
  Kannada names are converted to Devanagari or transliterated to English automatically. The
  English spelling of a name can be corrected in the "In English block letters" boxes.

The 2018 Kannada form asks for a few things the new one doesn't, such as age on 1 January of
the current year. The app works these out from the date of birth. It has no Aadhaar section,
and the permanent-address block is left for the helper.

To add another edition (for example the current Kannada form, once available):

1. Put the official PDF in `source-forms/`.
2. `python tools/render_pages.py source-forms/<file>.pdf public/forms/form6/<code>`
3. `python tools/find_boxes.py source-forms/<file>.pdf` and copy the box positions into a new
   edition in `schema.json` (the `"hi"` edition is a good template).
4. `python tools/preview_layout.py public/forms/form6 out <code>` to check every box lines up.

## Adding another form

There is no app code to change. You need three things:

1. Put the blank PDF in `source-forms/`. Then run `python tools/render_pages.py <pdf> public/forms/<id>`.
2. Run `python tools/find_boxes.py <pdf>`, and write `public/forms/<id>/schema.json` with the questions (in each language) and the box positions. Check the positions with `python tools/preview_layout.py public/forms/<id> out/`.
3. Run `python tools/generate_audio.py` to create the spoken questions. It uses free edge-tts voices, needs no key, and only generates new clips.

## Measuring speech accuracy

`tools/stt-test/` holds a scored accuracy test: 42 answers a voter would give (names,
places, numbers, yes/no in Kannada, Hindi and English), each with the value the form
should get.

1. Record: `node tools/stt-test/recorder.mjs` (local page), or send testers the live
   page `/record/?lang=kn`. Their clips stay on their phone until they tap **Send
   recordings**, which shares one zip (WhatsApp, email). Unzip it into `tools/stt-test/clips/`.
   After changing `lines.txt`, rebuild the page with `node tools/stt-test/recorder.mjs --build`.
2. Score: `node tools/stt-test/run.mjs` sends every clip to Sarvam and Azure through the same
   code as the app and writes a report to `tools/stt-test/results/`. Clips and reports are
   git-ignored, since they are people's voices.

## Insights: which questions are hardest by voice

When a form is finished, the app sends anonymous counts per question to `/api/stats`: was
it asked, how many times the voter had to say it, whether recognition was unsure, and (from
the helper desk) whether the helper corrected a voice answer. No answers, names or audio are
sent, only question ids and small numbers. They are kept in the same Upstash Redis as the
rate limit. The **Insights** page (`#/insights`) shows which kinds of answer need help most,
to choose what the speech models should be trained on next. Without the server (a plain file
server), it shows only the forms filled in that browser tab.

## Project layout

```
public/                 the whole app (served as static files)
  js/app.js             voice flow, helper desk, review screen
  js/speech.js          clips, recording + speech recognition, read-back voices
api/transcribe.js       speech-to-text: Sarvam AI first, Azure as backup (Vercel function)
  js/parse.js           numbers, dates, yes/no, choices, Aadhaar checksum
  js/script.js          akshara splitting, Kannada <-> Devanagari, transliteration
  js/render.js          draws answers onto the official form pages
  js/share.js           filled form -> PDF -> share sheet / download
  sw.js                 service worker (file list written by tools/build-sw.mjs)
  manifest.webmanifest  install name, icons, colours
  forms/form6/          schema.json + page images of the official form
  audio/{kn,hi,en}/     pre-recorded prompts (generated by tools/generate_audio.py)
tools/                  PDF → images, box finder, layout preview, audio generator
tests/                  node --test tests/*.mjs
```

## Dependencies and what happens if they change

- **Speech recognition**: Sarvam AI (`saarika:v2.5`, change with `SARVAM_STT_MODEL`), with Microsoft Azure Speech as backup, both paid per minute of audio. Only the speech itself is sent: silence before and after it is trimmed in the browser. If both are unavailable, the browser's Web Speech API (free, Chrome/Edge) is used, and otherwise the flow works by tapping and typing.
- **Question audio**: MP3 files that ship with the app. They were generated once with edge-tts and can be re-recorded by a person or regenerated with Bhashini or AI4Bharat text-to-speech. No voice service is called at runtime.
- **Hosting**: Vercel (static files plus one function), or one nginx container serving static files without the function.

## Tests

```bash
node --test tests/*.mjs
```
