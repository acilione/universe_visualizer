# ÆTHER — Atlante cosmico e planetario

La lingua predefinita è inglese. Per usare l’italiano, scegli **Settings → Interface language → Italiano**. La preferenza si conserva e la mappa viene ripristinata dopo il cambio lingua.

Atlante 3D, ispirato alla scena olografica di *Treasure Planet*. Si apre nel Sistema Solare con gli otto pianeti visibili e usa un catalogo locale di **6.360 esopianeti confermati**, estratto senza filtri dal NASA Exoplanet Archive. Lo snapshot contiene **4.769 stelle ospiti**; i **28 pianeti senza distanza** sono inclusi e consultabili. Importazione: **11 settembre 2026, ore 01:49 in Italia** (10 settembre, 23:49 UTC).

## Avvio

Node.js 22 o 24 e npm:

```sh
npm install
npm run dev
```

Apri **http://localhost:5173**. Per compilare e provare la versione statica:

```sh
npm run build
npm run preview -- --port 5174
```

La cartella `dist/` è pubblicabile su un hosting statico HTTPS. I tasselli e le texture si caricano dal sito. I campi Gaia più profondi usano l’archivio pubblico ESA.

## Vista iniziale e Gaia in streaming

L'atlante normale e le viste immersive partono dalla mappa combinata di pianeti, satelliti, stelle e nebulose, rispettando i livelli scelti. La mappa combinata è attiva dal primo fotogramma: pianeti e comandi sono disponibili subito, mentre stelle e nebulose compaiono nella stessa scena senza cambiare vista o posizione della telecamera. Una breve apertura olografica accompagna il caricamento; la preferenza di movimento ridotto disattiva le animazioni. La scelta esplicita di un’altra vista prevale sul caricamento tardivo.

Nella mappa combinata, per 118.093 delle 118.356 stelle del catalogo di base sono disponibili entrambe le componenti del moto proprio e l’epoca. La direzione celeste viene calcolata per la data del dispositivo e aggiornata a piccoli gruppi al cambio di giorno UTC. Le schede mostrano anche le coordinate di catalogo. Stelle prive dei dati necessari e nebulose mantengono le direzioni di catalogo.

Seleziona **Gaia DR4** accanto a **Mappa combinata** per aprire il rilievo angolare. La panoramica comprende 3.722 sorgenti fino alla magnitudine Gaia G = 5,5. Ingrandendo si caricano i tasselli regionali, che insieme alla panoramica coprono 61.430 sorgenti fino a G = 8 su tutto il cielo. Le posizioni ICRS si riferiscono all’epoca J2017.5.

**Torna alla mappa** ripristina la vista precedente e l’inquadratura. Per campi di raggio fino a 2°, l’app richiede all’archivio Gaia fino a 1.500 sorgenti in ordine di luminosità.

Se l’archivio blocca l’accesso diretto del browser, seleziona **Campo di archivio più profondo → Apri CSV del campo**, poi **Visualizza CSV di archivio**. Due campi profondi, in Orione e al centro della Galassia, si caricano anche dal sito.

[Dati Gaia DR4, copertura e riproducibilità](DATA_GAIA_DR4.md) · [Studio precedente sull’architettura](GAIA_STREAMING_STUDY.md)

## Immagini ufficiali e confronto dei cataloghi Gaia

Seleziona un oggetto e apri **Immagini d’archivio** per le osservazioni ESA/Hubble verificate o una ricerca esplicita nella raccolta NASA. Le immagini conservano inquadratura completa, crediti, bande osservative e fonti. [Copertura e archivi](OFFICIAL_IMAGES.md).

**Impostazioni → Gaia DR4** include le sorgenti luminose nella ricerca e nella mappa combinata. Il confronto copre tutte le 6.595 sorgenti DR4 con G ≤ 6. Associa 4.784 sorgenti alle voci NASA esistenti, aggiunge 60 sorgenti e ne conserva 1.751 per la verifica. Identificatori e misure dei due cataloghi restano distinguibili. [Criteri di associazione e verifica](DATA_GAIA_DR4.md)

## Aspetto dei corpi celesti

Dieci satelliti usano modelli 3D NASA o prodotti scientifici NASA PDS, inclusa la geometria di Giano ed Epimeteo ricavata da Cassini. Il Sole mostra le macchie di un’osservazione SDO/HMI datata, solo sull’emisfero osservato. La fotosfera visibile resta bianca; le immagini solari arancioni usano colori assegnati.

