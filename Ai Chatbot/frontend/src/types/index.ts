export interface User {
  id: number;
  email: string;
  full_name: string;
  is_admin: boolean;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface ChatResponse {
  answer: string;
  conversation_id: number;
  message_id: number;
  matched_faq_id: number | null;
  matched_faq_question: string | null;
  similarity: number | null;
  used_gemini: boolean;
  is_fallback: boolean;
}

export interface Message {
  id: number;
  conversation_id: number;
  role: "user" | "bot";
  content: string;
  matched_faq_id: number | null;
  matched_faq_question: string | null;
  similarity: number | null;
  used_gemini: boolean;
  is_fallback: boolean;
  created_at: string;
}

export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface FAQ {
  id: number;
  question: string;
  answer: string;
  category: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

export interface ImportResult {
  total: number;
  imported: number;
  skipped: number;
  duplicates: number;
  invalid: number;
  errors: string[];
}

export interface IndexStatus {
  documents_indexed: number;
  vocabulary_size: number;
  last_indexed_at: number | null;
  duration_ms: number | null;
}

export interface UnansweredQuestion {
  id: number;
  question: string;
  best_similarity: number | null;
  status: "open" | "answered" | "dismissed";
  created_at: string;
  resolved_faq_id: number | null;
}

export interface Overview {
  total_questions: number;
  answered_questions: number;
  unanswered_questions: number;
  answer_rate: number;
  avg_similarity: number | null;
  faq_count: number;
  conversation_count: number;
  user_count: number;
}

export interface ChartPoint {
  label: string;
  value: number;
}

export interface TopFAQ {
  id: number;
  question: string;
  category: string;
  count: number;
}

export interface LowestSimilarity {
  question: string;
  similarity: number;
  answered_at: string;
}

export interface UserSettings {
  theme: "light" | "dark" | "system";
  enterToSend: boolean;
  showSimilarity: boolean;
  showSource: boolean;
  geminiEnabled: boolean;
  geminiModel: string;
  temperature: number;
  similarityThreshold: number;
  topK: number;
}
