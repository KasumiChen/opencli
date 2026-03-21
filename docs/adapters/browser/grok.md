# Grok

**Mode**: 🔐 Browser consumer web · **Domain**: `grok.com`

## Commands

| Command | Description |
|---------|-------------|
| `opencli grok ask` | Send a prompt through the logged-in grok.com consumer web UI |

## Usage Examples

```bash
# Ask Grok a question
opencli grok ask --prompt "Explain quantum computing in simple terms"

# Start a new chat session
opencli grok ask --prompt "Hello" --new

# Set custom timeout (default: 120s)
opencli grok ask --prompt "Write a long essay" --timeout 180
```

### Options

| Option | Description |
|--------|-------------|
| `--prompt` | The message to send (required) |
| `--timeout` | Wait timeout in seconds for a stabilized assistant reply (default: 120) |
| `--new` | Best-effort fresh chat before sending (default: false) |

## Prerequisites

- Chrome running with an already **logged into** grok.com consumer session
- [Browser Bridge extension](/guide/browser-bridge) installed

## Caveats

- This path drives the Grok consumer web UI in the browser, not an API.
- It depends on an already-authenticated session and can fail if Grok shows login, challenge, rate-limit, or other session-gating UI.
- It may break when the Grok composer DOM, submit button behavior, or message bubble structure changes.
