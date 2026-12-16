// Fake hook payloads, shared by fire and demo.
export const SAMPLES: Record<string, object> = {
  listening: { hook_event_name: 'UserPromptSubmit', prompt: 'make the header sticky' },
  reading: { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/repo/src/components/Header.tsx' } },
  searching: { hook_event_name: 'PreToolUse', tool_name: 'Grep', tool_input: { pattern: 'useSticky' } },
  typing: { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/repo/src/components/Header.tsx' } },
  running: { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm run test -- --watch=false Header' } },
  thinking: { hook_event_name: 'PreToolUse', tool_name: 'TodoWrite', tool_input: {} },
  error: { hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'exit 1' },
  needs_attention: { hook_event_name: 'PermissionRequest', tool_name: 'Bash' },
  done: { hook_event_name: 'Stop' },
  failed_turn: { hook_event_name: 'StopFailure' },
  dance: { hook_event_name: 'BobDance' },
  subagent_start: { hook_event_name: 'SubagentStart', agent_id: 'fire-agent' },
  subagent_stop: { hook_event_name: 'SubagentStop', agent_id: 'fire-agent' },
};

// The order npm run demo and the tray's Demo mode cycle through.
export const DEMO_ORDER = ['listening', 'reading', 'searching', 'typing', 'running', 'thinking', 'error', 'needs_attention', 'done', 'failed_turn', 'dance'];
/** How long the demo stays on a sample before the next one (the dance needs its full 8 s). */
export const demoHold = (name: string) => (name === 'dance' ? 8500 : 3000);
