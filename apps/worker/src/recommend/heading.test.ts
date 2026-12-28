import { describe, expect, it } from 'vitest';
import { headingPrompt, parseHeading } from './heading';

describe('TID-089 AC5: the heading parser', () => {
  it.each([
    ['', null],
    ['x'.repeat(200), null],
    ['ab', null],
    ['<b>US</b> strikes', 'US strikes'],
    ['"US strikes on Cuba."', 'US strikes on Cuba'],
    ['US strikes on Cuba\nA second line', 'US strikes on Cuba'],
    ['US\u0007 strikes\u202e on Cuba', 'US strikes on Cuba'],
  ])('%j gives %j', (input, expected) => expect(parseHeading(input)).toBe(expected));

  it('gives the model each title on one line, clipped to 120 characters', () => {
    const p = headingPrompt(['a\nb', 'y'.repeat(200)]);
    expect(p.user.split('\n')).toEqual(['- a b', '- ' + 'y'.repeat(120)]);
    expect(p.maxTokens).toBe(16);
  });
});
