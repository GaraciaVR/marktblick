/* Hier kannst du Kurse und Nachrichten ändern.
   kraken    = Kürzel bei Kraken (Kurse in Echtzeit)
   coingecko = nur für Coins, die es bei Kraken nicht gibt (Kurse alle 2 Minuten)
   Aktien    = Token auf die Aktie bei Kraken, Kürzel + kleines x
   auch      = weitere Namen, an denen die Nachrichten den Coin oder die Aktie erkennen
   Keine Passwörter, Wallet-Wörter oder Bestände eintragen. */
var MARKTBLICK = {
  startWaehrung: "eur",
  laufbandTempo: 45,          // Bildpunkte pro Sekunde, kleiner = langsamer
  newsTempo: 14,              // Nachrichten nach oben, Bildpunkte pro Sekunde
// Annahmen der Liquidationskarte: [Hebel, Anteil]
  hebelTag:   [[10, 0.1], [25, 0.35], [50, 0.3], [100, 0.25]],
  hebelMonat: [[5, 0.1], [10, 0.3], [25, 0.3], [50, 0.2], [100, 0.1]],
  nachtVon: 22, nachtBis: 7,  // Startwerte, änderbar in den Einstellungen
  eilWoerter: ["hacks?", "hacker[ns]?", "gehackt", "exploits?", "SEC", "ETFs?", "Zinsentscheid", "Insolvenz"],
  ohneStrich: ["BTC"],        // steht in fast jeder Meldung, deshalb ohne goldenen Strich
  krypto: [
    { kuerzel: "BTC",  name: "Bitcoin",     kraken: "BTC" },
    { kuerzel: "ETH",  name: "Ethereum",    kraken: "ETH", auch: ["Ether"] },
    { kuerzel: "SOL",  name: "Solana",      kraken: "SOL" },
    { kuerzel: "XRP",  name: "XRP",         kraken: "XRP", auch: ["Ripple"] },
    { kuerzel: "XLM",  name: "Stellar",     kraken: "XLM" },
    { kuerzel: "CKB",  name: "Nervos",      coingecko: "nervos-network" },
    { kuerzel: "HYPE", name: "Hyperliquid", kraken: "HYPE" },
    { kuerzel: "ALGO", name: "Algorand",    kraken: "ALGO" },
    { kuerzel: "LINK", name: "Chainlink",   kraken: "LINK" },
    { kuerzel: "ADA",  name: "Cardano",     kraken: "ADA" },
    { kuerzel: "AVAX", name: "Avalanche",   kraken: "AVAX" },
    { kuerzel: "HBAR", name: "Hedera",      kraken: "HBAR" },
    { kuerzel: "POL",  name: "Polygon",     kraken: "POL" },
    { kuerzel: "VET",  name: "VeChain",     coingecko: "vechain" },
    { kuerzel: "SUI",  name: "Sui",         kraken: "SUI" },
    { kuerzel: "VTHO", name: "VeThor",      coingecko: "vethor-token" },
    { kuerzel: "BNB",  name: "BNB",         kraken: "BNB", auch: ["Binance Coin"] },
    { kuerzel: "DOGE", name: "Dogecoin",    kraken: "DOGE" },
    { kuerzel: "Gold", name: "PAX Gold, 1 Unze", kraken: "PAXG", auch: ["Gold", "Goldpreis(?:es)?", "Goldprognose", "Goldkurs"] }
  ],
  aktien: [
    { kuerzel: "AAPL",  name: "Apple",     kraken: "AAPLx" },
    { kuerzel: "MSFT",  name: "Microsoft", kraken: "MSFTx" },
    { kuerzel: "GOOGL", name: "Alphabet",  kraken: "GOOGLx", auch: ["Google"] },
    { kuerzel: "AMZN",  name: "Amazon",    kraken: "AMZNx" },
    { kuerzel: "META",  name: "Meta",      kraken: "METAx" },
    { kuerzel: "NVDA",  name: "Nvidia",    kraken: "NVDAx" },
    { kuerzel: "TSLA",  name: "Tesla",     kraken: "TSLAx" },
    { kuerzel: "SPCX",  name: "SpaceX",    kraken: "SPCXx" },
    { kuerzel: "ANT",   name: "Anthropic", kraken: "ANTx" },
    { kuerzel: "AMD",   name: "AMD",       kraken: "AMDx" },
    { kuerzel: "AVGO",  name: "Broadcom",  kraken: "AVGOx" },
    { kuerzel: "TSM",   name: "TSMC",      kraken: "TSMx" },
    { kuerzel: "ASML",  name: "ASML",      kraken: "ASMLx" },
    { kuerzel: "PLTR",  name: "Palantir",  kraken: "PLTRx" },
    { kuerzel: "NFLX",  name: "Netflix",   kraken: "NFLXx" },
    { kuerzel: "ORCL",  name: "Oracle",    kraken: "ORCLx" }
  ],
  // Quellen der Nachrichten stehen in quellen.json
  nachrichtenAdresse: "https://raw.githubusercontent.com/garaciavr/marktblick/news/news.json"
};
