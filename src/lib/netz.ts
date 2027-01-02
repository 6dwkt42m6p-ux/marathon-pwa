// Inhalt: fetch mit Zeitgrenze; ohne sie wartet ein Abruf bei schlechtem Netz unbegrenzt.
// Einstieg: fetchMitFrist(url, init, ms) — genutzt von githubSync und strava/.
// Regeln: importiert nichts.

export async function fetchMitFrist(url: string, init: RequestInit, ms: number): Promise<Response> {
  if (typeof AbortSignal.timeout === 'function') {
    return fetch(url, { ...init, signal: AbortSignal.timeout(ms) })
  }
  // T-335: iOS < 16. Der Timer deckt auch das Lesen des Bodys ab und endet erst danach.
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  const done = () => clearTimeout(timer)
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: ctl.signal })
  } catch (e) {
    done()
    throw e
  }
  if (!res.ok) done()  // Fehlerantworten werden nicht gelesen
  else {
    const json = res.json.bind(res)
    res.json = () => json().finally(done)
  }
  return res
}