Pianeti e satelliti usano mappe e prodotti di visualizzazione NASA dove disponibili. La Luna combina immagini LRO e altimetria misurata. I semiassi NASA/JPL riproducono lo schiacciamento dei pianeti e le proporzioni dei satelliti irregolari; Saturno e Urano includono anelli con raggi documentati.

Le schede indicano fonte delle immagini, bande osservative, copertura e dati di forma. Venere e Titano mostrano gli strati opachi di nubi e foschia; le superfici degli esopianeti restano illustrative. La luce segue il Sole anche quando si sposta la mappa in VR. Le posizioni eliocentriche degli otto pianeti seguono l’orologio del dispositivo, usando gli elementi approssimati JPL 1800–2050. Il calcolo locale viene aggiornato ogni minuto, al ritorno nella scheda e al ricaricamento. La Terra usa il baricentro Terra–Luna. Le orbite sono ellittiche con distanze compresse. Gli assi e la rotazione seguono i termini lineari IAU, con aggiornamento ogni secondo. Le 28 lune incluse seguono le effemeridi JPL. Nella mappa combinata gli esopianeti sono rappresentati nella direzione della stella ospite. Il rilievo LOLA deforma la superficie lunare in scala fisica.

[Confronto con immagini NASA per ciascun corpo](BODY_APPEARANCE_AUDIT.md) · [Fonti e copertura](REALISTIC_SURFACES.md) · [Crediti delle texture](TEXTURE_SOURCES.md).

Nell’anteprima PC i salti fra oggetti e i cambi di direzione automatici avvengono durante una dissolvenza completa. Movimento manuale, rotazione e zoom sono smorzati per evitare scatti.

## Pianeti e zoom

Clicca un oggetto collegato o la sua etichetta per entrare nella mappa dettagliata: **Gruppo Locale → Via Lattea → Sistema Solare**. Anche il Sole nella vista **Stelle vicine** apre il Sistema Solare. Basta un clic; funziona anche il doppio clic. Nell’anteprima PC e in VR/MR, la selezione apre la destinazione intorno all’osservatore mantenendone posizione e orientamento.

- Il pulsante **Pianeti** apre il catalogo completo, con ricerca per pianeta o stella ospite, filtro e paginazione.
- Gli otto pianeti del Sistema Solare hanno superfici con texture locali e dimensioni visive amplificate. Saturno include gli anelli.
- Selezionare un pianeta dalla mappa o dal catalogo avvia una transizione ravvicinata. Il bersaglio dello zoom e della rotazione diventa quel pianeta.
- Rotellina, pulsanti +/− o gesto a due dita permettono di avvicinarsi ulteriormente. Il limite dello zoom dipende dal raggio del corpo, per evitare di entrare nella superficie.
- Un esopianeta apre il suo sistema ospite con tutti i pianeti confermati inclusi nello snapshot. Le orbite sono schematiche: fasi arbitrarie e separazioni compresse, con ordinamento basato sui dati disponibili.
- I pulsanti delle scale e **Ricentra** consentono di tornare alla vista d’insieme. La selezione della scala già attiva conserva l’oggetto scelto.

## Stelle e costellazioni

Il pannello **Costellazioni** permette di aggiungere e rimuovere più figure contemporaneamente, tramite la lista e i pulsanti di rimozione delle figure visibili. **Aggiungi tutte / Rimuovi tutte** gestiscono l’intero insieme; **Mostra mappa** chiude la selezione. Luogo e orario si applicano automaticamente quando validi. Le modifiche conservano inquadratura e prospettiva dalla Terra.

Il pulsante **Costellazioni** apre una selezione ricercabile delle **88 costellazioni**, con nomi italiani, latini e sigle. Il catalogo completo contiene **119.625 stelle reali HYG v4.1**; viene caricato localmente solo alla prima apertura di una figura. Non rappresenta tutte le stelle conosciute da ogni survey.

