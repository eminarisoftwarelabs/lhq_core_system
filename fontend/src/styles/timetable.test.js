import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'
import { THEMES, contrastRatio, flattenOver, parseCss, resolveRootVars, resolveValue, toRgb } from '../test-utils/cssCascade'

/* Gate for the Feature 2 timetable styles: every status tint stays
 * readable in every theme, the week is seven columns, and the new rules
 * only read colors from tokens. */

const css = readFileSync(join(cwd(), 'src/index.css'), 'utf8')
const rules = parseCss(css)

const THEME_CASES = [
  ['light', THEMES.light],
  ['dark (toggle)', THEMES.darkExplicit],
  ['dark (system)', THEMES.darkSystem],
]

const TONES = ['scheduled', 'unlogged', 'held', 'not-held', 'missed', 'cancelled', 'moved']
// A move or cancel request's status pill, and the tone token it borrows.
const REQUEST_TONES = { pending: 'unlogged', approved: 'held', rejected: 'not-held', withdrawn: 'cancelled' }

function decl(selector, prop) {
  return rules
    .filter((rule) => rule.selector === selector && !rule.media)
    .flatMap((rule) => rule.decls.filter((d) => d.prop === prop))
    .at(-1)?.value
}

// `color-mix(in srgb, var(--tone) N%, var(--bg-surface))` -> N
function mixPercent(selector) {
  const value = decl(selector, 'background')
  const match = /color-mix\(in srgb, var\(--tone\) (\d+)%, var\(--bg-surface\)\)/.exec(value ?? '')
  expect(match, `${selector} background should tint --tone into --bg-surface, got ${value}`).not.toBeNull()
  return Number(match[1])
}

