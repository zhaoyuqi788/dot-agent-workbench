import type { UiAction, WorkspaceContext } from './workspace-contract.js';
import type { WorkspaceFlow, WorkspaceFlowState, WorkspaceActionResult } from './workspace-flow.js';
export interface MasterReplyInput {
  content: string;
  signal: AbortSignal;
  module?: string;
  workspace?: WorkspaceContext;
  messages: { role: string; content: string; created_at: string; task_id?: string }[];
  pet_name?: string;
  owner_address?: string;
  available_modules: string[];
  available_pages: string[];
  module_descriptions: Record<string, unknown>;
  attachment_context?: string;
  flow?: WorkspaceFlowState;
  action_result?: WorkspaceActionResult;
  previous_actions?: UiAction[];
}
export interface MasterRoutingDecision {
  route: string;
  intent: 'discuss' | 'clarify' | 'execute';
  query?: string;
  ui_actions?: UiAction[];
  flow?: WorkspaceFlow;
}
export interface MasterReplyReceipt {
  model: string;
  response_id: string | null;
  stop_reason: string;
  total_tokens: number | null;
}
export interface ProviderContext {
  systemPrompt: string;
  messages: { role: 'user'; content: string; timestamp: number }[];
}
export interface AssistantMessage {
  responseId?: string;
  stopReason: string;
  usage: { totalTokens: number };
  content: { type: 'text'; text: string }[];
}
export interface MasterResponderDependencies {
  resolve(): Promise<{ model: { id: string }; apiKey?: string; serviceTier?: string }>;
  complete(
    model: { id: string },
    context: ProviderContext,
    options: {
      signal: AbortSignal;
      maxTokens: number;
      timeoutMs: number;
      apiKey?: string;
      serviceTier?: string;
      reasoning: string;
      transport: string;
    },
  ): Promise<AssistantMessage>;
}
export type MasterResponder = (
  input: MasterReplyInput,
) => Promise<{ content: string; routing: MasterRoutingDecision; receipt: MasterReplyReceipt }>;
