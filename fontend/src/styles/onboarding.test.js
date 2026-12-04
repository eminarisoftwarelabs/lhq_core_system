import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'
import { THEMES, contrastRatio, flattenOver, parseCss, resolveRootVars, resolveValue } from '../test-utils/cssCascade'

/* Gate for Feature 3: the public checklist and the tuition card views read
 * colours only from tokens, stay readable in every theme, and fit a phone. */

const css = readFileSync(join(cwd(), 'src/index.css'), 'utf8')
const rules = parseCss(css)

const THEME_CASES = [
  ['light', THEMES.light],
  ['dark (toggle)', THEMES.darkExplicit],
  ['dark (system)', THEMES.darkSystem],
]

function decl(selector, prop, media = null) {
  return rules
    .filter((rule) => rule.selector === selector && (media ? rule.media?.includes(media) : !rule.media))
    .flatMap((rule) => rule.decls.filter((d) => d.prop === prop))
    .at(-1)?.value
}

function token(name, theme) {
  const vars = resolveRootVars(rules, theme)
  return flattenOver(resolveValue(`var(${name})`, vars), resolveValue('var(--bg-surface)', vars))
}

describe('onboarding: colours come from tokens', () => {
  const PREFIXES = ['.checklist-', '.choice-', '.topic-', '.cover-', '.day-', '.card-', '.nav-heading', '.status-pill--card']
  const COLOR_PROPS = /^(color|background|background-color|border|border-color|border-top|border-bottom|border-left|box-shadow|outline|--tone)$/

  it('has no hardcoded colours', () => {
    const offenders = rules
      .filter((rule) => PREFIXES.some((p) => rule.selector.includes(p)))
      .flatMap((rule) => rule.decls.filter((d) => COLOR_PROPS.test(d.prop)).map((d) => `${rule.selector} { ${d.prop}: ${d.value} }`))
      .filter((line) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(line))
    expect(offenders).toEqual([])
  })

  it('stars required choice fields like required inputs', () => {
    expect(decl('.checklist-page .field--required .field__label::after', 'content')).toBe("' *'")
  })

  it('paints Send on WhatsApp with the contrast-checked WhatsApp tokens', () => {
    expect(decl('.button.checklist-share__whatsapp', 'background')).toBe('var(--whatsapp-bg)')
    expect(decl('.button.checklist-share__whatsapp', 'color')).toBe('var(--whatsapp-fg)')
  })

  it('gives a New card the contrast-checked scheduled tone', () => {
    expect(decl('.status-pill--card-new', '--tone')).toBe('var(--status-scheduled)')
  })
})

describe('onboarding: readable in every theme', () => {
  for (const [name, theme] of THEME_CASES) {
    it(`header, chosen day and secondary text in ${name}`, () => {
      expect(contrastRatio(token('--header-fg', theme), token('--header-bg', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(token('--selected-fg', theme), token('--selected-bg', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(token('--text-secondary', theme), token('--bg-surface', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(token('--text-primary', theme), token('--bg-field', theme))).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe("parents' form palette is readable in every theme", () => {
  // [label, foreground, background, minimum]: text needs 4.5:1, borders and
  // the chosen-box outline (non-text UI) need 3:1.
  const PAIRS = [
    ['ink on paper', '--form-ink', '--form-paper', 4.5],
    ['ink in a field', '--form-ink', '--form-field', 4.5],
    ['soft ink on paper (leads, hints, placeholders)', '--form-ink-soft', '--form-paper', 4.5],
    ['soft ink in a field', '--form-ink-soft', '--form-field', 4.5],
    ['soft ink on a hovered row', '--form-ink-soft', '--form-wash', 4.5],
    ['chosen option', '--form-accent-fg', '--form-accent', 4.5],
    ['chosen option hover', '--form-accent-fg', '--form-accent-hover', 4.5],
    ['Edit link and chosen sheet option', '--form-accent', '--form-field', 4.5],
    ['Edit link on paper', '--form-accent', '--form-paper', 4.5],
    ['ink on a pressed shortcut', '--form-ink', '--form-accent-tint', 4.5],
    ['error text on paper', '--form-danger', '--form-paper', 4.5],
    ['field border on a field', '--form-field-line', '--form-field', 3],
    ['field border on paper', '--form-field-line', '--form-paper', 3],
  ]
  for (const [name, theme] of THEME_CASES) {
    it.each(PAIRS)(`%s in ${name}`, (_label, fg, bg, min) => {
      expect(contrastRatio(token(fg, theme), token(bg, theme))).toBeGreaterThanOrEqual(min)
    })
  }

  it('sets the form in its own serif and sans, from tokens', () => {
    expect(decl('.checklist-page', 'font-family')).toBe('var(--font-form-body)')
    for (const heading of ['h1', 'h2', 'h3']) {
      expect(decl(`.checklist-page ${heading}`, 'font-family')).toBe('var(--font-form-display)')
    }
  })
})

describe('onboarding: fits a phone', () => {
  it('uses full-width fields at 16px so phones do not zoom in', () => {
    expect(decl('.checklist-page input,\n.checklist-page textarea', 'font-size') ?? decl('.checklist-page input', 'font-size')).toBe('16px')
    expect(decl('.checklist-main', 'grid-template-columns')).toBe('minmax(0, 1fr)')
  })

  it('stacks two-column rows on a narrow phone, keeping the three cover choices side by side', () => {
    expect(decl('.checklist-grid', 'grid-template-columns', '480px')).toBe('minmax(0, 1fr)')
    expect(decl('.checklist-cover__options', 'grid-template-columns')).toBe('repeat(3, minmax(0, 1fr))')
  })

  it('makes every tap target at least 48px tall', () => {
    for (const selector of [
      '.checklist-page button.day-button',
      '.checklist-page button.topic-row',
      '.checklist-page button.choice-field,\nbutton.choice-field',
      '.checklist-page button.checklist-cover__option',
      '.checklist-page button.checklist-cover-all__button',
      '.checklist-page button.checklist-bracket',
      '.checklist-page button.checklist-actions__next',
      '.checklist-page button.checklist-actions__back',
    ]) {
      const value = decl(selector, 'min-height') ?? rules.find((r) => r.selector.startsWith(selector.split(',')[0]))?.decls.find((d) => d.prop === 'min-height')?.value
      expect(parseInt(value, 10), selector).toBeGreaterThanOrEqual(48)
    }
  })
})