function mix(color, percent, base) {
  const a = toRgb(color)
  const b = toRgb(base)
  const p = percent / 100
  const channel = (i) => Math.round(a[i] * p + b[i] * (1 - p))
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`
}

function token(name, theme) {
  const vars = resolveRootVars(rules, theme)
  const value = resolveValue(`var(${name})`, vars)
  // Translucent tokens (free time) are painted over the surface.
  return flattenOver(value, resolveValue('var(--bg-surface)', vars))
}

describe('timetable: status tints are readable in every theme', () => {
  const surfaces = [
    ['session block', '.tt-session'],
    ['status pill', '.status-pill'],
  ]

  for (const [name, theme] of THEME_CASES) {
    for (const [label, selector] of surfaces) {
      for (const tone of TONES) {
        it(`${label} (${tone}) in ${name}`, () => {
          const paint = mix(token(`--status-${tone}`, theme), mixPercent(selector), token('--bg-surface', theme))
          expect(contrastRatio(token('--text-primary', theme), paint)).toBeGreaterThanOrEqual(4.5)
          // The block's secondary line (student, time) too.
          expect(contrastRatio(token('--text-secondary', theme), paint)).toBeGreaterThanOrEqual(4.5)
        })
      }
    }

    it(`every status has its own token in ${name}`, () => {
      const vars = resolveRootVars(rules, theme)
      for (const tone of TONES) expect(vars[`--status-${tone}`], tone).toBeDefined()
      expect(vars['--free-time-bg']).toBeDefined()
    })
  }
})

describe('timetable: layout', () => {
  it('lays the week out as seven day columns after the hour gutter', () => {
    expect(decl('.tt-grid', 'grid-template-columns')).toBe('52px repeat(7, minmax(0, 1fr))')
  })

  it('maps every status tone to its token on blocks and pills', () => {
    for (const tone of TONES) {
      const block = rules.find((r) => r.selector.split(',').map((s) => s.trim()).includes(`.tt-session--${tone}`))
      expect(block?.decls.find((d) => d.prop === '--tone')?.value, tone).toBe(`var(--status-${tone})`)
      expect(decl(`.status-pill--${tone}`, '--tone')).toBe(`var(--status-${tone})`)
    }
  })
})

describe('timetable: request status pills', () => {
  it('borrow the contrast-checked status tones', () => {
    for (const [name, tone] of Object.entries(REQUEST_TONES)) {
      expect(decl(`.status-pill--${name}`, '--tone'), name).toBe(`var(--status-${tone})`)
    }
  })
})

describe('timetable: no hardcoded colors in the new rules', () => {
  const PREFIXES = [
    '.tt-',
    '.status-pill',
    '.session-',
    '.ss-',
    '.tutor-hours',
    '.topic-checklist',
    '.conflict-notice',
    '.history-list',
    '.countdown',
    '.time-compare',
    '.month-nav',
    '.move-picker',
    '.request-detail',
  ]
  const COLOR_PROPS = /^(color|background|background-color|border|border-color|border-left|border-left-color|text-decoration-color|box-shadow|outline|--tone)$/

  it('only reads colors from tokens', () => {
    const offenders = rules
      .filter((rule) => PREFIXES.some((p) => rule.selector.includes(p)))
      .flatMap((rule) => rule.decls.filter((d) => COLOR_PROPS.test(d.prop)).map((d) => `${rule.selector} { ${d.prop}: ${d.value} }`))
      .filter((line) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(line))
    expect(offenders).toEqual([])
  })
})

describe('timetable: unlogged sessions stand out', () => {
  const washOf = (selector) => Number(/var\(--tone\) (\d+)%/.exec(decl(selector, 'background') ?? '')?.[1])

  it('has a stronger wash than other blocks and a full border, and the legend matches', () => {
    expect(washOf('.tt-session--unlogged')).toBeGreaterThanOrEqual(20)
    expect(washOf('.tt-session--unlogged')).toBeGreaterThan(mixPercent('.tt-session'))
    expect(decl('.tt-session--unlogged', 'border')).toBe('1px solid var(--tone)')
    expect(decl('.tt-legend__swatch--unlogged', 'background')).toBe(decl('.tt-session--unlogged', 'background'))
    expect(decl('.tt-legend__swatch--unlogged', 'border')).toBe('1px solid var(--tone)')
  })

  for (const [name, theme] of THEME_CASES) {
    it(`keeps every line of an unlogged block readable in ${name}`, () => {
      const paint = mix(token('--status-unlogged', theme), washOf('.tt-session--unlogged'), token('--bg-surface', theme))
      expect(decl('.tt-session--unlogged .tt-session__meta', 'color')).toBe('var(--text-primary)')
      expect(decl('.tt-session--unlogged .tt-session__time', 'color')).toBe('var(--text-primary)')
      expect(contrastRatio(token('--text-primary', theme), paint)).toBeGreaterThanOrEqual(4.5)
      // The badge draws its label on the surface, not on the amber.
      expect(decl('.tt-session__badge', 'color')).toBe('var(--text-primary)')
      expect(decl('.tt-session__badge', 'background')).toBe('var(--bg-surface)')
    })

    it(`keeps the unlogged and missed toolbar buttons readable in ${name}`, () => {
      const toggle = '.tt-controls .tt-alert__toggle'
      expect(decl(toggle, 'color')).toBe('var(--text-primary)')
      for (const tone of ['unlogged', 'missed']) {
        // Hover is the strongest wash.
        const paint = mix(token(`--status-${tone}`, theme), washOf(`${toggle}:hover`), token('--bg-surface', theme))
        expect(contrastRatio(token('--text-primary', theme), paint), tone).toBeGreaterThanOrEqual(4.5)
      }
      // "Closes soon" in the list.
      expect(contrastRatio(token('--warning', theme), token('--bg-surface', theme))).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe('timetable: view options', () => {
  const phone = (selector, prop) =>
    rules
      .filter((r) => r.selector === selector && r.media?.includes('767px'))
      .flatMap((r) => r.decls.filter((d) => d.prop === prop))
      .at(-1)?.value

  it('gives Day view one wide column, on any width', () => {
    expect(decl('.tt-grid.tt-grid--day', 'grid-template-columns')).toBe('52px minmax(0, 1fr)')
  })

  it('shows the controls inline on a wide screen and behind one button on a phone', () => {
    expect(decl('.tt-view .tt-view__toggle', 'display')).toBe('none')
    expect(decl('.tt-view__panel', 'display')).toBe('flex')
    expect(phone('.tt-view .tt-view__toggle', 'display')).toBe('inline-flex')
    expect(phone('.tt-view__panel', 'display')).toBe('none')
    expect(phone('.tt-view__panel.tt-view__panel--open', 'display')).toBe('flex')
  })

  it('keeps the toolbar buttons one height, centred', () => {
    expect(decl('.tt-toolbar__actions', 'align-items')).toBe('center')
    for (const selector of ['.tt-controls .tt-toolbar__actions .button', '.tt-controls .tt-alert__toggle']) {
      expect(decl(selector, 'height'), selector).toBe('40px')
    }
  })

  it('keeps the request buttons on the right of the second row, with no row when empty', () => {
    expect(decl('.tt-controls .tt-toolbar__actions', 'margin-left')).toBe('auto')
    expect(decl('.tt-controls:has(> .tt-toolbar__actions:only-child:empty)', 'display')).toBe('none')
  })

  it('lets the filters narrow so the request buttons stay on their row', () => {
    // Sidebar open on a laptop: about 920px of page. Filters at their
    // smallest basis plus the three buttons (about 415px) must fit.
    const basis = Number(/^1 1 (\d+)px$/.exec(decl('.tt-filters', 'flex'))?.[1])
    expect(basis + 415 + 12).toBeLessThanOrEqual(860)
    expect(decl('.tt-filters select', 'min-width')).toBe('0')
    expect(decl('.tt-filters select', 'max-width')).toBe('170px')
  })

  it('wraps a long date on a phone and keeps a short day block to one line', () => {
    expect(phone('.tt-weekbar__range', 'white-space')).toBe('normal')
    expect(decl('.tt-grid--day .tt-session--compact .tt-session__content', 'flex-wrap')).toBe('nowrap')
  })

  it('marks a cut lesson with a dashed edge in its own tone', () => {
    expect(decl('.tt-session.tt-session--cut-before', 'border-top')).toBe('2px dashed var(--tone)')
    expect(decl('.tt-session.tt-session--cut-after', 'border-bottom')).toBe('2px dashed var(--tone)')
  })
})
