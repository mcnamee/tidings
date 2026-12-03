import { describe, expect, it } from 'vitest';
import { heroLayout, heroVerdict, markHeroDuplicate, sameImage } from './hero';
import { sanitizeArticleHtml } from './sanitize';

// TID-083: the hero decisions (docs/ux/screens/article-hero.md sections 2 and 7).

const BASE = 'https://news.example.com/2026/12/story';
const INPUT = { imageUrl: 'https://i.example.com/a.jpg', isDesktop: false, shortLandscape: false };

describe('heroLayout: reserve a hero before the image loads?', () => {
  const plan = (over: Partial<Parameters<typeof heroLayout>[0]> = {}) =>
    heroLayout({ ...INPUT, knownSmall: false, knownBroken: false, ...over });

  it('is a phone hero for an entry with an image below lg', () => {
    expect(plan()).toBe('phone');
  });
  it('is the lead image from lg up', () => {
    expect(plan({ isDesktop: true })).toBe('desktop');
  });
  it('is none with no image', () => {
    expect(plan({ imageUrl: null })).toBe('none');
    expect(plan({ imageUrl: '' })).toBe('none');
  });
  it('is none for an image already known to be small or broken', () => {
    expect(plan({ knownSmall: true })).toBe('none');
    expect(plan({ knownBroken: true })).toBe('none');
    expect(plan({ knownSmall: true, isDesktop: true })).toBe('none');
  });
  it('is none on a short landscape phone, but not on a desktop', () => {
    expect(plan({ shortLandscape: true })).toBe('none');
    expect(plan({ shortLandscape: true, isDesktop: true })).toBe('desktop');
  });
});

describe('heroVerdict: show or collapse once the image has loaded', () => {
  const PHONE = { w: 375, h: 323 };
  it('shows a picture that covers the box with little upscaling', () => {
    expect(heroVerdict({ w: 1200, h: 630 }, PHONE)).toBe('show');
    expect(heroVerdict({ w: 375, h: 323 }, PHONE)).toBe('show');
  });
  it('treats under 300 px wide as small, however it would fit', () => {
    expect(heroVerdict({ w: 299, h: 900 }, PHONE)).toBe('small');
    expect(heroVerdict({ w: 300, h: 330 }, PHONE)).toBe('show');
    expect(heroVerdict({ w: 0, h: 0 }, PHONE)).toBe('small');
  });
  it('collapses a picture needing more than 1.33x upscaling', () => {
    // 1200 x 100 across a 323 px tall box: cover scales it 3.23x.
    expect(heroVerdict({ w: 1200, h: 100 }, PHONE)).toBe('upscaled');
    // 300 wide into a 672 px desktop column is 2.24x.
    expect(heroVerdict({ w: 300, h: 300 }, { w: 672, h: 336 })).toBe('upscaled');
    expect(heroVerdict({ w: 506, h: 300 }, { w: 672, h: 336 })).toBe('show');
    expect(heroVerdict({ w: 504, h: 300 }, { w: 672, h: 336 })).toBe('upscaled');
  });
  it('only checks the width when the box could not be measured', () => {
    expect(heroVerdict({ w: 400, h: 10 }, { w: 0, h: 0 })).toBe('show');
  });
});

describe('sameImage', () => {
  it('matches the identical URL and a relative one against the entry URL', () => {
    expect(sameImage('https://i.example.com/a.jpg', 'https://i.example.com/a.jpg')).toBe(true);
    expect(sameImage('https://news.example.com/img/a.jpg', '/img/a.jpg', BASE)).toBe(true);
  });
  it('ignores the scheme, a leading www. and the hash', () => {
    expect(sameImage('http://example.com/a.jpg', 'https://www.example.com/a.jpg#x')).toBe(true);
    expect(sameImage('https://WWW.Example.com/a.jpg', 'https://example.com/a.jpg')).toBe(true);
  });
  it('ignores the query when the path has a file extension', () => {
    expect(sameImage('https://e.com/a.jpg?w=1200', 'https://e.com/a.jpg?w=300&q=80')).toBe(true);
  });
  it('compares the query when the path has no file extension (image resizers)', () => {
    expect(sameImage('https://e.com/img?id=1', 'https://e.com/img?id=1')).toBe(true);
    expect(sameImage('https://e.com/img?id=1', 'https://e.com/img?id=2')).toBe(false);
    expect(sameImage('https://e.com/image/12345?w=1', 'https://e.com/image/12345?w=2')).toBe(false);
  });
  it('ignores a size suffix on the file name', () => {
    expect(sameImage('https://e.com/up/a-1200x630.jpg', 'https://e.com/up/a.jpg')).toBe(true);
    expect(sameImage('https://e.com/up/a-300x200.jpg', 'https://e.com/up/a-1024x683.jpg')).toBe(
      true,
    );
    expect(sameImage('https://e.com/up/a@2x.png', 'https://e.com/up/a.png')).toBe(true);
    expect(sameImage('https://e.com/up/a-b.jpg', 'https://e.com/up/a.jpg')).toBe(false);
  });
  it('never matches different hosts or different paths', () => {
    expect(sameImage('https://a.com/x.jpg', 'https://b.com/x.jpg')).toBe(false);
    expect(sameImage('https://a.com/x.jpg', 'https://cdn.a.com/x.jpg')).toBe(false);
    expect(sameImage('https://a.com/x.jpg', 'https://a.com/y.jpg')).toBe(false);
    expect(sameImage('https://a.com/1/x.jpg', 'https://a.com/2/x.jpg')).toBe(false);
  });
  it('is false for missing, unparseable or non-http values', () => {
    expect(sameImage(null, 'https://a.com/x.jpg')).toBe(false);
    expect(sameImage('https://a.com/x.jpg', null)).toBe(false);
    expect(sameImage('', '')).toBe(false);
    expect(sameImage('not a url', 'not a url')).toBe(false);
    expect(sameImage('data:image/png;base64,AAAA', 'data:image/png;base64,AAAA')).toBe(false);
  });
});

