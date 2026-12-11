import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import * as icons from '../src';
import { ICON_LIST } from './icon-list';
import { exportName, renderIcons } from './render-icons';

describe('generated icon data', () => {
  it('matches the committed files (run `pnpm --filter @ownhealth/icons icons` after changing the list)', () => {
    const directory = fileURLToPath(new URL('../src/generated/', import.meta.url));
    const expected = renderIcons();
    expect(readdirSync(directory).sort()).toEqual([...expected.keys()].sort());
    for (const [file, content] of expected) {
      const committed = readFileSync(`${directory}${file}`, 'utf8');
      expect(committed.replaceAll('\r\n', '\n'), file).toBe(content);
    }
  });

  it('exports exactly the listed icons and weights', () => {
    const exported = icons as unknown as Record<string, unknown>;
    for (const [name, weights] of Object.entries(ICON_LIST)) {
      const icon = exported[exportName(name)] as Record<string, string>;
      expect(Object.keys(icon).sort(), name).toEqual([...weights].sort());
      for (const weight of weights) expect(icon[weight]).toMatch(/^M[\d.,\-\sA-Za-z]+$/);
    }
    expect(icons.ICON_VIEW_BOX).toBe('0 0 256 256');
  });

  it('names exports in camel case', () => {
    expect(exportName('caret-down')).toBe('caretDown');
    expect(exportName('arrows-left-right')).toBe('arrowsLeftRight');
    expect(exportName('x')).toBe('x');
  });
});
