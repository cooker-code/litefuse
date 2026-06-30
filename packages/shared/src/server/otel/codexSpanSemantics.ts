export const codexAgentSemanticSpanNames = [
  "codex.user_prompt",
  "claude_code.user_prompt",
  "claude_code.interaction",
  "claude_code.llm_request",
  "turn/start",
  "exec_command",
  "handle_tool_call",
  "dispatch_tool_call_with_terminal_outcome",
  "run_sampling_request",
  "send_raw_response_items",
] as const;

export const codexControlPlaneSpanNames = [
  "account/read",
  "plugins_for_config",
  "app/list",
  "permissionProfile/list",
  "config/read",
  "thread/list",
  "thread/metadata/update",
  "get_model_info",
] as const;

export const codexInternalSpanNames = [
  "persist_rollout_items",
  "auth",
  ...codexControlPlaneSpanNames,
] as const;

export const isCodexNativeTelemetrySource = (params: {
  resourceAttributes: Record<string, unknown>;
  scopeName?: string | null;
}): boolean => {
  const serviceName = String(
    params.resourceAttributes["service.name"] ?? "",
  ).toLowerCase();
  const scopeName = String(params.scopeName ?? "").toLowerCase();

  return serviceName.includes("codex") || scopeName.includes("codex");
};
