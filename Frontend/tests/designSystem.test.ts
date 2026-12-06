import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_ROOT = path.resolve(import.meta.dirname, '..');
const cssText = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'index.css'), 'utf8');
const modalText = fs.readFileSync(
  path.join(FRONTEND_ROOT, 'src', 'components', 'ui', 'Modal.tsx'),
  'utf8'
);

function parseCssVars(blockSelector: string): Record<string, string> {
  const escaped = blockSelector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = cssText.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`));
  assert.ok(match, `Expected CSS block for ${blockSelector}`);
  const vars: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const m = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/i);
    if (m) {
      vars[m[1]] = m[2].trim();
    }
  }
  return vars;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  assert.equal(clean.length, 6, `Expected 6-digit hex color, got: ${hex}`);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexToRgb(hexA));
  const l2 = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('CSS tokens resolve the --text-body collision and define 16px body size', () => {
  const light = parseCssVars(':root');
  const dark = parseCssVars('.theme-dark');

  assert.equal(light['--text-body'], undefined, 'Legacy colliding --text-body token must not exist in :root');
  assert.equal(dark['--text-body'], undefined, 'Legacy colliding --text-body token must not exist in .theme-dark');
  assert.equal(light['--font-size-body'], '1rem');
  assert.match(cssText, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('Light theme color tokens meet WCAG AA contrast (4.5:1 text, 3:1 control boundaries)', () => {
  const light = parseCssVars(':root');

  const textPairs: [string, string, string][] = [
    ['heading on base', light['--text-heading'], light['--surface-base']],
    ['body on base', light['--text-body-color'], light['--surface-base']],
    ['muted on base', light['--text-muted'], light['--surface-base']],
    ['muted on elevated', light['--text-muted'], light['--surface-elevated']],
    ['muted on subtle', light['--text-muted'], light['--surface-subtle']],
    ['white on primary button', '#FFFFFF', light['--accent-primary']],
    ['accent text on base', light['--accent-primary-text'], light['--surface-base']],
    ['accent text on soft', light['--accent-primary-text'], light['--accent-primary-soft']],
    ['success text on soft', light['--status-success-text'], light['--status-success-soft']],
    ['warning text on soft', light['--status-warning-text'], light['--status-warning-soft']],
    ['danger text on soft', light['--status-danger-text'], light['--status-danger-soft']],
    ['white on danger button', '#FFFFFF', light['--status-danger']],
    ['white on success button', '#FFFFFF', light['--status-success']]
  ];

  for (const [label, fg, bg] of textPairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `Light theme "${label}" contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
  }

  const borderContrast = contrastRatio(light['--border-strong'], light['--surface-base']);
  assert.ok(
    borderContrast >= 3.0,
    `Light theme --border-strong contrast ${borderContrast.toFixed(2)}:1 is below 3.0:1`
  );
});

test('Dark theme color tokens meet WCAG AA contrast (4.5:1 text, 3:1 control boundaries)', () => {
  const dark = parseCssVars('.theme-dark');

  const textPairs: [string, string, string][] = [
    ['heading on base', dark['--text-heading'], dark['--surface-base']],
    ['body on base', dark['--text-body-color'], dark['--surface-base']],
    ['muted on base', dark['--text-muted'], dark['--surface-base']],
    ['muted on elevated', dark['--text-muted'], dark['--surface-elevated']],
    ['muted on subtle', dark['--text-muted'], dark['--surface-subtle']],
    ['white on primary button', '#FFFFFF', dark['--accent-primary']],
    ['accent text on base', dark['--accent-primary-text'], dark['--surface-base']],
    ['accent text on soft', dark['--accent-primary-text'], dark['--accent-primary-soft']],
    ['success text on soft', dark['--status-success-text'], dark['--status-success-soft']],
    ['warning text on soft', dark['--status-warning-text'], dark['--status-warning-soft']],
    ['danger text on soft', dark['--status-danger-text'], dark['--status-danger-soft']],
    ['white on danger button', '#FFFFFF', dark['--status-danger']],
    ['white on success button', '#FFFFFF', dark['--status-success']]
  ];

  for (const [label, fg, bg] of textPairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `Dark theme "${label}" contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
  }

  const borderContrast = contrastRatio(dark['--border-strong'], dark['--surface-base']);
  assert.ok(
    borderContrast >= 3.0,
    `Dark theme --border-strong contrast ${borderContrast.toFixed(2)}:1 is below 3.0:1`
  );
});

test('Modal component enforces ARIA dialog semantics, focus trap, Escape, and focus restoration', () => {
  assert.match(modalText, /role="dialog"/);
  assert.match(modalText, /aria-modal="true"/);
  assert.match(modalText, /aria-labelledby=\{titleId\}/);
  assert.match(modalText, /e\.key === 'Escape'/);
  assert.match(modalText, /e\.key === 'Tab'/);
  assert.match(modalText, /previouslyFocusedRef\.current/);
});