describe('markHeroDuplicate: only the first image, with no empty links', () => {
  const HERO = 'https://i.example.com/a.jpg';
  const body = (html: string) => {
    const box = document.createElement('div');
    box.innerHTML = html;
    return box;
  };
  const marked = (box: Element) => Array.from(box.querySelectorAll('[data-hero-dup]'));

  it('marks a bare first image that is the hero', () => {
    const box = body(`<img src="${HERO}"><p>Text</p>`);
    const el = markHeroDuplicate(box, HERO, BASE);
    expect(el?.tagName).toBe('IMG');
    expect(marked(box)).toHaveLength(1);
  });
  it('marks the outermost wrapper (link, picture, paragraph) so no empty link is left', () => {
    const box = body(
      `<p><a href="https://x.com"><picture><img src="${HERO}"></picture></a></p><p>Text</p>`,
    );
    const el = markHeroDuplicate(box, HERO, BASE);
    expect(el?.tagName).toBe('P');
    expect(marked(box)).toEqual([box.firstElementChild]);
  });
  it('does not climb past a wrapper that holds other content', () => {
    const box = body(`<p>Look: <a href="https://x.com"><img src="${HERO}"></a> done</p>`);
    const el = markHeroDuplicate(box, HERO, BASE);
    expect(el?.tagName).toBe('A');
  });
  it('keeps a figure that has a caption (a photo credit), and hides one without', () => {
    const credit = body(
      `<figure><img src="${HERO}"><figcaption>Photo: Getty</figcaption></figure>`,
    );
    expect(markHeroDuplicate(credit, HERO, BASE)?.tagName).toBe('IMG');
    const bare = body(`<figure><img src="${HERO}"></figure>`);
    expect(markHeroDuplicate(bare, HERO, BASE)?.tagName).toBe('FIGURE');
  });
  it('matches a size variant and a relative src', () => {
    const box = body('<img src="/up/a-1200x630.jpg">');
    expect(markHeroDuplicate(box, 'https://news.example.com/up/a.jpg', BASE)).not.toBeNull();
  });
  it('does nothing when the first image is a different picture, even if a later one matches', () => {
    const box = body(`<img src="https://i.example.com/other.jpg"><img src="${HERO}">`);
    expect(markHeroDuplicate(box, HERO, BASE)).toBeNull();
    expect(marked(box)).toHaveLength(0);
  });
  it('does nothing with no hero URL or no image', () => {
    expect(markHeroDuplicate(body(`<img src="${HERO}">`), null, BASE)).toBeNull();
    expect(markHeroDuplicate(body('<p>Text</p>'), HERO, BASE)).toBeNull();
  });
});

describe('sanitizeArticleHtml with a hero URL', () => {
  const HERO = 'https://i.example.com/a.jpg';
  const html = `<p><a href="https://x.com"><img src="${HERO}"></a></p><p>Body</p><script>1</script>`;

  it('marks the duplicate and is otherwise identical to the plain output', () => {
    const plain = sanitizeArticleHtml(html, BASE);
    const withHero = sanitizeArticleHtml(html, BASE, HERO);
    expect(withHero).toContain('data-hero-dup=""');
    expect(withHero.replace(' data-hero-dup=""', '')).toBe(plain);
    expect(withHero).not.toContain('<script');
  });
  it('adds no mark when the first image differs, and never lets feed HTML set the mark', () => {
    expect(sanitizeArticleHtml('<img src="https://o.com/z.jpg">', BASE, HERO)).not.toContain(
      'data-hero-dup',
    );
    // A feed's own data-hero-dup is stripped like any other data attribute.
    expect(sanitizeArticleHtml('<p data-hero-dup="">x</p>', BASE, HERO)).not.toContain(
      'data-hero-dup',
    );
    expect(sanitizeArticleHtml('<p data-hero-dup="">x</p>', BASE)).not.toContain('data-hero-dup');
  });
});
