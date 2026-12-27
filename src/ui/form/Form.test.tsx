// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Form from './Form'
import { uhr } from './texte'
import { marathonHeute, tempoZeilen } from '../../lib/leistung'
import { computeAtlCtl, type StravaActivity } from '../../lib/strava'
import { zahl } from '../../lib/einheitText'
import type { BereichProps } from '../shell/types'

const daten = vi.hoisted(() => ({ plan: null as unknown }))
vi.mock('../../hooks/useSyncData', () => ({
  useSyncData: () => ({ data: daten.plan ? { plan: daten.plan, settings: {} } : null, plan: daten.plan, loading: false }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2030, 5, 15, 12), toFake: ['Date'] })
  localStorage.clear()
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); daten.plan = null; vi.useRealTimers() })

const props = (detail?: string, mehr: Record<string, unknown> = {}) => ({
  settings: { maxHr: 190, restHr: 60, raceDate1: '2030-09-01', raceDate2: '2030-10-13', raceType1: 'hm', raceType2: 'marathon', ...mehr },
  activitiesVersion: 0, effectiveVdot: 45, vdotSynchron: true, usingDefaultVdot: false,
  syncedFtp: null, syncedThreshold: null,
  route: { bereich: 'form', detail }, gehe: vi.fn(),
}) as unknown as BereichProps

async function zeige(detail?: string, mehr?: Record<string, unknown>, vdot?: number) {
  const p = props(detail, mehr)
  await act(async () => { root.render(<Form {...p} effectiveVdot={vdot ?? p.effectiveVdot} />) })
  return host.textContent ?? ''
}

const karte = (titel: string) =>
  [...host.querySelectorAll('.mc-karte')].find(k => k.querySelector('h2')?.textContent === titel)?.textContent ?? ''

