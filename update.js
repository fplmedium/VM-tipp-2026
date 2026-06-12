// VM-tipp 2026 – henter mål / assist / kort fra API-Football og oppdaterer data.json.
// Kjøres automatisk av GitHub Actions. Krever miljøvariabelen API_FOOTBALL_KEY.
// Rører ALDRI "results" (Giganten + lagøvelser) eller "people" – kun spillertallene.

const fs = require("fs");

const KEY    = process.env.API_FOOTBALL_KEY;
const HOST   = "https://v3.football.api-sports.io";
const LEAGUE = 1;      // FIFA World Cup
const SEASON = 2026;

// Spillerne vi følger, og hvordan de kjennes igjen i API-et:
// en bit av etternavnet + nasjonalitet (for å skille navnetvillinger,
// f.eks. Enzo Fernández/ARG vs Bruno Fernandes/POR, og de to Álvarez-ene).
const TRACK = {
  "Mbappé":          {needle:"mbappe",    nat:"france"},
  "Kane":            {needle:"kane",      nat:"england"},
  "Julián Alvarez":  {needle:"alvarez",   nat:"argentina"},
  "Haaland":         {needle:"haaland",   nat:"norway"},
  "Dembélé":         {needle:"dembele",   nat:"france"},
  "Oyarzabal":       {needle:"oyarzabal", nat:"spain"},
  "Olise":           {needle:"olise",     nat:"france"},
  "Bruno Fernandes": {needle:"fernandes", nat:"portugal"},
  "Yamal":           {needle:"yamal",     nat:"spain"},
  "Bruno Guimarães": {needle:"guimaraes", nat:"brazil"},
  "Enzo Fernández":  {needle:"fernandez", nat:"argentina"},
  "Romero":          {needle:"romero",    nat:"argentina"},
  "Gabriel":         {needle:"magalhaes", nat:"brazil"},
  "Casemiro":        {needle:"casemiro",  nat:"brazil"},
  "Edson Álvarez":   {needle:"alvarez",   nat:"mexico"},
  "Caicedo":         {needle:"caicedo",   nat:"ecuador"}
  // Messi og Bellingham er kun Giganten-svar (pris) – ingen live-tall trengs.
};

const norm = s => (s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

async function api(path){
  const res = await fetch(`${HOST}${path}`, {headers:{"x-apisports-key":KEY}});
  if(!res.ok) throw new Error(path + " → HTTP " + res.status);
  const json = await res.json();
  if(json.errors && Object.keys(json.errors).length) throw new Error(path + " → " + JSON.stringify(json.errors));
  return json.response || [];
}
function matchKey(row){
  const name = norm(`${row.player?.name} ${row.player?.lastname} ${row.player?.firstname}`);
  const nat  = norm(row.player?.nationality);
  for(const key in TRACK){ const t = TRACK[key];
    if(name.includes(t.needle) && nat === t.nat) return key; }
  return null;
}
const statSum = (row, pick) => (row.statistics||[]).reduce((sum,s)=> sum + (pick(s)||0), 0);

(async () => {
  if(!KEY){ console.error("Mangler API_FOOTBALL_KEY"); process.exit(1); }

  const data = JSON.parse(fs.readFileSync("data.json","utf8"));
  const players = data.players || {};
  let anyOk = false;

  const jobs = [
    {path:`/players/topscorers?league=${LEAGUE}&season=${SEASON}`,    field:"goals",   pick:s=>s.goals?.total},
    {path:`/players/topassists?league=${LEAGUE}&season=${SEASON}`,    field:"assists", pick:s=>s.goals?.assists},
    {path:`/players/topyellowcards?league=${LEAGUE}&season=${SEASON}`,field:"yel",     pick:s=>s.cards?.yellow},
    {path:`/players/topredcards?league=${LEAGUE}&season=${SEASON}`,   field:"red",     pick:s=>s.cards?.red}
  ];

  for(const job of jobs){
    try{
      const rows = await api(job.path);
      rows.forEach(row=>{ const key = matchKey(row);
        if(key && players[key]) players[key][job.field] = statSum(row, job.pick); });
      anyOk = true;
      console.log(`OK ${job.field}: ${rows.length} rader`);
    }catch(e){
      // Ved feil (f.eks. rate-limit): behold forrige tall, ikke nullstill.
      console.error(`Hoppet over ${job.field}: ${e.message}`);
    }
  }

  if(!anyOk){ console.error("Ingen endepunkter svarte – data.json uendret."); process.exit(0); }

  data.players = players;
  data.meta = data.meta || {};
  data.meta.updated = new Date().toLocaleString("nb-NO",
    {timeZone:"Europe/Oslo", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit"});
  fs.writeFileSync("data.json", JSON.stringify(data, null, 2) + "\n");
  console.log("data.json oppdatert:", data.meta.updated);
})();
