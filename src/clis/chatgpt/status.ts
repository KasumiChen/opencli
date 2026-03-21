import { execSync } from 'node:child_process';
import { cli, Strategy } from '../../registry.js';
import type { IPage } from '../../types.js';
import { formatChatGPTStatusRow, hasChatGPTCDPConfigured, probeChatGPTCDP } from './cdp.js';

export const statusCommand = cli({
  site: 'chatgpt',
  name: 'status',
  description: 'Check ChatGPT Desktop App status',
  domain: 'localhost',
  strategy: Strategy.PUBLIC,
  browser: false,
  args: [],
  columns: ['Status'],
  func: async (_page: IPage | null) => {
    if (hasChatGPTCDPConfigured()) {
      return [formatChatGPTStatusRow(await probeChatGPTCDP())];
    }

    if (process.platform !== 'darwin') {
      return [{
        Status: 'CDP required: set OPENCLI_CDP_ENDPOINT for experimental ChatGPT desktop control on this platform.',
      }];
    }

    try {
      const output = execSync("osascript -e 'application \"ChatGPT\" is running'", { encoding: 'utf-8' }).trim();
      return [{ Status: output === 'true' ? 'Running' : 'Stopped' }];
    } catch {
      return [{ Status: 'Error querying application state' }];
    }
  },
});
