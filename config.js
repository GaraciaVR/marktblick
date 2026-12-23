/* Hier kannst du die Leiste unten und die Nachrichten ändern.
   kraken = Kürzel bei Kraken. Keine Passwörter oder Bestände eintragen. */
var MARKTBLICK = {
  startWaehrung: "eur",
  leiste: [
    { name: "ETH",  kraken: "ETH" },
    { name: "SOL",  kraken: "SOL" },
    { name: "XRP",  kraken: "XRP" },
    { name: "HYPE", kraken: "HYPE" },
    { name: "Gold", kraken: "PAXG" }
  ],
  nachrichten: [
    { name: "BTC-ECHO",    rss: "https://www.btc-echo.de/feed/" },
    { name: "Tagesschau",  rss: "https://www.tagesschau.de/wirtschaft/index~rss2.xml" }
  ],
  nachrichtSekunden: 12
};
