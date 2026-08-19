import { describe, expect, it } from 'vitest';
import { minutesHaveContent } from './minutes-content.util';

describe('minutesHaveContent', () => {
  it('rejects empty or tag-only HTML', () => {
    expect(minutesHaveContent('')).toBe(false);
    expect(minutesHaveContent('<p></p>')).toBe(false);
    expect(minutesHaveContent('<p>&nbsp;</p>')).toBe(false);
  });

  it('accepts real minutes text', () => {
    expect(minutesHaveContent('<p>Decided to proceed</p>')).toBe(true);
  });
});
