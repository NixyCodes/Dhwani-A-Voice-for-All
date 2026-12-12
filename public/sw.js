// Service worker: makes Dhwani installable and lets it open on a weak or
// missing network.
//
// - The app shell (HTML, CSS, JS, JSON) is fetched from the network first, so
//   a fresh deploy shows up at once; the cached copy is used only when the
//   network is down or too slow.
// - Audio prompts and form page images are served from the cache first. The
//   files for a language are downloaded in the background once a voter picks
//   that language.
// - /api/ (speech recognition) is never cached or touched here.
//
// The file list and versions below are written by `node tools/build-sw.mjs`.
// Run it after adding, removing or changing any file in public/.

// BEGIN GENERATED
const SHELL_VERSION = '25b9b662ed2f';
const MEDIA_VERSION = '91e9ad4f67bf';
const SHELL = [
  "css/app.css",
  "data/prompts.json",
  "forms/form6/schema.json",
  "forms/gruhalakshmi/schema.json",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "index.html",
  "js/app.js",
  "js/icons.js",
  "js/parse.js",
  "js/places.js",
  "js/render.js",
  "js/script.js",
  "js/share.js",
  "js/speech.js",
  "js/store.js",
  "manifest.webmanifest"
];
const MEDIA = [
  "audio/en/commands_hint.mp3",
  "audio/en/did_you_say.mp3",
  "audio/en/digit_0.mp3",
  "audio/en/digit_1.mp3",
  "audio/en/digit_2.mp3",
  "audio/en/digit_3.mp3",
  "audio/en/digit_4.mp3",
  "audio/en/digit_5.mp3",
  "audio/en/digit_6.mp3",
  "audio/en/digit_7.mp3",
  "audio/en/digit_8.mp3",
  "audio/en/digit_9.mp3",
  "audio/en/digits_hint.mp3",
  "audio/en/done.mp3",
  "audio/en/dont_know.mp3",
  "audio/en/gl_opt_category_obc.mp3",
  "audio/en/gl_opt_category_others.mp3",
  "audio/en/gl_opt_category_sc.mp3",
  "audio/en/gl_opt_category_st.mp3",
  "audio/en/gl_q_account_no.mp3",
  "audio/en/gl_q_bank_name.mp3",
  "audio/en/gl_q_category.mp3",
  "audio/en/gl_q_consent.mp3",
  "audio/en/gl_q_gst.mp3",
  "audio/en/gl_q_head_aadhaar_copy.mp3",
  "audio/en/gl_q_head_name.mp3",
  "audio/en/gl_q_husband_aadhaar.mp3",
  "audio/en/gl_q_husband_aadhaar_copy.mp3",
  "audio/en/gl_q_husband_name.mp3",
  "audio/en/gl_q_income_tax.mp3",
  "audio/en/gl_welcome.mp3",
  "audio/en/is_correct.mp3",
  "audio/en/month_1.mp3",
  "audio/en/month_10.mp3",
  "audio/en/month_11.mp3",
  "audio/en/month_12.mp3",
  "audio/en/month_2.mp3",
  "audio/en/month_3.mp3",
  "audio/en/month_4.mp3",
  "audio/en/month_5.mp3",
  "audio/en/month_6.mp3",
  "audio/en/month_7.mp3",
  "audio/en/month_8.mp3",
  "audio/en/month_9.mp3",
  "audio/en/no.mp3",
  "audio/en/no_consent.mp3",
  "audio/en/no_speech.mp3",
  "audio/en/not_valid.mp3",
  "audio/en/nothing.mp3",
  "audio/en/opt_disability_deaf.mp3",
  "audio/en/opt_disability_locomotive.mp3",
  "audio/en/opt_disability_none.mp3",
  "audio/en/opt_disability_visual.mp3",
  "audio/en/opt_gender_female.mp3",
  "audio/en/opt_gender_male.mp3",
  "audio/en/opt_gender_third.mp3",
  "audio/en/opt_relation_type_father.mp3",
  "audio/en/opt_relation_type_guardian.mp3",
  "audio/en/opt_relation_type_husband.mp3",
  "audio/en/opt_relation_type_mother.mp3",
  "audio/en/opt_relation_type_wife.mp3",
  "audio/en/q_aadhaar.mp3",
  "audio/en/q_birth_district.mp3",
  "audio/en/q_birth_village.mp3",
  "audio/en/q_consent.mp3",
  "audio/en/q_disability.mp3",
  "audio/en/q_district.mp3",
  "audio/en/q_dob_day.mp3",
  "audio/en/q_dob_month.mp3",
  "audio/en/q_dob_year.mp3",
  "audio/en/q_gender.mp3",
  "audio/en/q_has_aadhaar.mp3",
  "audio/en/q_house_no.mp3",
  "audio/en/q_mobile.mp3",
  "audio/en/q_name.mp3",
  "audio/en/q_pin.mp3",
  "audio/en/q_post_office.mp3",
  "audio/en/q_relation_type.mp3",
  "audio/en/q_relative_name.mp3",
  "audio/en/q_resident_since.mp3",
  "audio/en/q_street.mp3",
  "audio/en/q_surname.mp3",
  "audio/en/q_taluk.mp3",
  "audio/en/q_town_village.mp3",
  "audio/en/say_again.mp3",
  "audio/en/skipped.mp3",
  "audio/en/sorry.mp3",
  "audio/en/use_buttons.mp3",
  "audio/en/welcome.mp3",
  "audio/en/yes.mp3",
  "audio/en/you_said.mp3",
  "audio/hi/commands_hint.mp3",
  "audio/hi/did_you_say.mp3",
  "audio/hi/digit_0.mp3",
  "audio/hi/digit_1.mp3",
  "audio/hi/digit_2.mp3",
  "audio/hi/digit_3.mp3",
  "audio/hi/digit_4.mp3",
  "audio/hi/digit_5.mp3",
  "audio/hi/digit_6.mp3",
  "audio/hi/digit_7.mp3",
  "audio/hi/digit_8.mp3",
  "audio/hi/digit_9.mp3",
  "audio/hi/digits_hint.mp3",
  "audio/hi/done.mp3",
  "audio/hi/dont_know.mp3",
  "audio/hi/gl_opt_category_obc.mp3",
  "audio/hi/gl_opt_category_others.mp3",
  "audio/hi/gl_opt_category_sc.mp3",
  "audio/hi/gl_opt_category_st.mp3",
  "audio/hi/gl_q_account_no.mp3",
  "audio/hi/gl_q_bank_name.mp3",
  "audio/hi/gl_q_category.mp3",
  "audio/hi/gl_q_consent.mp3",
  "audio/hi/gl_q_gst.mp3",
  "audio/hi/gl_q_head_aadhaar_copy.mp3",
  "audio/hi/gl_q_head_name.mp3",
  "audio/hi/gl_q_husband_aadhaar.mp3",
  "audio/hi/gl_q_husband_aadhaar_copy.mp3",
  "audio/hi/gl_q_husband_name.mp3",
  "audio/hi/gl_q_income_tax.mp3",
  "audio/hi/gl_welcome.mp3",
  "audio/hi/is_correct.mp3",
  "audio/hi/month_1.mp3",
  "audio/hi/month_10.mp3",
  "audio/hi/month_11.mp3",
  "audio/hi/month_12.mp3",
  "audio/hi/month_2.mp3",
  "audio/hi/month_3.mp3",
  "audio/hi/month_4.mp3",
  "audio/hi/month_5.mp3",
  "audio/hi/month_6.mp3",
  "audio/hi/month_7.mp3",
  "audio/hi/month_8.mp3",
  "audio/hi/month_9.mp3",
  "audio/hi/no.mp3",
  "audio/hi/no_consent.mp3",
  "audio/hi/no_speech.mp3",
  "audio/hi/not_valid.mp3",
  "audio/hi/nothing.mp3",
  "audio/hi/opt_disability_deaf.mp3",
  "audio/hi/opt_disability_locomotive.mp3",
  "audio/hi/opt_disability_none.mp3",
  "audio/hi/opt_disability_visual.mp3",
  "audio/hi/opt_gender_female.mp3",
  "audio/hi/opt_gender_male.mp3",
  "audio/hi/opt_gender_third.mp3",
  "audio/hi/opt_relation_type_father.mp3",
  "audio/hi/opt_relation_type_guardian.mp3",
  "audio/hi/opt_relation_type_husband.mp3",
  "audio/hi/opt_relation_type_mother.mp3",
  "audio/hi/opt_relation_type_wife.mp3",
  "audio/hi/q_aadhaar.mp3",
  "audio/hi/q_birth_district.mp3",
  "audio/hi/q_birth_village.mp3",
  "audio/hi/q_consent.mp3",
  "audio/hi/q_disability.mp3",
  "audio/hi/q_district.mp3",
  "audio/hi/q_dob_day.mp3",
  "audio/hi/q_dob_month.mp3",
  "audio/hi/q_dob_year.mp3",
  "audio/hi/q_gender.mp3",
  "audio/hi/q_has_aadhaar.mp3",
  "audio/hi/q_house_no.mp3",
  "audio/hi/q_mobile.mp3",
  "audio/hi/q_name.mp3",
  "audio/hi/q_pin.mp3",
  "audio/hi/q_post_office.mp3",
  "audio/hi/q_relation_type.mp3",
  "audio/hi/q_relative_name.mp3",
  "audio/hi/q_resident_since.mp3",
  "audio/hi/q_street.mp3",
  "audio/hi/q_surname.mp3",
  "audio/hi/q_taluk.mp3",
  "audio/hi/q_town_village.mp3",
  "audio/hi/say_again.mp3",
  "audio/hi/skipped.mp3",
  "audio/hi/sorry.mp3",
  "audio/hi/use_buttons.mp3",
  "audio/hi/welcome.mp3",
  "audio/hi/yes.mp3",
  "audio/hi/you_said.mp3",
  "audio/kn/commands_hint.mp3",
  "audio/kn/did_you_say.mp3",
  "audio/kn/digit_0.mp3",
  "audio/kn/digit_1.mp3",
  "audio/kn/digit_2.mp3",
  "audio/kn/digit_3.mp3",
  "audio/kn/digit_4.mp3",
  "audio/kn/digit_5.mp3",
  "audio/kn/digit_6.mp3",
  "audio/kn/digit_7.mp3",
  "audio/kn/digit_8.mp3",
  "audio/kn/digit_9.mp3",
  "audio/kn/digits_hint.mp3",
  "audio/kn/done.mp3",
  "audio/kn/dont_know.mp3",
  "audio/kn/gl_opt_category_obc.mp3",
  "audio/kn/gl_opt_category_others.mp3",
  "audio/kn/gl_opt_category_sc.mp3",
  "audio/kn/gl_opt_category_st.mp3",
  "audio/kn/gl_q_account_no.mp3",
  "audio/kn/gl_q_bank_name.mp3",
  "audio/kn/gl_q_category.mp3",
  "audio/kn/gl_q_consent.mp3",
  "audio/kn/gl_q_gst.mp3",
  "audio/kn/gl_q_head_aadhaar_copy.mp3",
  "audio/kn/gl_q_head_name.mp3",
  "audio/kn/gl_q_husband_aadhaar.mp3",
  "audio/kn/gl_q_husband_aadhaar_copy.mp3",
  "audio/kn/gl_q_husband_name.mp3",
  "audio/kn/gl_q_income_tax.mp3",
  "audio/kn/gl_welcome.mp3",
  "audio/kn/is_correct.mp3",
  "audio/kn/month_1.mp3",
  "audio/kn/month_10.mp3",
  "audio/kn/month_11.mp3",
  "audio/kn/month_12.mp3",
  "audio/kn/month_2.mp3",
  "audio/kn/month_3.mp3",
  "audio/kn/month_4.mp3",
  "audio/kn/month_5.mp3",
  "audio/kn/month_6.mp3",
  "audio/kn/month_7.mp3",
  "audio/kn/month_8.mp3",
  "audio/kn/month_9.mp3",
  "audio/kn/no.mp3",
  "audio/kn/no_consent.mp3",
  "audio/kn/no_speech.mp3",
  "audio/kn/not_valid.mp3",
  "audio/kn/nothing.mp3",
  "audio/kn/opt_disability_deaf.mp3",
  "audio/kn/opt_disability_locomotive.mp3",
  "audio/kn/opt_disability_none.mp3",
  "audio/kn/opt_disability_visual.mp3",
  "audio/kn/opt_gender_female.mp3",
  "audio/kn/opt_gender_male.mp3",
  "audio/kn/opt_gender_third.mp3",
  "audio/kn/opt_relation_type_father.mp3",
  "audio/kn/opt_relation_type_guardian.mp3",
  "audio/kn/opt_relation_type_husband.mp3",
  "audio/kn/opt_relation_type_mother.mp3",
  "audio/kn/opt_relation_type_wife.mp3",
  "audio/kn/q_aadhaar.mp3",
  "audio/kn/q_birth_district.mp3",
  "audio/kn/q_birth_village.mp3",
  "audio/kn/q_consent.mp3",
  "audio/kn/q_disability.mp3",
  "audio/kn/q_district.mp3",
  "audio/kn/q_dob_day.mp3",
  "audio/kn/q_dob_month.mp3",
  "audio/kn/q_dob_year.mp3",
  "audio/kn/q_gender.mp3",
  "audio/kn/q_has_aadhaar.mp3",
  "audio/kn/q_house_no.mp3",
  "audio/kn/q_mobile.mp3",
  "audio/kn/q_name.mp3",
  "audio/kn/q_pin.mp3",
  "audio/kn/q_post_office.mp3",
  "audio/kn/q_relation_type.mp3",
  "audio/kn/q_relative_name.mp3",
  "audio/kn/q_resident_since.mp3",
  "audio/kn/q_street.mp3",
  "audio/kn/q_surname.mp3",
  "audio/kn/q_taluk.mp3",
  "audio/kn/q_town_village.mp3",
  "audio/kn/say_again.mp3",
  "audio/kn/skipped.mp3",
  "audio/kn/sorry.mp3",
  "audio/kn/use_buttons.mp3",
  "audio/kn/welcome.mp3",
  "audio/kn/yes.mp3",
  "audio/kn/you_said.mp3",
  "forms/form6/hi/page1.png",
  "forms/form6/hi/page2.png",
  "forms/form6/kn/page1.png",
  "forms/form6/kn/page2.png",
  "forms/form6/kn/page3.png",
  "forms/form6/page1.png",
  "forms/form6/page2.png",
  "forms/gruhalakshmi/kn/page1.png",
  "forms/gruhalakshmi/kn/page2.png"
];
// END GENERATED

