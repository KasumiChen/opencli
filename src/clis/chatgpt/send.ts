import { execSync, spawnSync } from 'node:child_process';
import { CliError } from '../../errors.js';
import { cli, Strategy } from '../../registry.js';
import type { IPage } from '../../types.js';
import {
  chatGPTCDPHint,
  hasChatGPTCDPConfigured,
  sendChatGPTCDP,
} from './cdp.js';

export const sendCommand = cli({
  site: 'chatgpt',
  name: 'send',
  description: 'Send a message to the active ChatGPT Desktop App window',
  domain: 'localhost',
  strategy: Strategy.PUBLIC,
  browser: false,
  args: [
    { name: 'text', required: true, positional: true, help: 'Message to send' },
    {
      name: 'reasoning',
      required: false,
      help: 'Experimental CDP only: switch the top-level reasoning mode before submitting (instant, thinking, pro; auto → instant)',
    },
  ],
  columns: ['Status'],
  func: async (_page: IPage | null, kwargs: any) => {
    const text = kwargs.text as string;
    const reasoning = kwargs.reasoning as string | undefined;

    if (hasChatGPTCDPConfigured()) {
      return await sendChatGPTCDP(text, { reasoning });
    }

    if (reasoning) {
      throw new CliError(
        'CONFIG',
        'ChatGPT reasoning switching currently requires experimental CDP mode.',
        chatGPTCDPHint(),
      );
    }

    if (process.platform !== 'darwin') {
      throw new CliError(
        'CONFIG',
        'ChatGPT send requires macOS AppleScript fallback or experimental CDP mode.',
        chatGPTCDPHint(),
      );
    }

    try {
      let clipBackup = '';
      try {
        clipBackup = execSync('pbpaste', { encoding: 'utf-8' });
      } catch {
        // clipboard may be empty
      }

      spawnSync('pbcopy', { input: text });

      execSync("osascript -e 'tell application \"ChatGPT\" to activate'");
      execSync("osascript -e 'delay 0.5'");

      const cmd = "osascript " +
                  "-e 'tell application \"System Events\"' " +
                  "-e 'keystroke \"v\" using command down' " +
                  "-e 'delay 0.2' " +
                  "-e 'keystroke return' " +
                  "-e 'end tell'";

      execSync(cmd);

      if (clipBackup) {
        spawnSync('pbcopy', { input: clipBackup });
      }

      return [{ Status: 'Success' }];
    } catch (err: any) {
      return [{ Status: 'Error: ' + err.message }];
    }
  },
});
