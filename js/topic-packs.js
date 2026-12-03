(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  const PACKS = [
    {
      id: 'pack_fi_tr',
      title: 'Finnish–Turkish Everyday Words (FI ↔ TR)',
      keywords: ['fi-tr', 'fi–tr', 'finnish turkish', 'suomi turkki', 'fince türkçe', 'finska turkiska', 'turkish', 'turkki', 'türkçe', 'finnish', 'suomi', 'fince', 'finska'],
      exactPhrases: ['fi-tr', 'fi–tr', 'finnish turkish', 'turkish finnish', 'suomi turkki', 'turkki suomi', 'fince türkçe', 'türkçe fince', 'finska turkiska'],
      requiresGroups: [
        ['finnish', 'suomi', 'suomea', 'suomen', 'fince', 'finska'],
        ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska']
      ],
      pairs: [
        { front: 'Kiitos', back: 'Teşekkürler (Thank you)', example: 'Kiitos avusta! — Yardımın için teşekkürler!', hint: 'Birisi sana yardım ettiğinde veya bir şey verdiğinde söylenir (Polite phrase after receiving help)', fillHint: 'Fince kibar bir nezaket ifadesi; yardım alınca söylenir (Finnish polite expression of gratitude)' },
        { front: 'Hei / Moi', back: 'Merhaba (Hello)', example: 'Moi, mitä kuuluu? — Merhaba, nasılsın?', hint: 'Karşılaşınca veya telefon açarken kullanılan günlük selam (Casual everyday greeting)', fillHint: 'Arkadaşlarla buluşunca söylenen kısa Fince selam (Short casual Finnish greeting)' },
        { front: 'Huomenta', back: 'Günaydın (Good morning)', example: 'Hyvää huomenta! — Günaydın!', hint: 'Sabah uyandığında veya okula ilk geldiğinde söylenir (Said early in the morning)', fillHint: 'Günün ilk saatlerinde kullanılan Fince selamlama (Morning Finnish greeting)' },
        { front: 'Anteeksi', back: 'Affedersiniz / Özür dilerim (Sorry / Excuse me)', example: 'Anteeksi, missä luokka on? — Affedersiniz, sınıf nerede?', hint: 'Geç kaldığında ya da kalabalıkta yol isterken kullanılır (Used when apologizing or asking politely)', fillHint: 'Kibar bir şekilde dikkat çekmek veya özür dilemek için söylenir (Polite Finnish phrase before a question or apology)' },
        { front: 'Kyllä', back: 'Evet (Yes)', example: 'Kyllä, se käy. — Evet, olur.', hint: 'Bir teklifi onaylayan veya kabul eden kısa sözcük (Affirmative reply)', fillHint: 'Onaylamak veya katılmak için kullanılan Fince kelime (Finnish affirmative word)' },
        { front: 'Ei', back: 'Hayır (No)', example: 'Ei kiitos. — Hayır, teşekkürler.', hint: 'Bir şeyi reddetmek için kullanılan iki harfli olumsuz sözcük (Short negative reply)', fillHint: 'Olumsuz yanıt vermek için kullanılan kısa Fince kelime (Short Finnish negative word)' },
        { front: 'Vesi', back: 'Su (Water)', example: 'Saanko lasin vettä? — Bir bardak su alabilir miyim?', hint: 'İçilebilen renksiz temel sıvı (Essential clear liquid to drink)', fillHint: 'Bardakta içilen temel sıvının Fince adı (Finnish word for the clear drink from a glass)' },
        { front: 'Kahvi', back: 'Kahve (Coffee)', example: 'Juodaanko kahvia? — Kahve içelim mi?', hint: 'Finlandiya’da molalarda en çok içilen sıcak kafeinli içecek (Popular warm caffeinated drink in breaks)', fillHint: 'Sabahları veya molada fincanda içilen sıcak içeceğin Fince adı (Warm caffeinated beverage in Finnish)' },
        { front: 'Opiskelija', back: 'Öğrenci (Student)', example: 'Olen yliopisto-opiskelija. — Üniversite öğrencisiyim.', hint: 'Okulda veya üniversitede ders alan kişi (Person enrolled at a school or university)', fillHint: '"Opiskella" fiilinden türeyen, öğrenim gören kişi anlamındaki Fince kelime (Person who studies, derived from opiskella)' },
        { front: 'Tentti', back: 'Sınav (Exam)', example: 'Tentti on ensi viikolla. — Sınav haftaya.', hint: 'Dersin sonunda bilgini ölçen resmi değerlendirme (Formal assessment at the end of a course)', fillHint: 'Üniversitede ders geçmek için girilen değerlendirme (Finnish university word for an assessment)' },
        { front: 'Kirja', back: 'Kitap (Book)', example: 'Tämä kirja on hyvä. — Bu kitap iyi.', hint: 'Sayfalardan oluşan okuma ve ders kaynağı (Printed pages bound together for reading)', fillHint: 'Okumak için sayfaları ciltlenmiş eser (Bound pages for reading in Finnish)' },
        { front: 'Perhe', back: 'Aile (Family)', example: 'Perheeni asuu Suomessa. — Ailem Finlandiya’da yaşıyor.', hint: 'Anne, baba ve çocuklar gibi en yakın akrabalar (Parents, children, and close relatives)', fillHint: 'Evde aynı bağı paylaşan en yakın insanlar için Fince kelime (Closest relatives and household kin in Finnish)' },
        { front: 'Ystävä', back: 'Arkadaş (Friend)', example: 'Hän on hyvä ystävä. — O iyi bir arkadaş.', hint: 'Vakit geçirmeyi sevdiğin ve güvendiğin yakın kişi (Someone close you trust and spend time with)', fillHint: 'Güvendiğin yakın kişi için kullanılan Fince kelime (Trusted companion in Finnish)' },
        { front: 'Työ', back: 'İş (Work)', example: 'Menen töihin. — İşe gidiyorum.', hint: 'Geçinmek veya bir görev tamamlamak için yapılan emek (Regular job or productive effort)', fillHint: 'Geçinmek için yapılan günlük uğraşı anlatan kısa Fince sözcük (Short Finnish noun meaning job or labor)' },
        { front: 'Koti', back: 'Ev (Home)', example: 'Olen kotona. — Evdeyim.', hint: 'İçinde yaşadığın yer; aidiyet hissettiğin mekan (Place where you live)', fillHint: 'Yaşadığın yuvayı ifade eden Fince kelime (Place where you live in Finnish)' },
        { front: 'Aika', back: 'Zaman (Time)', example: 'Onko sinulla aikaa? — Zamanın var mı?', hint: 'Saatlerin ve takvimlerin ölçtüğü kavram (What clocks and calendars measure)', fillHint: 'Saatlerin ve takvimlerin ölçtüğü kavramın Fince adı (Finnish word for what clocks measure)' },
        { front: 'Hyvä', back: 'İyi / Güzel (Good)', example: 'Tämä on hyvä idea. — Bu iyi bir fikir.', hint: 'Olumlu kaliteyi anlatan temel sıfat; "kötü" kelimesinin zıttı (Opposite of bad)', fillHint: 'Olumlu nitelik belirten temel Fince sıfat (Basic Finnish positive adjective)' },
        { front: 'Uusi', back: 'Yeni (New)', example: 'Opin uusia sanoja. — Yeni kelimeler öğreniyorum.', hint: 'Henüz kullanılmamış veya yakın zamanda ortaya çıkmış; "eski" kelimesinin zıttı (Opposite of old)', fillHint: '"Eski" kavramının zıttı olan Fince sıfat (Finnish adjective meaning recently made)' }
      ]
    },
    {
      id: 'pack_finnish_words',
      title: 'Everyday Finnish Vocabulary (FI ↔ EN)',
      keywords: ['finnish', 'suomi', 'suomea', 'suomen', 'words', 'sanat', 'sanasto', 'vocab', 'vocabulary', 'fince', 'finska', 'language', 'kieli'],
      pairs: [
        { front: 'Kiitos', back: 'Thank you', example: 'Kiitos avusta! — Thank you for the help!', hint: 'Polite phrase said when someone helps you or hands you something.', fillHint: 'Polite Finnish word used to express gratitude.' },
        { front: 'Anteeksi', back: 'Sorry / Excuse me', example: 'Anteeksi, että olen myöhässä.', hint: 'Said when apologizing for being late or squeezing past someone.', fillHint: 'Finnish phrase used to apologize or politely get attention.' },
        { front: 'Huomenta', back: 'Good morning', example: 'Hyvää huomenta kaikille!', hint: 'Greeting used early in the day when you first meet someone.', fillHint: 'Finnish greeting used at the start of the day.' },
        { front: 'Opiskella', back: 'To study', example: 'Opiskelen konetekniikkaa LUTissa.', hint: 'Verb describing what learners do with textbooks, notes, and courses.', fillHint: 'Finnish verb related to the noun "opiskelija" (learner).' },
        { front: 'Tentti', back: 'Exam / Test', example: 'Harjoittelen huomiseen tenttiin.', hint: 'Formal written or digital assessment taken at the end of a university course.', fillHint: 'Finnish campus word for an end-of-course assessment.' },
        { front: 'Luento', back: 'Lecture', example: 'Luento alkaa kello kymmenen.', hint: 'Scheduled class session where a professor presents material to students.', fillHint: 'Finnish word for a professor-led university class session.' },
        { front: 'Kirjasto', back: 'Library', example: 'Nähdään kirjastossa!', hint: 'Quiet campus building filled with shelves of books and study desks.', fillHint: 'Place ending in "-sto" built from the root "kirja" (book).' },
        { front: 'Yliopisto', back: 'University', example: 'Yliopisto on Lappeenrannassa.', hint: 'Higher-education institution offering bachelor’s, master’s, and doctoral degrees.', fillHint: 'Finnish word combining "yli-" (higher) + "opisto" (institute).' },
        { front: 'Kokous', back: 'Meeting', example: 'Meillä on tiimikokous iltapäivällä.', hint: 'Planned gathering where a group or team discusses a project.', fillHint: 'Finnish noun for a planned group discussion or session.' },
        { front: 'Aikataulu', back: 'Schedule / Timetable', example: 'Tarkistetaan projektin aikataulu.', hint: 'Plan listing dates, hours, and deadlines for a course or project.', fillHint: 'Compound of "aika" (time) + "taulu" (board/chart).' },
        { front: 'Tavoite', back: 'Goal / Target', example: 'Tavoitteena on läpäistä kurssi.', hint: 'Desired outcome you are working toward, such as passing a course.', fillHint: 'Finnish noun meaning an objective you aim to reach.' },
        { front: 'Lämpötila', back: 'Temperature', example: 'Lämpötila nousee prosessin aikana.', hint: 'Physical quantity measured in °C or Kelvin.', fillHint: 'Compound combining "lämpö" (warmth/heat) + "tila" (state).' },
        { front: 'Kysymys', back: 'Question', example: 'Minulla on yksi kysymys.', hint: 'Sentence you ask when you want information or clarification; pairs with "vastaus".', fillHint: 'Finnish noun from the verb "kysyä" (to ask).' },
        { front: 'Vastaus', back: 'Answer', example: 'Oikea vastaus löytyy kalvoilta.', hint: 'Reply or solution given in response to "kysymys".', fillHint: 'Finnish noun from the verb "vastata" (to reply).' },
        { front: 'Harjoitella', back: 'To practice', example: 'Kannattaa harjoitella joka päivä.', hint: 'Verb meaning to repeat drills or exercises so a skill sticks.', fillHint: 'Finnish verb meaning to train or rehearse regularly.' },
        { front: 'Ymmärtää', back: 'To understand', example: 'Ymmärrän tämän kaavan nyt.', hint: 'Verb describing the moment a concept finally makes sense.', fillHint: 'Finnish mental-action verb for grasping a concept.' },
        { front: 'Huomenna', back: 'Tomorrow', example: 'Palautus on huomenna.', hint: 'Refers to the calendar day directly after today.', fillHint: 'Finnish time word for the day coming next (related to morning).' },
        { front: 'Tänään', back: 'Today', example: 'Tänään on hyvä opiskelupäivä.', hint: 'Refers to the current calendar day right now.', fillHint: 'Finnish time word for the present day.' },
        { front: 'Kahvi', back: 'Coffee', example: 'Otetaan kuppi kahvia.', hint: 'Warm roasted beverage famously popular during Finnish study breaks.', fillHint: 'Finnish word for the warm caffeinated drink in a mug.' },
        { front: 'Työpaikka', back: 'Workplace / Job', example: 'Teen töitä opintojen ohessa.', hint: 'Where someone is employed; literally pairs "työ" + "paikka".', fillHint: 'Compound of "työ" (work) + "paikka" (place).' },
        { front: 'Kone', back: 'Machine', example: 'Tämä kone käyttää laseria.', hint: 'Powered mechanical or industrial device that performs work.', fillHint: 'Short Finnish word seen in "konetekniikka" (mechanical engineering).' },
        { front: 'Aina', back: 'Always', example: 'Tarkista yksiköt aina ensin.', hint: 'Frequency adverb meaning 100% of the time; opposite of "never".', fillHint: 'Short 4-letter Finnish frequency adverb meaning every single time.' },
        { front: 'Joskus', back: 'Sometimes', example: 'Joskus etäopiskelu on parasta.', hint: 'Frequency adverb for things that happen occasionally, between "never" and "always".', fillHint: 'Finnish adverb from "jos" meaning occasionally / now and then.' },
        { front: 'Hyvä', back: 'Good', example: 'Tämä on erittäin hyvä tulos.', hint: 'Everyday positive adjective describing high quality; opposite of bad.', fillHint: 'Common 4-letter Finnish adjective praising quality.' }
      ]
    },
    {
      id: 'pack_physics_formulas',
      title: 'Physics & Engineering Core Formulas',
      keywords: ['physics', 'fysiikka', 'formula', 'formulas', 'kaava', 'kaavat', 'engineering', 'mechanics', 'fizik', 'fysik', 'unit', 'units', 'formel'],
      pairs: [
        { front: 'Force (F)', back: 'm * a (mass × acceleration, unit: N)', formula: 'F = m * a', hint: 'Newton’s second law: scales linearly with how heavy an object is and how fast its velocity changes.' },
        { front: 'Voltage (V)', back: 'I * R (current × resistance, Ohm’s law, unit: V)', formula: 'V = I * R', hint: 'Ohm’s law: relates electrical flow rate to opposition in a conductor.' },
        { front: 'Electrical Power (P)', back: 'V * I (voltage × current, unit: W)', formula: 'P = V * I', hint: 'Rate of electrical energy transfer combining potential difference and current flow.' },
        { front: 'Energy (E)', back: 'P * t (power × time, unit: J)', formula: 'E = P * t', hint: 'Total Joules delivered when a steady rate of work runs over a duration.' },
        { front: 'Average Speed (v)', back: 'd / t (distance ÷ time, unit: m/s)', formula: 'v = d / t', hint: 'Ratio measuring how far something travels per unit of elapsed duration.' },
        { front: 'Density (rho)', back: 'm / V (mass ÷ volume, unit: kg/m³)', formula: 'rho = m / V', hint: 'Measures how tightly matter is packed into a 3D space.' },
        { front: 'Mechanical Stress (sigma)', back: 'F / A (force ÷ cross-sectional area, unit: Pa)', formula: 'sigma = F / A', hint: 'Internal intensity of a load distributed across a cross-section (units of N/m²).' },
        { front: 'Thermal Heat (Q)', back: 'm * c * dT (mass × specific heat × temperature change)', formula: 'Q = m * c * dT', hint: 'Depends on how much material is heated, its material capacity constant, and the ΔT rise.' },
        { front: 'Volumetric Energy Density (VED)', back: 'P / (v * h * t) (laser energy per volume, J/mm³)', formula: 'VED = P / (v * h * t)', hint: 'Additive manufacturing metric dividing beam input by scan speed, hatch spacing, and layer thickness.' },
        { front: 'Mechanical Work (W)', back: 'F * d (force × displacement, unit: J)', formula: 'W = F * d', hint: 'Transferred when a push or pull moves an object along a path.' },
        { front: 'Mechanical Power (P)', back: 'W / t (work ÷ time, unit: W)', formula: 'P = W / t', hint: 'Measures how quickly mechanical work is performed per second.' },
        { front: 'Frequency (f)', back: '1 / T (reciprocal of period, unit: Hz)', formula: 'f = 1 / T', hint: 'Cycles per second — the inverse of how long one full oscillation lasts.' }
      ]
    },
    {
      id: 'pack_startup_basics',
      title: 'Startup & Entrepreneurship Essentials',
      keywords: ['startup', 'entrepreneur', 'entrepreneurship', 'business', 'yrittäjyys', 'yritys', 'lean', 'mvp', 'marketing', 'girişim', 'företag'],
      pairs: [
        { front: 'MVP (Minimum Viable Product)', back: 'Smallest product version that lets you test real user demand and learn quickly', hint: 'Lean Startup principle: ship the simplest working core before spending months polishing extra features.' },
        { front: 'Product-Market Fit', back: 'Stage where a product strongly satisfies a real market need with organic retention', hint: 'Milestone where customers pull the product out of your hands and keep coming back on their own.' },
        { front: 'CAC (Customer Acquisition Cost)', back: 'Total sales & marketing spend divided by new customers acquired', hint: 'Acquisition efficiency ratio comparing ad/sales spend to the number of buyers won.' },
        { front: 'LTV (Customer Lifetime Value)', back: 'Total net profit expected from one customer across their entire relationship', hint: 'Usually compared directly against CAC (healthy SaaS targets LTV ≥ 3× CAC).' },
        { front: 'Burn Rate', back: 'How much cash a startup spends net per month before becoming profitable', hint: 'Monthly negative cash-flow speed — determines how quickly funds shrink.' },
        { front: 'Runway', back: 'How many months a startup can keep operating before running out of cash', hint: 'Calculated by dividing cash in the bank by monthly net spend.' },
        { front: 'Value Proposition', back: 'Clear promise explaining what problem you solve and why users should choose you', hint: 'Answers "why should a customer switch to us?" in one sharp sentence.' },
        { front: 'Pivot', back: 'Structured strategic change in product, target market, or business model after learning', hint: 'Changing direction based on validated feedback without abandoning the whole vision.' },
        { front: 'Churn Rate', back: 'Percentage of customers or subscribers who stop using a product over a given period', hint: 'Opposite of retention — tracks how many users cancel or leave each month.' },
        { front: 'Gross Margin', back: 'Revenue minus direct cost of goods sold, expressed as a percentage of revenue', hint: 'Profit percentage left after paying direct delivery/production costs (COGS), before overhead.' },
        { front: 'Freemium', back: 'Model offering core features free while charging for advanced pro tiers', hint: 'Blends "free" + "premium" — think Spotify or Notion tier pricing.' },
        { front: 'TAM / SAM / SOM', back: 'Total Addressable, Serviceable Available, and Serviceable Obtainable Market sizes', hint: 'Three nested concentric circles narrowing from the whole world down to what you can realistically capture.' },
        { front: 'Break-Even Point', back: 'Sales volume where total revenue equals total fixed and variable costs', hint: 'The exact milestone where profit shifts from negative to zero before turning positive.' },
        { front: 'Traction', back: 'Measurable evidence of real user growth, engagement, or revenue momentum', hint: 'Proof investors look for beyond ideas — growing active users, revenue, or retention curves.' },
        { front: 'Unit Economics', back: 'Direct revenue vs. cost associated with serving a single customer or transaction', hint: 'Zooms in on whether one single sale or user makes or loses money.' }
      ]
    },
    {
      id: 'pack_turkish_basics',
      title: 'Everyday Turkish Words (TR ↔ EN)',
      keywords: ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska', 'words', 'sanoja', 'sanat', 'sanasto', 'kelimeler', 'ord', 'vocab', 'vocabulary', 'beginners', 'everyday', 'temel'],
      requiresGroups: [['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska']],
      pairs: [
        { front: 'Merhaba', back: 'Hello', example: 'Merhaba, hoş geldiniz! — Welcome!', hint: 'Universal polite greeting used at any time of day.', fillHint: 'Standard Turkish greeting spoken when meeting someone.' },
        { front: 'Teşekkürler', back: 'Thank you', example: 'Yardımın için teşekkürler!', hint: 'Polite phrase said after receiving help, service, or a gift.', fillHint: 'Polite Turkish word for expressing gratitude.' },
        { front: 'Lütfen', back: 'Please', example: 'Bir kahve lütfen.', hint: 'Polite word added at the start or end when ordering or asking for a favor.', fillHint: 'Turkish courtesy word added to requests.' },
        { front: 'Günaydın', back: 'Good morning', example: 'Günaydın, kahvaltı hazır.', hint: 'Greeting said early in the day after waking up.', fillHint: 'Turkish morning greeting combining gün + aydın.' },
        { front: 'İyi akşamlar', back: 'Good evening', example: 'İyi akşamlar, görüşürüz!', hint: 'Two-word polite greeting used after sunset.', fillHint: 'Turkish two-word greeting said at dusk or nightfall.' },
        { front: 'Evet', back: 'Yes', example: 'Evet, anlıyorum.', hint: 'Affirmative word used when you agree or confirm.', fillHint: 'Four-letter Turkish affirmative reply.' },
        { front: 'Hayır', back: 'No', example: 'Hayır, istemiyorum.', hint: 'Negative word used to decline an offer or disagree.', fillHint: 'Turkish word used for refusing or disagreeing.' },
        { front: 'Affedersiniz', back: 'Excuse me / Sorry', example: 'Affedersiniz, saat kaç?', hint: 'Polite phrase used before asking a stranger or squeezing past.', fillHint: 'Formal Turkish apology or attention-getting phrase.' },
        { front: 'Su', back: 'Water', example: 'Soğuk su içebilir miyim?', hint: 'Clear essential drink ordered in a glass or bottle.', fillHint: 'Short two-letter Turkish noun for H₂O.' },
        { front: 'Kahve', back: 'Coffee', example: 'Türk kahvesi çok güzel.', hint: 'Dark roasted beverage often served in a tiny cup after meals.', fillHint: 'Turkish word closely resembling Finnish "kahvi".' },
        { front: 'Çay', back: 'Tea', example: 'Bir bardak çay alalım.', hint: 'Brewed hot leaf drink famously served across Turkey in tulip-shaped glasses.', fillHint: 'Three-letter Turkish word for steeped beverage leaves.' },
        { front: 'Ekmek', back: 'Bread', example: 'Fırından taze ekmek aldım.', hint: 'Daily baked wheat loaf bought fresh from a bakery.', fillHint: 'Turkish staple food noun bought at a bakery.' },
        { front: 'Ev', back: 'House / Home', example: 'Saat beşte evdeyim.', hint: 'Building or apartment where a family lives.', fillHint: 'Short two-letter Turkish noun for where someone lives.' },
        { front: 'Okul', back: 'School', example: 'Okul sabah dokuzda başlıyor.', hint: 'Place where students attend classes and learn.', fillHint: 'Turkish noun for an educational institution.' },
        { front: 'Arkadaş', back: 'Friend', example: 'En iyi arkadaşım burada.', hint: 'Close companion you trust and enjoy spending time with.', fillHint: 'Turkish word for a trusted companion or buddy.' },
        { front: 'Aile', back: 'Family', example: 'Hafta sonu ailemi ziyaret edeceğim.', hint: 'Parents, siblings, and closest relatives.', fillHint: 'Four-letter Turkish noun for parents and kin.' },
        { front: 'Bugün', back: 'Today', example: 'Bugün hava çok güneşli.', hint: 'Refers to the present calendar day right now.', fillHint: 'Compound of "bu" (this) + "gün" (day).' },
        { front: 'Yarın', back: 'Tomorrow', example: 'Yarın sınav var.', hint: 'Calendar day directly following the current day.', fillHint: 'Turkish time adverb for the day coming next.' },
        { front: 'Şimdi', back: 'Now', example: 'Şimdi derse başlıyoruz.', hint: 'Adverb meaning right at this present moment.', fillHint: 'Turkish time adverb for the current moment.' },
        { front: 'Güzel', back: 'Beautiful / Nice / Good', example: 'Burası çok güzel bir şehir.', hint: 'Everyday positive adjective praising sight, taste, or mood.', fillHint: 'Popular Turkish adjective meaning pleasant or lovely.' },
        { front: 'Büyük', back: 'Big / Large', example: 'Bu şehir çok büyük.', hint: 'Size adjective describing high scale; opposite of küçük.', fillHint: 'Turkish size adjective, opposite of küçük.' },
        { front: 'Küçük', back: 'Small / Little', example: 'Küçük bir çanta aldım.', hint: 'Size adjective describing tiny scale; opposite of büyük.', fillHint: 'Turkish size adjective, opposite of büyük.' },
        { front: 'Sıcak', back: 'Hot / Warm', example: 'Çorba çok sıcak.', hint: 'Temperature adjective for fresh soup or summer sun; opposite of soğuk.', fillHint: 'Turkish temperature adjective, opposite of soğuk.' },
        { front: 'Soğuk', back: 'Cold', example: 'Kışın hava soğuk olur.', hint: 'Temperature adjective for winter weather or ice; opposite of sıcak.', fillHint: 'Turkish temperature adjective, opposite of sıcak.' }
      ]
    },
    {
      id: 'pack_turkish_phrases',
      title: 'Turkish Travel & Conversation Phrases (TR ↔ EN)',
      keywords: ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska', 'phrases', 'phrase', 'travel', 'conversation', 'speaking', 'fraasi', 'fraasit', 'matkailu', 'keskustelu', 'kalıp', 'kalıpları', 'konuşma', 'fras', 'fraser', 'rese'],
      requiresGroups: [
        ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska'],
        ['phrase', 'phrases', 'travel', 'conversation', 'speaking', 'fraasi', 'fraasit', 'matkailu', 'keskustelu', 'kalıp', 'kalıpları', 'konuşma', 'fras', 'fraser', 'rese']
      ],
      pairs: [
        { front: 'Nasılsın?', back: 'How are you?', example: 'Merhaba! Bugün nasılsın?', hint: 'Friendly question asked right after saying hello to check on someone.', fillHint: 'Turkish casual question asking about someone’s well-being.' },
        { front: 'İyiyim, teşekkürler', back: 'I am fine, thank you', example: 'İyiyim, teşekkürler. Sen nasılsın?', hint: 'Polite positive reply to "Nasılsın?".', fillHint: 'Standard two-word polite Turkish reply when asked how you are.' },
        { front: 'Benim adım...', back: 'My name is...', example: 'Merhaba, benim adım Elif.', hint: 'Opening phrase used when introducing yourself by name.', fillHint: 'Turkish phrase starting with "benim" to introduce yourself.' },
        { front: 'Memnun oldum', back: 'Nice to meet you', example: 'Tanıştığımıza çok memnun oldum!', hint: 'Warm phrase said right after shaking hands or learning someone’s name.', fillHint: 'Polite two-word Turkish phrase spoken upon meeting someone.' },
        { front: 'Ne kadar?', back: 'How much? (price)', example: 'Bu çanta ne kadar?', hint: 'Essential market question for asking the cost of an item.', fillHint: 'Two-word Turkish shopping question asking the price.' },
        { front: 'Hesap lütfen', back: 'The bill / check, please', example: 'Affedersiniz, hesap lütfen.', hint: 'Phrase used at a café or restaurant when you are ready to pay.', fillHint: 'Two-word Turkish restaurant request when ready to pay.' },
        { front: 'Anlamadım', back: 'I did not understand', example: 'Üzgünüm, son cümleyi anlamadım.', hint: 'Useful past-tense statement when someone speaks too fast or uses an unknown word.', fillHint: 'Single negative past-tense verb from "anlamak" (to comprehend).' },
        { front: 'Tekrar eder misin?', back: 'Could you repeat that?', example: 'Çok hızlıydı, tekrar eder misin?', hint: 'Polite request asking someone to say the sentence one more time.', fillHint: 'Polite Turkish question asking the speaker to say it again.' },
        { front: 'İngilizce biliyor musun?', back: 'Do you speak / know English?', example: 'Affedersiniz, İngilizce biliyor musun?', hint: 'Helpful question asking if someone can communicate in English.', fillHint: 'Turkish yes/no question asking whether a stranger knows English.' },
        { front: 'Tuvalet nerede?', back: 'Where is the restroom / toilet?', example: 'Afedersiniz, tuvalet nerede?', hint: 'Practical travel question when looking for the washroom in a café or station.', fillHint: 'Two-word Turkish question asking the location of the washroom.' },
        { front: 'Yardım edebilir misin?', back: 'Can you help me?', example: 'Adres bulamıyorum, yardım edebilir misin?', hint: 'Polite request for assistance when you need directions or support.', fillHint: 'Polite Turkish phrase using "yardım" (assistance) to ask for aid.' },
        { front: 'Görüşürüz', back: 'See you soon / later', example: 'Yarın okulda görüşürüz!', hint: 'Warm everyday farewell implying you expect to meet again.', fillHint: 'Single-word casual Turkish farewell meaning you will meet again.' },
        { front: 'Hoşça kal', back: 'Goodbye (stay well)', example: 'İyi yolculuklar, hoşça kal!', hint: 'Traditional farewell spoken by the person leaving.', fillHint: 'Two-word Turkish farewell spoken by the departing person.' },
        { front: 'Afiyet olsun', back: 'Enjoy your meal (Bon appétit)', example: 'Yemek geldi, afiyet olsun!', hint: 'Classic Turkish phrase said before or after someone eats.', fillHint: 'Welcoming two-word Turkish dining wish.' },
        { front: 'Kolay gelsin', back: 'May it go easily (good work / keep it up)', example: 'Günaydın, kolay gelsin!', hint: 'Friendly everyday greeting said to anyone currently working or studying.', fillHint: 'Warm two-word Turkish idiom spoken to people who are working.' },
        { front: 'Çok güzel', back: 'Very nice / Very good', example: 'Bu kahve çok güzel!', hint: 'Enthusiastic two-word compliment for food, scenery, or an idea.', fillHint: 'Two-word Turkish compliment combining "çok" + "güzel".' },
        { front: 'Bir çay alabilir miyim?', back: 'May I have a tea?', example: 'Merhaba, bir çay alabilir miyim?', hint: 'Polite café order requesting one cup of brewed beverage.', fillHint: 'Polite four-word Turkish café order using "alabilir miyim?".' },
        { front: 'Sorun değil', back: 'No problem', example: 'Önemli değil, sorun değil.', hint: 'Reassuring reply when someone apologizes or thanks you.', fillHint: 'Reassuring two-word Turkish phrase built with "sorun" (issue) + "değil".' }
      ]
    },
    {
      id: 'pack_turkish_verbs',
      title: 'Essential Turkish Verbs & Connectors (TR ↔ EN)',
      keywords: ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska', 'verb', 'verbs', 'verbi', 'verbit', 'fiil', 'fiiller', 'connector', 'connectors', 'grammar'],
      requiresGroups: [
        ['turkish', 'turkki', 'turkin', 'turkkia', 'türkçe', 'turkiska'],
        ['verb', 'verbs', 'verbi', 'verbit', 'fiil', 'fiiller', 'connector', 'connectors', 'grammar']
      ],
      pairs: [
        { front: 'Gitmek', back: 'To go', example: 'Okula gitmek istiyorum.', hint: 'Infinitive verb for moving toward a destination; opposite of gelmek.', fillHint: 'Turkish "-mek" infinitive describing movement away toward a place.' },
        { front: 'Gelmek', back: 'To come', example: 'Yarın buraya gelmek zor.', hint: 'Infinitive verb for arriving toward the speaker; opposite of gitmek.', fillHint: 'Turkish "-mek" infinitive for arriving toward here.' },
        { front: 'Yapmak', back: 'To do / To make', example: 'Ne yapmak istersin?', hint: 'High-frequency infinitive for creating, building, or performing an action.', fillHint: 'Versatile Turkish "-mak" verb for performing or creating.' },
        { front: 'Olmak', back: 'To be / To become', example: 'Mühendis olmak istiyorum.', hint: 'Core linking verb expressing state or transformation.', fillHint: 'Essential Turkish "-mak" linking verb used for states or becoming.' },
        { front: 'İstemek', back: 'To want', example: 'Türkçe öğrenmek istemek güzel.', hint: 'Infinitive expressing desire, preference, or wish.', fillHint: 'Turkish "-mek" verb expressing desire or wish.' },
        { front: 'Bilmek', back: 'To know (a fact/skill)', example: 'Cevabı bilmek önemli.', hint: 'Verb describing familiarity with facts or how to do something.', fillHint: 'Turkish "-mek" mental verb for possessing knowledge.' },
        { front: 'Anlamak', back: 'To understand', example: 'Konuyu anlamak kolaylaştı.', hint: 'Verb describing the moment a concept becomes clear.', fillHint: 'Turkish "-mak" verb whose past negative is "anlamadım".' },
        { front: 'Konuşmak', back: 'To speak / To talk', example: 'Türkçe konuşmak çok zevkli.', hint: 'Action verb for holding a spoken conversation with someone.', fillHint: 'Turkish "-mak" verb for verbal communication.' },
        { front: 'Yemek', back: 'To eat (or food)', example: 'Akşam ne yemek istersin?', hint: 'Action verb (and noun) related to consuming a meal.', fillHint: 'Short Turkish verb for consuming meals.' },
        { front: 'İçmek', back: 'To drink', example: 'Su içmek sağlığa iyi gelir.', hint: 'Verb paired with liquids like su, çay, and kahve.', fillHint: 'Turkish "-mek" verb used with liquids such as su and çay.' },
        { front: 'Çalışmak', back: 'To work / To study hard', example: 'Kütüphanede çalışmak verimli.', hint: 'Covers both doing a job and putting focused effort into coursework.', fillHint: 'Turkish "-mak" verb used for both employment and focused exam prep.' },
        { front: 'Okumak', back: 'To read (or attend school)', example: 'Her gün kitap okumak faydalı.', hint: 'Action verb for looking at written text or books.', fillHint: 'Turkish "-mak" verb paired with books and articles.' },
        { front: 'Yazmak', back: 'To write', example: 'Not yazmak hatırlamayı kolaylaştırır.', hint: 'Verb for putting letters or notes onto paper or a screen.', fillHint: 'Turkish "-mak" verb for composing notes or text.' },
        { front: 'Görmek', back: 'To see', example: 'Seni tekrar görmek güzel.', hint: 'Perception verb using your eyes.', fillHint: 'Turkish "-mek" sensory verb using your eyes.' },
        { front: 'Almak', back: 'To take / To buy / To get', example: 'Marketten ekmek almak gerek.', hint: 'Everyday verb used both when receiving something and when purchasing.', fillHint: 'Short Turkish "-mak" verb used for taking or purchasing items.' },
        { front: 'Vermek', back: 'To give', example: 'Ödevi zamanında vermek önemli.', hint: 'Transfer verb meaning to hand over something; opposite of almak.', fillHint: 'Turkish "-mek" verb meaning hand over; opposite of almak.' },
        { front: 'Sevmek', back: 'To love / To like', example: 'Müzik dinlemek ve okumayı sevmek.', hint: 'Emotion verb for strong fondness or enjoyment.', fillHint: 'Turkish "-mek" verb expressing affection or fondness.' },
        { front: 'Çünkü', back: 'Because', example: 'Evde kaldım çünkü yağmur yağıyor.', hint: 'Essential sentence connector introducing the reason or cause.', fillHint: 'Five-letter Turkish conjunction introducing a reason.' }
      ]
    }
  ];

  const STARTER_CHIPS = [
    {
      id: 'pack_finnish_words',
      labels: { en: '🇫🇮 Finnish Words', fi: '🇫🇮 Suomea', tr: '🇫🇮 Fince Kelimeler', sv: '🇫🇮 Finska ord' },
      prompts: {
        en: 'Flashcards about everyday Finnish words',
        fi: 'Arkielämän suomen sanoja',
        tr: 'Günlük Fince kelimeler',
        sv: 'Vardagliga finska ord'
      }
    },
    {
      id: 'pack_turkish_basics',
      labels: { en: '🇹🇷 Turkish Words', fi: '🇹🇷 Turkin sanat', tr: '🇹🇷 Türkçe Kelimeler', sv: '🇹🇷 Turkiska ord' },
      prompts: {
        en: 'Everyday Turkish words for beginners',
        fi: 'Arkielämän turkin sanoja',
        tr: 'Temel Türkçe günlük kelimeler',
        sv: 'Vardagliga turkiska ord'
      }
    },
    {
      id: 'pack_turkish_phrases',
      labels: { en: '🇹🇷 Turkish Phrases', fi: '🇹🇷 Turkin fraasit', tr: '🇹🇷 Türkçe Kalıplar', sv: '🇹🇷 Turkiska fraser' },
      prompts: {
        en: 'Turkish travel and conversation phrases',
        fi: 'Turkin matkailu ja keskustelu fraasit',
        tr: 'Türkçe konuşma ve seyahat kalıpları',
        sv: 'Turkiska rese och vardagsfraser'
      }
    },
    {
      id: 'pack_turkish_verbs',
      labels: { en: '🇹🇷 Turkish Verbs', fi: '🇹🇷 Turkin verbit', tr: '🇹🇷 Türkçe Fiiller', sv: '🇹🇷 Turkiska verb' },
      prompts: {
        en: 'Essential Turkish verbs and connectors',
        fi: 'Turkin perusverbit ja sanat',
        tr: 'Temel Türkçe fiiller',
        sv: 'Turkiska verb och grunder'
      }
    },
    {
      id: 'pack_fi_tr',
      labels: { en: '🇫🇮🇹🇷 FI–TR Words', fi: '🇫🇮🇹🇷 Suomi–Turkki', tr: '🇫🇮🇹🇷 Fince–Türkçe', sv: '🇫🇮🇹🇷 Finska–Turkiska' },
      prompts: {
        en: 'Finnish Turkish everyday words',
        fi: 'Suomi turkki perussanat',
        tr: 'Fince Türkçe günlük kelimeler',
        sv: 'Finska turkiska ord'
      }
    },
    {
      id: 'pack_physics_formulas',
      labels: { en: '⚡ Physics Formulas', fi: '⚡ Fysiikan kaavat', tr: '⚡ Fizik Formülleri', sv: '⚡ Fysikformler' },
      prompts: {
        en: 'Physics and engineering formulas',
        fi: 'Fysiikan ja tekniikan kaavat',
        tr: 'Fizik ve mühendislik formülleri',
        sv: 'Fysik och teknikformler'
      }
    },
    {
      id: 'pack_startup_basics',
      labels: { en: '🚀 Startup Basics', fi: '🚀 Yrittäjyys', tr: '🚀 Girişimcilik', sv: '🚀 Startupgrunder' },
      prompts: {
        en: 'Startup and entrepreneurship basics',
        fi: 'Yrittäjyyden ja startupin peruskäsitteet',
        tr: 'Girişimcilik ve startup temelleri',
        sv: 'Startup och entreprenörskap'
      }
    }
  ];

  function getStarterChips() {
    return STARTER_CHIPS;
  }

  function matchBuiltInPack(promptText) {
    const q = String(promptText || '').toLowerCase().trim();
    if (!q) return null;

    let bestPack = null;
    let bestScore = 0;

    for (const pack of PACKS) {
      let score = 0;
      for (const kw of pack.keywords) {
        if (q.includes(kw)) score += kw.length >= 6 ? 2 : 1;
      }

      const hitExact = Array.isArray(pack.exactPhrases) && pack.exactPhrases.some((ph) => q.includes(ph));
      if (hitExact) {
        score += 8;
      } else if (Array.isArray(pack.requiresGroups) && pack.requiresGroups.length) {
        const allGroupsHit = pack.requiresGroups.every((grp) => grp.some((kw) => q.includes(kw)));
        if (!allGroupsHit) score = 0;
        else score += 3 * pack.requiresGroups.length;
      }

      if (score > bestScore) {
        bestScore = score;
        bestPack = pack;
      }
    }

    return bestScore > 0 ? bestPack : null;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function buildPackDocument(pack) {
    const lines = [`# ${pack.title}`];
    for (const p of pack.pairs) {
      if (p.formula) {
        lines.push(`${p.front}: ${p.back}`);
        lines.push(p.formula);
      } else {
        lines.push(`${p.front} means ${p.back}.`);
      }
    }
    const text = lines.join('\n');
    return {
      id: pack.id,
      name: pack.title,
      subject: pack.title,
      pageCount: 1,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      pages: [
        {
          pageNum: 1,
          text,
          headings: [pack.title],
          tables: []
        }
      ],
      topics: [pack.title]
    };
  }

  function buildPackFlashcards(pack, count) {
    const target = Math.max(4, Math.min(pack.pairs.length, count || pack.pairs.length));
    return shuffle(pack.pairs).slice(0, target).map((p, idx) => ({
      id: `${pack.id}_fc_${idx + 1}`,
      front: p.front,
      back: p.example ? `${p.back}\n(${p.example})` : p.back,
      sourceDocName: pack.title,
      sourcePage: 1,
      mastered: false
    }));
  }

  function buildPackQuestions(pack, count, types, difficulty, uiLang) {
    const target = Math.max(3, Math.min(pack.pairs.length, count || 10));
    const allowed = Array.isArray(types) && types.length ? types.filter((t) => t !== 'short') : ['mcq', 'tf', 'fill'];
    if (!allowed.length) allowed.push('mcq');
    const isFi = uiLang === 'fi';
    const isTr = uiLang === 'tr';
    const isSv = uiLang === 'sv';

    const items = shuffle(pack.pairs).slice(0, target);
    const questions = [];

    items.forEach((item, idx) => {
      const qType = allowed[idx % allowed.length];
      const others = shuffle(pack.pairs.filter((o) => o.front !== item.front)).slice(0, 3);
      const id = `tpq_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`;

      if (qType === 'tf') {
        const isTrue = idx % 2 === 0;
        const shownBack = isTrue ? item.back : (others[0] ? others[0].back : item.back);
        const tfTrue = isFi ? 'Totta' : 'True';
        const tfFalse = isFi ? 'Tarua' : 'False';
        questions.push({
          id,
          type: 'tf',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Totta vai tarua: "${item.front}" = "${shownBack}"`
            : isTr
              ? `Doğru mu Yanlış mı: "${item.front}" = "${shownBack}"`
              : isSv
                ? `Sant eller falskt: "${item.front}" = "${shownBack}"`
                : `True or False: "${item.front}" matches "${shownBack}"`,
          options: [tfTrue, tfFalse],
          correctAnswer: isTrue ? tfTrue : tfFalse,
          hint: item.hint || '',
          explanation: `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      } else if (qType === 'fill') {
        questions.push({
          id,
          type: 'fill',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Kirjoita oikea käsite / sana merkitykselle: "${item.back}" → ________`
            : isTr
              ? `Bu anlamın karşılığı olan kelime/terimi yaz: "${item.back}" → ________`
              : isSv
                ? `Skriv rätt ord/begrepp för: "${item.back}" → ________`
                : `Type the word or term for "${item.back}": ________`,
          correctAnswer: item.front,
          acceptedAnswers: Array.from(new Set([
            item.front,
            item.front.replace(/[?.!…]+$/g, '').trim(),
            item.front.split('(')[0].trim()
          ])).filter(Boolean),
          hint: item.fillHint || item.hint || '',
          explanation: `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      } else {
        const opts = shuffle([item.back, ...others.map((o) => o.back)]);
        questions.push({
          id,
          type: 'mcq',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Mitä "${item.front}" tarkoittaa?`
            : isTr
              ? `"${item.front}" ne anlama gelir?`
              : isSv
                ? `Vad betyder "${item.front}"?`
                : `What does "${item.front}" mean?`,
          options: opts,
          correctAnswer: item.back,
          hint: item.hint || '',
          explanation: item.example ? `${item.front} = ${item.back} (${item.example})` : `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      }
    });

    return questions;
  }

  function filterDocsByTopic(docs, topicText) {
    const raw = String(topicText || '').trim().toLowerCase();
    const tokens = raw.split(/[^a-zäöåüşığç0-9]+/i).filter((w) => w.length >= 3);
    if (!tokens.length || !docs || !docs.length) {
      return { docs: docs || [], matched: false };
    }

    const filteredDocs = [];
    let matchedPages = 0;

    for (const doc of docs) {
      const scoredPages = (doc.pages || []).map((p) => {
        const txtLower = (p.text || '').toLowerCase();
        let hits = 0;
        for (const tok of tokens) {
          if (txtLower.includes(tok)) hits++;
        }
        return { page: p, hits };
      }).filter((item) => item.hits > 0)
        .sort((a, b) => b.hits - a.hits);

      if (scoredPages.length) {
        matchedPages += scoredPages.length;
        filteredDocs.push(Object.assign({}, doc, {
          pages: scoredPages.map((s) => s.page)
        }));
      }
    }

    if (!matchedPages) {
      return { docs, matched: false };
    }
    return { docs: filteredDocs, matched: true };
  }

  StudyForge.TopicPacks = {
    getStarterChips,
    matchBuiltInPack,
    buildPackDocument,
    buildPackFlashcards,
    buildPackQuestions,
    filterDocsByTopic
  };
})(window);
