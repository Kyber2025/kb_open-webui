export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  timezone?: string;
  profile_image_url?: string;
  expires_at?: number;
}
/** Reply to a sign-up or password-reset code request. */
export interface CodeSent {
  success: boolean;
  expires_in_sec?: number | null;
  cooldown_sec?: number | null;
}
export interface Config {
  name: string;
  demo?: boolean;
  features?: Record<string, boolean>;
  default_models?: string;
  default_prompt_suggestions?: { title: string[]; content: string }[];
}
export interface Model {
  id: string;
  name: string;
  info?: {
    meta?: { description?: string; capabilities?: Record<string, boolean> };
  };
  unavailable?: boolean;
}
export interface Tier {
  remaining?: number | null;
  can_purchase?: boolean;
  id: string;
  name: string;
  description: string;
  price_usd: number;
  duration_days: number;
  token_limit_5h: number | null;
  token_limit_week: number | null;
  extra_usage_multiplier: number;
  allowed_model_ids: string[];
  enabled: boolean;
  sort_order: number;
}
export interface SubscriptionCheckout {
  order_id: string;
  renewal_subscription_id?: string | null;
  duration_days?: number | null;
  tier_id: string;
  tier_name: string;
  merchant_name: string;
  chain_id: string;
  amount: string;
  address: string | null;
  qr_code_image?: string | null;
  status: string;
  expires_at: number;
  activated: boolean;
}
export interface GiftCard {
  code: string;
  tier_id: string;
  duration_days: number;
  enabled: boolean;
  note?: string;
  batch_id?: string;
  redeemed_by?: string;
  redeemed_at?: number;
  created_at: number;
}
export interface GiftList {
  cards: GiftCard[];
  counts: {
    total: number;
    available: number;
    redeemed: number;
    disabled: number;
  };
}
export interface GuestConfig {
  ENABLE_GUEST_ACCESS: boolean;
  GUEST_DAILY_LIMIT: number;
  GUEST_ALLOWED_MODEL_IDS: string[];
  GUEST_BLOCKED_MODEL_IDS: string[];
}
export interface BlacklistEntry {
  ip: string;
  reason?: string;
  created_at: number;
}
export interface Attachment {
  id: string;
  name: string;
  type: "file" | "image";
  url?: string;
  file?: Record<string, unknown>;
}
/** A progress event the server emits while preparing a reply (web search, file retrieval…). */
export interface MessageStatus {
  action?: string;
  description?: string;
  done?: boolean;
  error?: boolean;
  hidden?: boolean;
  query?: string;
  queries?: string[];
  urls?: string[];
  items?: { link?: string; title?: string; snippet?: string }[];
  count?: number;
}
/** Retrieved context the reply may cite as [1], [2]… (one entry per collection or file). */
export interface MessageSource {
  source?: { id?: string; name?: string; type?: string; urls?: string[] };
  document?: string[];
  metadata?: { source?: string; title?: string; name?: string; url?: string; description?: string }[];
}
/** The server's ordered reply items: text, the model's tool calls and their results. */
export interface OutputItem {
  type?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  status?: string;
  content?: { type?: string; text?: string }[];
  output?: { type?: string; text?: string }[];
}
export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  parentId?: string | null;
  childrenIds?: string[];
  timestamp?: number;
  done?: boolean;
  error?: { content?: string; message?: string } | string;
  model?: string;
  files?: Attachment[];
  statusHistory?: MessageStatus[];
  sources?: MessageSource[];
  output?: OutputItem[];
}
export interface ChatData {
  skill_ids?: string[];
  tool_ids?: string[];
  params?: { reasoning_effort?: string };
  title: string;
  models: string[];
  messages: Message[];
  history?: { currentId: string | null; messages: Record<string, Message> };
  timestamp?: number;
}
export interface Chat {
  id: string;
  title: string;
  chat?: ChatData;
  updated_at?: number;
  pinned?: boolean;
  archived?: boolean;
  folder_id?: string | null;
}
export interface Folder {
  data?: {
    system_prompt?: string;
    description?: string;
    files?: Record<string, unknown>[];
    [key: string]: unknown;
  };
  meta?: Record<string, unknown>;
  id: string;
  name: string;
  items?: { chat_ids?: string[] };
  parent_id?: string | null;
}
