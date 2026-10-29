import { describe, expect, it } from 'vitest';

import html from '../index.html?raw';
import manifest from '../public/manifest.json';

describe('Installable app (JD-5)', () => {
  it('links the manifest and the icon for the iPhone home screen', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
  });

  it('declares the 192 and 512 px icons that browsers ask for to install it', () => {
    const sizes = manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
  });
});