- **Spazio 3D**: stelle e collegamenti occupano le loro posizioni J2000 con distanze HYG e una scala lineare comune. La figura cambia forma orbitandole attorno. La Terra è visibile di default all’origine, con dimensioni amplificate; **Mostra la Terra** permette di nasconderla. Le figure condividono una scala lineare fissa; aggiungerne o rimuoverne una non sposta le altre stelle.
- **Guarda dalla Terra**, nella vista 3D, porta la camera all’origine terrestre mantenendo posizioni e profondità delle stelle. Luogo e orario definiscono l’orientamento locale della visuale; la stessa mappa resta visibile anche sotto l’orizzonte, senza una schermata terrestre separata. Cliccare il globo o la sua etichetta produce lo stesso effetto. Trascina per orientarti, usa lo zoom per ingrandire e **Torna a orbitare** o **Ricentra** per riprendere la navigazione. Il globo non viene disegnato mentre la camera è al suo centro; la preferenza di visibilità si conserva tornando a orbitare. A questa scala la separazione Terra–Sole è trascurata; superficie e dimensioni del globo sono illustrative.
- **Luogo e orario**: posizione iniziale Roma, coordinate modificabili senza richiedere geolocalizzazione. Il fuso orario è esplicito, inizialmente Europe/Rome; l’intervallo disponibile è 1900–2100. L’orientamento resta riferito all’istante scelto fino alla successiva modifica.
- Le linee sottili ciano hanno alone e impulsi luminosi; la preferenza di movimento ridotto ferma gli effetti. Le figure rimangono visibili in **Spazio libero**.
- Le **10.225 stelle senza distanza** restano disponibili come direzioni angolari da Guarda dalla Terra e sono omesse dal volume fisico 3D. Sette di queste appartengono alle figure: i relativi collegamenti 3D restano interrotti.
- **Torna alle scale cosmiche** riapre il percorso fra Sistema Solare e universo osservabile.

L’orientamento dalla Terra applica la precessione da J2000, ma omette moto proprio, parallasse, nutazione e rifrazione. Luminosità e colori sono amplificati; luce diurna, inquinamento luminoso e terreno non sono simulati.

In VR lo spazio 3D conserva le prese della mappa con una o due mani. **Guarda dalla Terra** orienta la stessa geometria secondo l’osservatore locale; le stelle sotto l’orizzonte restano visibili. Scegli costellazione e prospettiva sul desktop, poi **Mappa attuale** nel pannello di avvio VR/MR. Il movimento del visore orienta lo sguardo.

Provenienza, licenze CC BY-SA 4.0, revisioni e checksum: [DATA_CONSTELLATIONS.md](DATA_CONSTELLATIONS.md). Rigenerazione riproducibile:

```sh
python3 scripts/import_constellations.py
```

## Vista libera

L’**HUD spaziale** mostra i dati di catalogo dell’oggetto puntato, oppure nella direzione dello sguardo nell’anteprima VR e in VR/MR. La mano o il controller hanno precedenza sullo sguardo. È disegnato in WebGL, mantiene dimensioni leggibili durante lo zoom e lascia passare clic, rotellina e gesti. **Impostazioni → HUD spaziale** o **H** lo attivano o nascondono; la preferenza viene salvata. I controlli del bersaglio avvengono al massimo dieci volte al secondo, riutilizzando gli indici esistenti; il testo viene ridisegnato solo quando cambiano oggetto o lingua.

La modalità immersiva nasconde pannelli di navigazione, etichette, marcatori di selezione e griglia. L’HUD dei dati dell’oggetto resta disponibile nella scena; **H** lo attiva o nasconde. **Esc** ripristina l’interfaccia; su touchscreen o dopo il movimento del puntatore compare un piccolo comando grafico per tornare alla mappa completa. I controlli di navigazione del canvas rimangono attivi.

La mappa normale riprende dal video `treasure_planet_map_video.mp4` il linguaggio di meridiani curvi azzurri, orbite luminose e particelle. Le transizioni e l’aspetto dei corpi sono adattamenti dell’atlante, non una riproduzione fotogramma per fotogramma.

## Altre funzioni

Cinque scale cosmiche (Sistema Solare, stelle vicine, Via Lattea, Gruppo Locale, rete cosmica), ricerca trasversale, 156 stelle aggiuntive reali da HYG, schede con fonti, livelli attivabili, viaggio guidato, suono sintetizzato localmente e preferenza per animazioni ridotte.

Apri **Oggetto selezionato** per leggere le misure. Sul telefono puoi toccare il nome dell’oggetto nei controlli della vista. **Scale di riferimento** apre la scelta fra le cinque scale. Nella ricerca puoi scorrere i risultati con le frecce e aprirne uno con Invio.

Comandi di base: trascina per orbitare, tasto destro per spostare, rotellina per zoom, `/` ricerca, `1`–`5` scala, `R` ricentra, `Spazio` rotazione, `Esc` chiude le finestre o esce dalla vista libera.

## Anteprima PC, VR e realtà mista

