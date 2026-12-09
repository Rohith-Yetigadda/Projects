export type ActionStore =
  | "nutrition"
  | "pantry"
  | "groceries"
  | "profile"
  | "menu"
  | "staples";

export interface AgentAction {
  id: string;
  type: string;
  title: string;
  description: string;
  store: ActionStore;
  status: "success" | "error";
  details?: Record<string, any>;
}

export interface ChatMessage {
  id?: string;
  role: "user" | "model";
  text: string;
  image?: string | null;
  actions?: AgentAction[];
  isLocalError?: boolean;
  createdAt?: any;
}

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: any;
}

export interface CompassCommand {
  action: string;
  data?: Record<string, any>;
}
