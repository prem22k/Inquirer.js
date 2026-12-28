import { describe, expect, it } from 'vitest';
import { cursorTo } from '@inquirer/ansi';
import { render } from '@inquirer/testing';
import { createPrompt, isEnterKey, isTabKey, useKeypress, useState } from '../index.ts';

const PLAIN = 'ada lovelace';
const STYLED = '\u001b[1mada lovelace\u001b[22m';

// A prompt that prefills a value into the readline line on Tab, the way
// `@inquirer/input` does with its default: the styled case leaves escape
// sequences in `rl.line` that take no column on screen.
const prefillPrompt = createPrompt<string, { prefill: string }>((config, done) => {
  const [value, setValue] = useState('');
  useKeypress((key, rl) => {
    if (isEnterKey(key)) {
      done(value);
    } else if (isTabKey(key)) {
      rl.clearLine(0);
      rl.write(config.prefill);
      setValue(config.prefill);
    } else {
      setValue(rl.line);
    }
  });
  return `? Your name ${value}`;
});

// The cursor move that ends a render.
function lastCursorMove(raw: string): string {
  return raw.slice(raw.lastIndexOf('\u001b'));
}

describe('screen manager with a styled readline line', () => {
  it('keeps the whole prompt line when the line holds a styled prefill', async () => {
    const { events, getScreen, answer } = await render(prefillPrompt, {
      prefill: STYLED,
    });

    events.keypress('tab');

    expect(getScreen()).toBe('? Your name ada lovelace');

    events.keypress('enter');
    await expect(answer).resolves.toBe(STYLED);
  });

  it('places the cursor after the visible text, not after the escape bytes', async () => {
    const plain = await render(prefillPrompt, { prefill: PLAIN });
    plain.events.keypress('tab');
    const styled = await render(prefillPrompt, { prefill: STYLED });
    styled.events.keypress('tab');

    // '? Your name ada lovelace' is 24 columns; the cursor sits at column 25.
    expect(lastCursorMove(plain.getScreen({ raw: true }))).toBe(cursorTo(24));
    expect(lastCursorMove(styled.getScreen({ raw: true }))).toBe(cursorTo(24));

    plain.events.keypress('enter');
    styled.events.keypress('enter');
    await Promise.all([plain.answer, styled.answer]);
  });

  it('keeps the cursor column while it moves through the escape bytes', async () => {
    const { events, getScreen, answer } = await render(prefillPrompt, {
      prefill: STYLED,
    });

    events.keypress('tab');
    // Walking left from the end of the line: the five escape bytes closing the
    // styled run take no column, so the cursor stays at the end of the text.
    for (const column of [24, 24, 24, 24, 24]) {
      events.keypress({ name: 'left' });
      expect(lastCursorMove(getScreen({ raw: true }))).toBe(cursorTo(column));
    }

    // Past the escape sequence, it steps back through the visible text.
    events.keypress({ name: 'left' });
    expect(lastCursorMove(getScreen({ raw: true }))).toBe(cursorTo(23));

    events.keypress('enter');
    await expect(answer).resolves.toBe(STYLED);
  });
});
