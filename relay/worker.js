// Fetches public FPL teams and leagues for the planner, because FPL doesn't let other web pages read them.
// Runs on Cloudflare Workers. It holds no keys, stores nothing and can't change anyone's team.
//   GET /?path=entry/123/&path=entry/123/history/   ->   [{...}, {...}]   (a failed one is {"error": 404})
const FPL = "https://fantasy.premierleague.com/api/";
const SITES = [/^https:\/\/lleo18\.github\.io$/, /^http:\/\/localhost(:\d+)?$/];
const ALLOWED = [
  /^entry\/\d{1,9}\/$/,
  /^entry\/\d{1,9}\/(history|transfers)\/$/,
  /^entry\/\d{1,9}\/event\/\d{1,2}\/picks\/$/,
  /^leagues-classic\/\d{1,9}\/standings\/\?page_standings=\d{1,3}$/,
];
const LIVE = [      // these change during matches, so they are kept for 30 seconds instead of 5 minutes
  /^event-status\/$/,
  /^event\/\d{1,2}\/live\/$/,
  /^fixtures\/\?event=\d{1,2}$/,
];
const MOST = 20;      // paths per request; the free plan allows 50 fetches

async function read(path) {
  const keep = LIVE.some(a => a.test(path)) ? 30 : 300;
  try {
    const reply = await fetch(FPL + path, {headers: {"User-Agent": "Mozilla/5.0 (fpl-tool)"}, cf: {cacheTtl: keep, cacheEverything: true}});
    if (!reply.ok) return `{"error":${reply.status}}`;
    const text = await reply.text();
    return /^\s*[[{]/.test(text) ? text : '{"error":502}';
  } catch {
    return '{"error":502}';
  }
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    if (!origin && new URL(request.url).pathname === "/" && !new URL(request.url).search) {      // opened in a browser: a quick check
      const answer = await read("entry/1/");
      return new Response(answer.startsWith('{"error"') ? "The service runs, but FPL didn't answer: " + answer : "It works. FPL answered. Live is included.", {headers: {"Content-Type": "text/plain; charset=utf-8"}});
    }
    if (!SITES.some(site => site.test(origin))) return new Response("Only for the FPL planner", {status: 403});
    const headers = {"Access-Control-Allow-Origin": origin, "Vary": "Origin", "Content-Type": "application/json; charset=utf-8"};
    const paths = new URL(request.url).searchParams.getAll("path");
    if (request.method !== "GET" || !paths.length || paths.length > MOST || !paths.every(p => [...ALLOWED, ...LIVE].some(a => a.test(p))))
      return new Response('{"error":400}', {status: 400, headers});
    return new Response("[" + (await Promise.all(paths.map(read))).join(",") + "]", {headers});
  },
};
