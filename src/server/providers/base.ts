export interface AIProviderAdapter {
  id: string;
  name: string;
  isConfigured(): boolean;
  generateContent(request: {
    model: string;
    messages: any[];
    systemInstruction?: string;
  }): Promise<{ text: string }>;
  runAgentLoop?(
    req: any,
    res: any,
    model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean }
  ): Promise<void>;
}