Apri **VR / MR**. La **Mappa combinata** è la scelta predefinita e carica pianeti, satelliti, stelle e nebulose insieme. L'anteprima PC e il visore partono con i pannelli nascosti. I comandi **Pianeti**, **Stelle** e **Nebulose** sono indipendenti e conservano la scelta: impostali prima di entrare oppure usa i controlli opzionali dell'anteprima. Scegli **Mappa attuale** per mantenere un'altra vista.

**Avvia anteprima PC** mostra la mappa in prima persona senza visore. W A S D per camminare, Q / E per cambiare altezza, trascinamento per guardare intorno, clic su un oggetto per raggiungerlo e rotellina per lo zoom rapido. **B** o **Backspace** torna alla vista d'insieme; ripetendo il comando si esce di un livello. Il piccolo comando di ripristino apre ricerca, impostazioni e controlli della mappa.

Su Quest, scegli **Entra in realtà mista** per il passthrough oppure **Entra nell'atlante VR** per lo sfondo virtuale. La disposizione predefinita **Scala ambiente** circonda l'osservatore e resta fissa nelle coordinate della sessione mentre cammina. La navigazione con le mani non richiede un menu:

- Punta e pizzica brevemente per raggiungere un corpo o entrare nel suo sistema.
- Mantieni un pizzico per spostare e ruotare la mappa.
- Pizzica con entrambe le mani e allontanale o avvicinale per lo zoom rapido.
- Mantieni chiuso il pugno sinistro per circa **0,65 secondi** per tornare alla vista d'insieme; rilascialo e ripeti per uscire di un livello.

Sono supportati anche i controller. Il gesto di sistema del visore termina la sessione. La **Mappa ridotta** si sceglie prima di entrare. Imposta costellazione, prospettiva e livelli nell'interfaccia desktop, poi seleziona **Mappa attuale** per aprire quella vista nel visore. Le viste del cielo terrestre mantengono fisso l'orizzonte geometrico.

**Oscura ambiente in realtà mista** parte dal **56%** e si regola tra **0 e 80%** prima dell'ingresso. Lo sfondo nero traslucido attenua il passthrough soltanto se WebXR dichiara `alpha-blend`; non modifica le impostazioni native della videocamera o del passthrough. Le sessioni additive non vengono oscurate. I corpi opachi in primo piano conservano il loro aspetto e l'oscuramento viene rimosso all'uscita.

Stelle e nebulose di catalogo restano intorno all'osservatore anche durante l'ispezione ravvicinata. Una griglia ancorata all'ambiente, tracce luminose, particelle fluttuanti e impulsi all'arrivo accompagnano l'interazione. Il Sistema Solare schematico e il cielo angolare del catalogo usano scale visive distinte; gli effetti non cambiano le coordinate scientifiche. La preferenza di movimento ridotto rende la presentazione statica. [Viste immersive](IMMERSIVE.md) descrive tutti i comandi, i limiti e la configurazione del visore.

WebXR richiede un contesto sicuro ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API)). Per un visore in rete usa HTTPS con un certificato attendibile dal dispositivo; un indirizzo LAN `http://...` non basta. Il server di sviluppo può utilizzare certificati esistenti:

```sh
TLS_CERT=/percorso/cert.pem TLS_KEY=/percorso/key.pem npm run dev
```

Le mani sono fornite dal visore, non da una webcam desktop. I test simulati non sostituiscono la verifica del tracciamento e del comfort su un visore fisico.

## Provenienza e limiti

“Tutti i pianeti” indica gli **otto pianeti del Sistema Solare più tutte le righe della tabella NASA `pscomppars` alla data di importazione**. Il conteggio è verificato prima e dopo il download. Candidati non confermati, lune, pianeti nani e oggetti non ancora presenti nell’archivio non sono inclusi. Non è un censimento di pianeti non osservati.

- [DATA_EXOPLANETS.md](DATA_EXOPLANETS.md): snapshot NASA, proprietà, null, aggiornamento e riconoscimenti. Massa da catalogo può essere `Msini` o stimata; temperatura di equilibrio non è temperatura superficiale. Le superfici esoplanetarie sono procedurali e illustrative.
- [TEXTURE_SOURCES.md](TEXTURE_SOURCES.md): mappe NASA, crediti e texture illustrative precedenti Solar System Scope (CC BY 4.0). Le texture sono mappe composte, non immagini live.
- [DATA_SOURCES.md](DATA_SOURCES.md): stelle vicine HYG v4.1 di David Nash, CC BY-SA 4.0, coordinate J2000 e fonti delle schede curate.
- [DATA_CONSTELLATIONS.md](DATA_CONSTELLATIONS.md): catalogo stellare completo e figure delle 88 costellazioni, HYG e Stellarium, CC BY-SA 4.0.

