import { describe, expect, it } from 'vitest';
import { readCommand } from './read.js';
import { sendCommand } from './send.js';
import { statusCommand } from './status.js';

describe('chatgpt default command surface compatibility', () => {
  it('keeps send table output narrow and mac/default wording unchanged', () => {
    expect(sendCommand.description).toBe('Send a message to the active ChatGPT Desktop App window');
    expect(sendCommand.columns).toEqual(['Status']);
    expect(sendCommand.args.find((arg) => arg.name === 'text')?.help).toBe('Message to send');
  });

  it('keeps status table output narrow', () => {
    expect(statusCommand.description).toBe('Check ChatGPT Desktop App status');
    expect(statusCommand.columns).toEqual(['Status']);
  });

  it('keeps read help text aligned with the original default wording', () => {
    expect(readCommand.description).toBe('Read the last visible message from the focused ChatGPT Desktop window');
    expect(readCommand.columns).toEqual(['Role', 'Text']);
  });
});