describe('Form', () => {
  it('erfindet ohne plan.performance weder Richtung noch Spanne', async () => {
    await zeige()
    const k = karte('Leistung')
    expect(k).toContain('Richtung kommt mit dem nächsten Plan-Update')
    expect(k).toContain('Schwelle pro km')
    expect(k).toContain('Nächster Test')
    expect(k).not.toMatch(/Bereich|gehalten|gestiegen|gesunken/)
  })

  it('zeigt Richtung, Spannen, Belege und Aufteilung aus dem Plan', async () => {
    daten.plan = {
      vdot: 45, weeks: [], paces: {},
      performance: {
        anchor: { date: '2030-05-05', source: 'test', vdot: 45 }, threshold_sec: 270, threshold_range_sec: [264, 276],
        marathon_sec: 12600, marathon_range_sec: [12000, 13200], trend: 'gehalten', test_recommended: true,
        next_test: '2030-08-01', evidence: [{ date: '2030-06-01', kind: 'threshold', pace_sec: 275, hr: 150 }],
      },
      load: { ctl: 50, atl: 40, tsb: 10, ctl_run: 30, ctl_other: 20 },
    }
    await zeige()
    const k = karte('Leistung')
    for (const t of ['→ gehalten', '4:30', 'Bereich 4:24 bis 4:36', '3:30', 'Bereich 3:20 bis 3:40', 'Schwellenblöcke', 'bei Puls 150', 'Ein Test wird empfohlen']) {
      expect(k).toContain(t)
    }
    const b = karte('Belastung')
    for (const t of ['50Belastung', '40Ermüdung', '+10,0', 'Laufen 30', 'Wandern, Rad, Ski 20']) expect(b).toContain(t)
    expect(b).not.toContain('Fitness')
  })

  it('schmal: je Segment nur die eigenen Karten', async () => {
    let t = await zeige('tempo')
    expect(t).toContain('Deine Tempi')
    expect(t).toContain('Pulszonen')
    expect(karte('Leistung')).toBe('')
    t = await zeige('prognose')
    expect(karte('Marathon')).toContain('Ziel')
    expect(karte('Marathon')).toContain('heutiger Stand')
    expect(t).not.toContain('Deine Tempi')
  })

  it('vergangenes Rennen: kein Urteil und keine Prognose, am Renntag noch nicht vorbei', async () => {
    await zeige('prognose', { preRaceEnabled: true, raceDate1: '2030-06-14', raceDate2: '2030-06-15' })
    const vorbei = karte('Halbmarathon')
    expect(vorbei).toContain('Dieses Rennen ist vorbei')
    expect(vorbei).not.toMatch(/Prognose|VDOT|Wochen|Realistisch|Unrealistisch|ambitioniert/i)
    expect(karte('Marathon')).toContain('heutiger Stand')
    expect(karte('Marathon')).not.toContain('vorbei')
  })

  it('Machbarkeit mit Dezimalkomma und Erklärung der Markierungen', async () => {
    await zeige('prognose', undefined, 30)
    const k = karte('Marathon')
    expect(k).toMatch(/\+\d+,\d VDOT/)
    expect(k).not.toMatch(/\d\.\d VDOT/)
    expect(k).toContain('Blau zeigt den Bereich, Weiß den heutigen Stand, Orange das Ziel')
  })

  it('nennt Korrekturen, die der Desktop noch nicht eingerechnet hat', async () => {
    daten.plan = { vdot: 45, weeks: [], paces: {}, performance: {
      anchor: null, threshold_sec: 270, threshold_range_sec: null, marathon_sec: null, marathon_range_sec: null, trend: 'gehalten',
      test_recommended: false, next_test: null, evidence: [] } }
    await zeige()
    expect(karte('Leistung')).not.toContain('Korrekturen')
    const { queueRunLabel } = await import('../../lib/runLabels')
    await act(async () => { queueRunLabel(1, 'locker') })
    expect(karte('Leistung')).toContain('Korrekturen sind hier noch nicht eingerechnet')
  })
  it('erklärt VDOT beim ersten Auftreten in Leistung', async () => {
    await zeige()
    expect(karte('Leistung')).toContain('Formwert VDOT 45')
  })

  it('Leistung, Tempi und heutiger Stand nutzen den VDOT des Ankers', async () => {
    daten.plan = { vdot: 45, weeks: [], paces: {}, performance: { anchor: { date: '2030-05-05', source: 'test', vdot: 45 }, threshold_sec: 270 } }
    await zeige(undefined, undefined, 40)
    expect(karte('Leistung')).toContain('VDOT 45')
    expect(karte('Leistung')).toContain(uhr(marathonHeute(45)!, false))
    await zeige('tempo', undefined, 40)
    expect(karte('Deine Tempi')).toContain('VDOT 45')
    expect(karte('Deine Tempi')).toContain(tempoZeilen(45)[2].wert)
    await zeige('prognose', undefined, 40)
    const mehr = [...host.querySelectorAll<HTMLButtonElement>('.mc-karte button.mc-link')].find(b => b.closest('.mc-karte')?.querySelector('h2')?.textContent === 'Marathon')!
    await act(async () => { mehr.click() })
    expect(karte('Marathon')).toContain('VDOT heute 45')
    expect(karte('Marathon')).toContain(uhr(marathonHeute(45)!))
  })

  describe('Prognose zum Renntag aus dem Plan', () => {
    const perf = (mehr = {}) => ({
      anchor: { date: '2030-05-05', source: 'test', vdot: 45, reliable: true }, threshold_sec: 270,
      marathon_sec: 12661, marathon_range_sec: [12000, 13200], marathon_date: '2030-10-13', marathon_name: 'Musterlauf', trend: 'gehalten', ...mehr,
    })
    const mitPlan = async (mehr = {}, detail?: string, props = {}) => {
      daten.plan = { vdot: 45, weeks: [], paces: {}, performance: perf(mehr) }
      await zeige(detail, props)
    }

    it('Leistung nennt Renntag, Rennen und Datum', async () => {
      await mitPlan()
      const k = karte('Leistung')
      for (const t of ['3:31Marathon am Renntag', 'Bereich 3:20 bis 3:40', 'Musterlauf', '13. Oktober 2030']) expect(k).toContain(t)
      expect(k).not.toMatch(/Marathon heute|unsicher/)
    })
    it('Karte zum selben Rennen zeigt dieselbe Prognose und Spanne', async () => {
      await mitPlan({}, 'prognose')
      const k = karte('Marathon')
      for (const t of ['Prognose zum Renntag: 3:31:01', '3:20', '3:40', 'heutiger Stand']) expect(k).toContain(t)
      expect(k).not.toMatch(/mäßig sicher|noch unsicher|recht sicher/)
      expect(host.querySelector('.mc-prognose')!.getAttribute('aria-label')).toContain('Bereich 3:20:00 bis 3:40:00')
    })
    it('ohne Spanne im Plan: kein Bereich, keine fremde Spanne', async () => {
      await mitPlan({ marathon_range_sec: null }, 'prognose')
      expect(karte('Marathon')).toContain('Prognose zum Renntag: 3:31:01')
      expect(host.querySelector('.mc-prognose')).toBeNull()
    })
    it('anderes Datum im Profil: die Karte rechnet selbst', async () => {
      await mitPlan({}, 'prognose', { raceDate2: '2030-10-20' })
      expect(karte('Marathon')).toContain('Prognose zum Renntag')
      expect(karte('Marathon')).not.toContain('3:31:01')
    })
    it('Halbmarathon am selben Tag bekommt nicht die Marathonzeit', async () => {
      await mitPlan({}, 'prognose', { preRaceEnabled: true, raceDate1: '2030-10-13' })
      expect(karte('Halbmarathon')).not.toContain('3:31:01')
    })
    it('nach dem Rennen gilt wieder der eigene heutige Wert', async () => {
      await mitPlan({ marathon_date: '2030-06-14' })
      const k = karte('Leistung')
      expect(k).toContain(`${uhr(marathonHeute(45)!, false)}Marathon heute`)
      expect(k).not.toMatch(/Renntag|Musterlauf|3:20/)
    })
    it('Plan ohne künftigen Marathon: Planwert für heute', async () => {
      await mitPlan({ marathon_date: null, marathon_name: null })
      expect(karte('Leistung')).toContain('3:31Marathon heute')
    })
    it('kennzeichnet einen unsicheren Test', async () => {
      await mitPlan({ anchor: { date: '2030-05-05', source: 'test', vdot: 45, reliable: false } })
      expect(karte('Leistung')).toContain('Test vom 5. Mai (unsicher, Formwert VDOT 45)')
      expect(karte('Leistung')).toContain('Teststrecke wurde nicht erkannt')
    })
  })

  describe('eine Belastungszahl je Karte', () => {
    // Ein Lauf je Tag über zehn Wochen: der Gerätewert kommt aus derselben Rechnung wie in der App.
    const acts = Array.from({ length: 70 }, (_, i) => {
      const tag = new Date(Date.UTC(2030, 3, 7 + i, 8)).toISOString()
      return { id: i + 1, name: 'Lauf', type: 'Run', sport_type: 'Run', start_date: tag, start_date_local: tag, distance: 10000, moving_time: 3000, total_elevation_gain: 0 }
    }) as StravaActivity[]
    const mitPlan = async (faktor: number, generatedAt: string) => {
      localStorage.setItem('strava_activities', JSON.stringify(acts))
      const ctl = Math.round(computeAtlCtl(acts).ctl * faktor * 10) / 10
      daten.plan = { vdot: 45, weeks: [], paces: {}, generatedAt, load: { ctl, atl: ctl, tsb: 0 } }
      await zeige()
      return { ctl, geraet: computeAtlCtl(acts).ctl }
    }
    const verlauf = () => karte('Belastung seit April')

    it('Plan von heute: die Kurve endet auf dem Planwert', async () => {
      const { ctl } = await mitPlan(1.1, new Date(2030, 5, 15, 7).toISOString())
      expect(verlauf()).toContain(`Heute: Belastung ${zahl(ctl)}`)
    })
    it('älterer Plan: der Gerätewert ist als solcher beschriftet', async () => {
      const { geraet } = await mitPlan(1.1, new Date(2030, 5, 10, 7).toISOString())
      expect(verlauf()).toContain(`Heute, auf diesem Gerät: Belastung ${zahl(geraet)}`)
      expect(verlauf()).toContain('kann leicht abweichen')
    })
    it('deutliche Abweichung: keine Kurve, nur ein Satz', async () => {
      await mitPlan(1.5, new Date(2030, 5, 15, 7).toISOString())
      const k = karte('Belastung seit April')
      expect(k).toContain('weicht deutlich vom Wert aus dem Plan ab')
      expect(k).not.toContain('Heute: Belastung')
    })
  })
})