const SHELL_CACHE = `dhwani-shell-${SHELL_VERSION}`;
const MEDIA_CACHE = `dhwani-media-${MEDIA_VERSION}`;
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: 'no-cache' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('dhwani-') && key !== SHELL_CACHE && key !== MEDIA_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// The page asks for one language's audio and form pages once a voter picks it.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'warm' || !/^[a-z]{2}$/.test(event.data.lang || '')) return;
  const lang = event.data.lang;
  const forms = new RegExp(`^forms/[^/]+/(?:${lang}/)?[^/]+\\.png$`);
  const wanted = MEDIA.filter((p) => p.startsWith(`audio/${lang}/`) || forms.test(p));
  event.waitUntil(warm(wanted));
});

async function warm(paths) {
  const cache = await caches.open(MEDIA_CACHE);
  for (const path of paths) {
    if (await cache.match(path)) continue;
    try {
      const r = await fetch(path);
      if (r.ok) await cache.put(path, r);
    } catch {
      return; // offline: try again next time
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname.replace(/^\//, '');
  // api/ is never cached; record/ is a separate page for testers, kept out of the app.
  if (path.startsWith('api/') || path === 'record' || path.startsWith('record/')) return;

  if (req.mode === 'navigate') event.respondWith(networkFirst(req, 'index.html'));
  else if (/\.(mp3|png)$/.test(path)) event.respondWith(cacheFirst(req, path));
  else event.respondWith(networkFirst(req, path));
});

async function networkFirst(req, key) {
  const cache = await caches.open(SHELL_CACHE);
  const fromNetwork = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' }))
    .then((r) => {
      if (r.ok && !r.redirected) cache.put(key, r.clone());
      return r;
    });
  fromNetwork.catch(() => {}); // a failure is handled below when it matters
  const cached = await cache.match(key);
  if (!cached) return fromNetwork;
  // Prefer the network, but do not leave a voter waiting on a weak signal.
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_WAIT_MS));
  try {
    return (await Promise.race([fromNetwork, slow])) || cached;
  } catch {
    return cached;
  }
}

async function cacheFirst(req, key) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(key);
  if (cached) return cached;
  const r = await fetch(req);
  // Audio is requested with Range headers on some browsers: store only full replies.
  if (r.status === 200) cache.put(key, r.clone());
  return r;
}
