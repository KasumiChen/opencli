import { cli, Strategy } from '../../registry.js';
import type { IPage } from '../../types.js';

const GROK_URL = 'https://grok.com/';
const RESPONSE_SELECTOR = 'div.message-bubble, [data-testid="message-bubble"]';
const BLOCKED_PREFIX = '[BLOCKED]';
const NO_RESPONSE_PREFIX = '[NO RESPONSE]';
const SESSION_HINT = 'Likely login/auth/challenge/session issue in the existing grok.com browser session.';

function blocked(message: string) {
  return [{ response: `${BLOCKED_PREFIX} ${message} ${SESSION_HINT}` }];
}

function normalizeBubbleText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function pickLatestAssistantCandidate(
  bubbles: unknown[],
  baselineCount: number,
  prompt: string,
): string {
  const normalizedPrompt = prompt.trim();
  const freshBubbles = bubbles
    .slice(Math.max(0, baselineCount))
    .map(normalizeBubbleText)
    .filter(Boolean);

  for (let i = freshBubbles.length - 1; i >= 0; i -= 1) {
    if (freshBubbles[i] !== normalizedPrompt) return freshBubbles[i];
  }

  return '';
}

function updateStableState(previousText: string, stableCount: number, nextText: string) {
  if (!nextText) return { previousText: '', stableCount: 0 };
  if (nextText === previousText) return { previousText, stableCount: stableCount + 1 };
  return { previousText: nextText, stableCount: 0 };
}

async function getBubbleTexts(page: IPage): Promise<string[]> {
  const result = await page.evaluate(`(() => {
    return Array.from(document.querySelectorAll(${JSON.stringify(RESPONSE_SELECTOR)}))
      .map(node => (node instanceof HTMLElement ? node.innerText : node?.textContent || ''))
      .map(text => (typeof text === 'string' ? text.trim() : ''))
      .filter(Boolean);
  })()`);

  return Array.isArray(result) ? result.map(normalizeBubbleText).filter(Boolean) : [];
}

async function tryStartFreshChat(page: IPage): Promise<void> {
  await page.evaluate(`(() => {
    const isVisible = (node) => {
      if (!(node instanceof HTMLElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };

    const candidates = Array.from(document.querySelectorAll('a, button')).filter(node => {
      if (!isVisible(node)) return false;
      const text = (node.textContent || '').trim().toLowerCase();
      const aria = (node.getAttribute('aria-label') || '').trim().toLowerCase();
      const href = node.getAttribute('href') || '';
      return text.includes('new chat')
        || text.includes('new conversation')
        || aria.includes('new chat')
        || aria.includes('new conversation')
        || href === '/';
    });

    const target = candidates[0];
    if (target instanceof HTMLElement) target.click();
  })()`);
}

async function sendPrompt(page: IPage, prompt: string) {
  return page.evaluate(`(async () => {
    const waitFor = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    const composerSelector = '.ProseMirror[contenteditable="true"]';
    let composer = null;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const candidate = document.querySelector(composerSelector);
      if (candidate instanceof HTMLElement) {
        composer = candidate;
        break;
      }

      await waitFor(1000);
    }

    if (!(composer instanceof HTMLElement)) {
      return {
        ok: false,
        reason: 'Grok composer was not found on grok.com.',
      };
    }

    const editor = composer.editor;
    if (!editor?.commands?.focus || !editor?.commands?.insertContent) {
      return {
        ok: false,
        reason: 'Grok composer editor API was unavailable.',
      };
    }

    const isVisibleEnabledSubmit = (node) => {
      if (!(node instanceof HTMLButtonElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return !node.disabled
        && rect.width > 0
        && rect.height > 0
        && style.visibility !== 'hidden'
        && style.display !== 'none';
    };

    try {
      if (editor.commands.clearContent) editor.commands.clearContent();
      editor.commands.focus();
      editor.commands.insertContent(${JSON.stringify(prompt)});
    } catch (error) {
      return {
        ok: false,
        reason: 'Failed to insert the prompt into the Grok composer.',
        detail: error instanceof Error ? error.message : String(error),
      };
    }

    let submit = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = Array.from(document.querySelectorAll('button[aria-label="Submit"]'))
        .find(isVisibleEnabledSubmit);

      if (candidate instanceof HTMLButtonElement) {
        submit = candidate;
        break;
      }

      await waitFor(500);
    }

    if (!(submit instanceof HTMLButtonElement)) {
      return {
        ok: false,
        reason: 'Grok submit button did not reach a clickable ready state after prompt insertion.',
      };
    }

    submit.click();
    return { ok: true };
  })()`);
}

export const askCommand = cli({
  site: 'grok',
  name: 'ask',
  description: 'Send a prompt through the logged-in grok.com consumer web UI',
  domain: 'grok.com',
  strategy: Strategy.UI,
  browser: true,
  args: [
    { name: 'prompt', type: 'string', required: true, help: 'Prompt to send through grok.com' },
    { name: 'timeout', type: 'int', default: 120, help: 'Max seconds to wait for a stabilized assistant reply (default: 120)' },
    { name: 'new', type: 'boolean', default: false, help: 'Best-effort fresh chat before sending (default: false)' },
  ],
  columns: ['response'],
  func: async (page: IPage, kwargs: Record<string, any>) => {
    const prompt = kwargs.prompt as string;
    const timeoutMs = ((kwargs.timeout as number) || 120) * 1000;
    const newChat = kwargs.new as boolean;

    await page.goto(GROK_URL, { settleMs: 2000 });

    if (newChat) {
      await tryStartFreshChat(page);
      await page.wait(2);
    }

    const baselineBubbles = await getBubbleTexts(page);
    const sendResult = await sendPrompt(page, prompt) as { ok?: boolean; reason?: string; detail?: string };

    if (!sendResult?.ok) {
      const details = sendResult?.detail ? ` ${sendResult.detail}` : '';
      return blocked(`${sendResult?.reason || 'Unable to send the prompt to Grok.'}${details}`);
    }

    const startTime = Date.now();
    let lastText = '';
    let stableCount = 0;

    while (Date.now() - startTime < timeoutMs) {
      await page.wait(2);
      const bubbleTexts = await getBubbleTexts(page);
      const candidate = pickLatestAssistantCandidate(bubbleTexts, baselineBubbles.length, prompt);
      const nextState = updateStableState(lastText, stableCount, candidate);
      lastText = nextState.previousText;
      stableCount = nextState.stableCount;

      if (candidate && stableCount >= 2) {
        return [{ response: candidate }];
      }
    }

    if (lastText) return [{ response: lastText }];
    return [{ response: `${NO_RESPONSE_PREFIX} No new assistant message bubble appeared within ${Math.round(timeoutMs / 1000)}s.` }];
  },
});

export const __test__ = {
  pickLatestAssistantCandidate,
  updateStableState,
  normalizeBubbleText,
};
