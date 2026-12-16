/** Words to lines of at most `width` characters (the campaign's cards and panels are a fixed number of 8 px glyphs wide). */
export function wrapLines(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** What a relic's or curse's text has to fit: a shop card under a two-line name. */
export const CARD_TEXT = { width: 11, lines: 4 } as const;
/** An event choice's card. */
export const CHOICE_TEXT = { width: 13, lines: 8 } as const;
/** A talent's line in the hub: its name, then what one level gives. */
export const TALENT_TEXT = { name: 14, text: 34 } as const;
/** An event's scene text and its outcome, beside the portrait. */
export const SCENE_TEXT = { width: 40, lines: 5 } as const;
