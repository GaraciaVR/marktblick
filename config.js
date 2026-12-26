/* Hier kannst du Kurse und Nachrichten ändern.
   kraken    = Kürzel bei Kraken (Kurse in Echtzeit)
   coingecko = nur für Coins, die es bei Kraken nicht gibt (Kurse alle 2 Minuten)
   Aktien    = Token auf die Aktie bei Kraken, Kürzel + kleines x
   Keine Passwörter, Wallet-Wörter oder Bestände eintragen. */
var MARKTBLICK = {
  startWaehrung: "eur",
  laufbandTempo: 45,          // Bildpunkte pro Sekunde, kleiner = langsamer
  krypto: [
    { kuerzel: "BTC",  name: "Bitcoin",     kraken: "BTC" },
    { kuerzel: "ETH",  name: "Ethereum",    kraken: "ETH" },
    { kuerzel: "SOL",  name: "Solana",      kraken: "SOL" },
    { kuerzel: "XRP",  name: "XRP",         kraken: "XRP" },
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
    { kuerzel: "BNB",  name: "BNB",         kraken: "BNB" },
    { kuerzel: "DOGE", name: "Dogecoin",    kraken: "DOGE" },
    { kuerzel: "Gold", name: "PAX Gold, 1 Unze", kraken: "PAXG" }
  ],
  aktien: [
    { kuerzel: "AAPL",  name: "Apple",     kraken: "AAPLx" },
    { kuerzel: "MSFT",  name: "Microsoft", kraken: "MSFTx" },
    { kuerzel: "GOOGL", name: "Alphabet",  kraken: "GOOGLx" },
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
  nachrichten: [
    { name: "BTC-ECHO",    rss: "https://www.btc-echo.de/feed/" },
    { name: "Tagesschau",  rss: "https://www.tagesschau.de/wirtschaft/index~rss2.xml" }
  ]
};