Dimensioni e distanze sullo schermo non sono tutte nella stessa scala. La Via Lattea e la rete cosmica restano ricostruzioni illustrative; le particelle decorative non sono un catalogo osservativo. Non viene calcolata un’effemeride attuale delle orbite.

Per aggiornare l’intero catalogo degli esopianeti:

```sh
python3 scripts/import_exoplanets.py
```

Per rigenerare le stelle vicine:

```sh
python3 scripts/import_nearby_stars.py
```

## Test

```sh
npm test
npm run build
npm run preview -- --port 5174
# In un secondo terminale:
npm run test:browser
```

Serve Chromium di Playwright (`npx playwright install chromium` se assente). `TEST_URL` può indicare un server diverso. Screenshot in `test-results/`. Test: completezza dello snapshot, coordinate, zoom, appartenenza ai sistemi, valori sconosciuti, presa delle mani, raycasting, sessione VR e navigazione desktop/mobile.

La verifica del renderer e dello zoom usa anche `npm run test:engine` con il server di sviluppo attivo su porta 5173 (oppure `ENGINE_TEST_URL`).

La verifica delle costellazioni nel renderer usa `npm run test:constellations` con il server di sviluppo su porta 5173. Include orientamento locale, trascinamento, zoom, distanze ignote e ritorno ai pianeti. `npm run test:constellation-ui` verifica la navigazione desktop/mobile. `npm run test:catalogue-handoff` controlla il passaggio Mappa/Gaia e il ripristino dell’inquadratura.

La verifica del riferimento terrestre e della camera usa **npm run test:earth-reference** sul server di sviluppo. Comprende visibilità, persistenza fra figure, prospettiva dall’origine, transizione animata e ritorno all’orbita. I test astronomici includono il caso di Orione dell’11 dicembre 2026 alle 20:00 CET.

## Satelliti naturali

Il catalogo **Pianeti e satelliti** include 28 satelliti principali di sei pianeti, compresa la Luna terrestre. Le schede mostrano raggio medio, semiasse maggiore e periodo orbitale medio da NASA/JPL. **Satelliti principali** filtra il catalogo per pianeta; **Osserva il sistema di satelliti** inquadra il pianeta con le sue lune. Ogni satellite si può selezionare e osservare da vicino anche in VR. La direzione di ciascuna luna rispetto al pianeta segue l’orologio del dispositivo. La scheda indica distanza tra i centri e istante UTC. Dati e fonti: [DATA_MOONS.md](DATA_MOONS.md).

## Stelle e nebulose NASA

I filtri **Stelle** e **Nebulose** nella finestra **Cerca nei cataloghi** consultano gli archivi NASA HEASARC: 118.218 voci Hipparcos, 9.096 voci stellari Bright Star Catalogue e 485 voci nebulari NGC2000. La corrispondenza fra i cataloghi stellari conserva tutti gli identificatori in 118.356 schede. Sono cataloghi completi nelle rispettive selezioni, non un elenco di tutti gli oggetti astronomici conosciuti.

La ricerca accetta nomi, denominazioni alternative e identificatori di catalogo. **Dati di catalogo** mostra coordinate, magnitudini, classi spettrali, parallassi e incertezze quando disponibili. Le voci HYG corrispondenti ricevono informazioni NASA mantenendo la provenienza delle coordinate. La vista NASA usa direzioni equatoriali su una sfera di riferimento, senza inventare profondità mancanti; le nebulose sono rappresentazioni illustrative dell’estensione angolare. Zoom, immersione e VR sono disponibili.

Fonti, epoche e procedure di aggiornamento: [stelle NASA](DATA_NASA_STARS.md) e [nebulose NASA](DATA_NASA_NEBULAE.md).

Il caricamento di stelle e nebulose usa un Web Worker per lettura, conversione e associazione dei cataloghi. I dati arrivano in piccoli blocchi e il cielo compare progressivamente, mentre pianeti e comandi restano utilizzabili. Cambiare vista interrompe la preparazione della geometria precedente; lo sfondo VR viene preparato solo quando serve. Se i worker non sono disponibili, l’elaborazione viene suddivisa in operazioni che lasciano spazio all’interfaccia.
