export type LanguageCode = 'english' | 'hindi' | 'hinglish';

export type TaskCategory =
  | 'general_conversation'
  | 'mathematics'
  | 'science'
  | 'coding'
  | 'deep_research'
  | 'creative'
  | 'document_analysis'
  | 'knowledge_retrieval'
  | 'planning_decision';

export type KnowledgeDomain =
  | 'science_technology'
  | 'mathematics_physics'
  | 'history_geography'
  | 'education_languages'
  | 'programming_engineering'
  | 'business_economics'
  | 'general_knowledge'
  | 'engineering_architecture'
  | 'environment_agriculture'
  | 'space_astronomy'
  | 'current_affairs'
  | 'research_public_info'
  | 'creative_analytical';

export type ComplexityLevel = 'low' | 'medium' | 'high';
export type ThinkingDepth = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type ModelId =
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.8-flash'
  | 'gemini-3.7-flash'
  | 'gemini-3.6-flash'
  | 'gemini-3.5-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite'
  | 'gemma-4-31b-it'
  | 'openai-compatible'
  | 'ollama-local'
  | 'local-deterministic';

export interface LanguageAnalysis {
  language: LanguageCode;
  confidence: number;
  devanagariRatio: number;
  hinglishHits: string[];
  guidance: string;
  inputLanguage?: LanguageCode;
  requestedOverride?: boolean;
}

// Phase 3: 5-Layer Memory System
export type MemoryLayer =
  | 'short_term'
  | 'long_term'
  | 'project'
  | 'knowledge'
  | 'episodic';

export type MemoryCategory =
  | 'preference'
  | 'project'
  | 'instruction'
  | 'decision'
  | 'knowledge'
  | 'ongoing_task'
  | 'summary'
  | 'correction';

export interface MemoryRevision {
  previousContent: string;
  reason: string;
  revisedAt: string;
}

export interface MemoryProject {
  id: string;
  name: string;
  goal: string;
  architecture: string;
  status: 'active' | 'paused' | 'completed';
  createdAt: string;
}

export interface MemoryItem {
  id: string;
  layer?: MemoryLayer;
  projectId?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  importance: 1 | 2 | 3 | 4 | 5;
  approved: boolean;
  isSystemSeed?: boolean;
  sensitive?: boolean;
  encrypted?: boolean;
  embedding?: number[];
  localEmbedding?: number[];
  embeddingModel?: string;
  revisions: MemoryRevision[];
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackEntry {
  id: string;
  messageId: string;
  sessionId: string;
  category: TaskCategory;
  modelUsed: ModelId;
  rating: 'helpful' | 'incorrect' | 'needs_depth';
  correctionNote?: string;
  createdAt: string;
}

export type ToolRequirement =
  | 'web_research'
  | 'coding'
  | 'document_analysis'
  | 'image_understanding'
  | 'memory_retrieval'
  | 'calculations'
  | 'android_device'
  | 'computer_use';

export interface AmbiguityAnalysis {
  isAmbiguous: boolean;
  confidence: number;
  reasons: string[];
  clarifyingQuestions: string[];
}

export interface PlannedTaskStep {
  id: string;
  order: number;
  priority: 'critical' | 'high' | 'normal';
  title: string;
  tool: ToolRequirement;
  dependsOn?: string[];
  executionMode?: 'parallel' | 'sequential';
  requiresConfirmation?: boolean;
}

export interface SolutionApproach {
  name: string;
  providerModel: ModelId;
  accuracyScore: number;
  costTier: 'free_local' | 'low' | 'balanced';
  speedTier: 'fast' | 'medium' | 'thorough';
  reliabilityScore: number;
  tradeOffs: string;
  selected: boolean;
}

export interface AndroidCapabilityRequest {
  detected: boolean;
  action?:
    | 'alarm'
    | 'timer'
    | 'call'
    | 'sms'
    | 'reminder'
    | 'open_app'
    | 'device_setting'
    | 'camera'
    | 'navigation';
  target?: string;
  requiresConfirmation: boolean;
  runtimeStatus: 'requires_android_bridge' | 'not_applicable';
  summary?: string;
  androidIntentSpec?: string;
}

export interface MemorySuggestionCandidate {
  category: MemoryCategory;
  title: string;
  content: string;
  reasons: string[];
}

export interface ReasoningFramework {
  domain: KnowledgeDomain;
  constraints: string[];
  hypotheses: string[];
  tradeOffDimensions: string[];
  insufficientInfoPolicy: string;
}

export type AdaptiveResponseMode =
  | 'concise_simple'
  | 'detailed_complex'
  | 'technical_specialist'
  | 'educational_step_by_step'
  | 'creative_expressive';

export interface AdaptiveResponseProfile {
  mode: AdaptiveResponseMode;
  targetLength: 'short' | 'medium' | 'comprehensive';
  directive: string;
}

export interface RoutingDecision {
  category: TaskCategory;
  knowledgeDomain?: KnowledgeDomain;
  complexity: ComplexityLevel;
  selectedModel: ModelId;
  fallbackChain: ModelId[];
  thinkingDepth: ThinkingDepth;
  useSearchGrounding: boolean;
  useMultiStageReasoning: boolean;
  decomposedSteps: string[];
  adaptiveAdjustment?: string;
  rationale: string;
  intentSummary?: string;
  actualGoal?: string;
  approaches?: SolutionApproach[];
  mistakeWarnings?: string[];
  executionStrategy?: 'parallel' | 'sequential' | 'hybrid';
  requiresEssentialClarification?: boolean;
  ambiguity?: AmbiguityAnalysis;
  requiredTools?: ToolRequirement[];
  plannedTasks?: PlannedTaskStep[];
  androidCapability?: AndroidCapabilityRequest;
  reasoningFramework?: ReasoningFramework;
  adaptiveResponseProfile?: AdaptiveResponseProfile;
}

export interface SelfCheckFinding {
  check: string;
  status: 'passed' | 'warning' | 'failed';
  detail: string;
}

export type KnowledgeBoundaryTier =
  | 'known_fact'
  | 'verified_current'
  | 'inference'
  | 'uncertainty'
  | 'missing_info';

export interface HallucinationFlag {
  type:
    | 'unverified_url'
    | 'fabricated_precision'
    | 'internal_contradiction'
    | 'device_claim'
    | 'ungrounded_recent_claim'
    | 'hallucinated_code_api';
  severity: 'low' | 'medium' | 'high';
  claim: string;
  reason: string;
}

export interface HallucinationAuditReport {
  riskLevel: 'low' | 'medium' | 'high';
  hallucinationRiskScore: number; // 0 (verified/clean) to 100 (high hallucination risk)
  groundedRatio: number; // 0..1
  flags: HallucinationFlag[];
  summary: string;
}

export interface MultiAiModelResponse {
  model: ModelId;
  role: string;
  status: 'completed' | 'failed';
  text: string;
  latencyMs: number;
  confidenceScore: number;
  hallucinationRisk: 'low' | 'medium' | 'high';
  error?: string;
}

export interface MultiAiConsensusResult {
  query: string;
  synthesis: string;
  consensusScore: number; // 0..100
  agreements: string[];
  disagreements: string[];
  modelOutputs: MultiAiModelResponse[];
  selfCheck: SelfCheckReport;
  latencyMs: number;
  createdAt: string;
}

export interface SelfCheckReport {
  overallStatus: 'verified' | 'caution' | 'contradiction_detected' | 'uncertain';
  confidenceScore: number;
  calculatedChecks: Array<{ expression: string; expected: number; matchedInText: boolean }>;
  memoryContradictions: Array<{ memoryId: string; memoryTitle: string; detail: string }>;
  findings: SelfCheckFinding[];
  uncertaintyNotice: string | null;
  verifiedClaims?: string[];
  estimates?: string[];
  assumptions?: string[];
  unsupportedClaims?: string[];
  addressesQuestion?: boolean;
  questionCoverageScore?: number;
  knowledgeBoundaries?: Array<{ tier: KnowledgeBoundaryTier; summary: string }>;
  correctedEquations?: Array<{ expression: string; claimed: number; expected: number }>;
  hallucinationAudit?: HallucinationAuditReport;
  retryRecommended?: boolean;
  retryReason?: string;
  retryAttempted?: boolean;
}

export interface GroundingSource {
  title: string;
  url: string;
  publisher?: string;
  domain?: string;
  publishedAt?: string;
  snippet?: string;
}

export type ExternalSearchServiceId =
  | 'google_maps'
  | 'brave_search'
  | 'google_search'
  | 'perplexity_search'
  | 'serpapi';

export interface DirectExternalServiceLink {
  service: ExternalSearchServiceId;
  label: string;
  url: string;
  mode:
    | 'place_search'
    | 'directions'
    | 'web_search'
    | 'image_search'
    | 'news_search'
    | 'api_powered'
    | 'reference';
  requiresApiKey?: boolean;
  note?: string;
}

export interface ImageSearchResult {
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  pageUrl: string;
  source: string;
  width?: number;
  height?: number;
  originType?: 'web_search' | 'ai_generated';
}

export interface VisualChartPoint {
  label: string;
  value: number;
  displayValue?: string;
}

export interface VisualChartSpec {
  id: string;
  kind: 'bar' | 'line';
  title: string;
  subtitle?: string;
  unit?: string;
  data: VisualChartPoint[];
  sourceLabel?: string;
}

export interface VideoSearchResult {
  title: string;
  videoUrl: string;
  thumbnailUrl?: string;
  channel?: string;
  duration?: string;
  views?: string;
  source: string;
}

export interface GeneratedMediaItem {
  id: string;
  kind: 'image' | 'video';
  prompt: string;
  title: string;
  url: string;
  absoluteUrl?: string;
  createUrl?: string;
  mimeType: string;
  width: number;
  height: number;
  durationSec?: number;
  sizeBytes: number;
  generator: string;
}

export interface ReasoningStage {
  stage: string;
  status: 'completed' | 'skipped' | 'warning';
  durationMs: number;
  summary: string;
}

export interface ProviderHealth {
  modelId: ModelId;
  label: string;
  role: string;
  status: 'healthy' | 'degraded' | 'offline';
  requests: number;
  failures: number;
  avgLatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  lastError?: string;
  lastCheckedAt: string;
}

export interface RouterConfig {
  primaryModel: ModelId;
  fallbackModel: ModelId;
  autoRoute: boolean;
  enableCache: boolean;
  timeoutMs: number;
  maxRetries: number;
  offlineMode: boolean;
  executionMode?: 'auto' | 'web_search' | 'deep_research';
  preferSearchEngine?: boolean;
  preferredExternalProvider?: 'none' | 'openai-compatible' | 'ollama-local';
}

export interface PermissionSettings {
  webSearchGrounding: boolean;
  memoryEnabled: boolean;
  memoryAutoSuggest: boolean;
  voiceTranscription: boolean;
  textToSpeech: boolean;
  documentAnalysis: boolean;
  agentExecution: boolean;
  requireConfirmForDestructiveMemory: boolean;
  visionAnalysis?: boolean;
  creativeGeneration?: boolean;
  computerUse?: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action:
    | 'chat_inference'
    | 'deep_research'
    | 'memory_create'
    | 'memory_update'
    | 'memory_delete'
    | 'memory_clear_all'
    | 'memory_export'
    | 'permission_change'
    | 'router_config_change'
    | 'feedback_recorded'
    | 'audio_transcribe'
    | 'audio_tts'
    | 'provider_fallback'
    | 'document_ingest'
    | 'document_delete'
    | 'document_generate'
    | 'agent_execute'
    | 'agent_approve'
    | 'code_apply'
    | 'security_scan'
    | 'security_backup'
    | 'security_threat'
    | 'vision_analyze'
    | 'decision_analyze'
    | 'decision_save'
    | 'creative_generate'
    | 'paper_trade'
    | 'computer_use_action'
    | 'computer_use_approve'
    | 'computer_use_stop'
    | 'computer_use_blocked'
    | 'project_create'
    | 'project_delete'
    | 'library_upload'
    | 'library_delete'
    | 'code_execute'
    | 'image_generate'
    | 'image_edit'
    | 'session_pin'
    | 'session_archive'
    | 'session_duplicate';
  actor: 'user' | 'system_router' | 'self_check' | 'agent_engine';
  status: 'allowed' | 'blocked' | 'fallback' | 'error';
  detail: string;
  modelUsed?: ModelId;
  latencyMs?: number;
  tokensUsed?: number;
}

export interface AttachmentInput {
  name: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  attachments?: Array<{ name: string; mimeType: string; sizeBytes: number }>;
  language?: LanguageAnalysis;
  routing?: RoutingDecision;
  reasoningStages?: ReasoningStage[];
  reasoningSummary?: string;
  reasoningPlanSummary?: {
    strategy: string;
    subproblemCount: number;
    perspectives: string[];
  };
  selfCheck?: SelfCheckReport;
  multiAiConsensus?: MultiAiConsensusResult;
  sources?: GroundingSource[];
  externalLinks?: DirectExternalServiceLink[];
  images?: ImageSearchResult[];
  charts?: VisualChartSpec[];
  visualNotice?: string;
  videos?: VideoSearchResult[];
  generatedMedia?: GeneratedMediaItem[];
  recalledMemories?: Array<{ id: string; title: string; category: MemoryCategory; score: number }>;
  modelUsed?: ModelId;
  latencyMs?: number;
  tokensUsed?: number;
  cached?: boolean;
  fallbackUsed?: boolean;
  error?: string;
  memorySuggestion?: MemorySuggestionCandidate;
  tokenOptimizationNote?: string;
  androidActionPlan?: AndroidCapabilityRequest;
  suggestedFollowUps?: string[];
  agentExecution?: AgentTask;
  editedAt?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  projectId?: string;
  pinned?: boolean;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  rollingSummary?: string;
  summarizedUpToCount?: number;
}

export interface CodeExecutionRequest {
  language: 'python' | 'javascript' | 'typescript' | 'bash' | 'shell' | 'json';
  code: string;
  timeoutMs?: number;
  args?: string[];
  projectId?: string;
  stdin?: string;
}

export interface CodeExecutionResult {
  id: string;
  language: string;
  code: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  success: boolean;
  error?: string;
  debuggingAdvice?: string;
  suggestedFix?: string;
  timestamp: string;
  executedFile?: string;
}

// Phase 4: Deep Web Research Intelligence
export type ResearchMode =
  | 'quick'
  | 'standard'
  | 'deep'
  | 'academic'
  | 'technology'
  | 'news'
  | 'comparative';

export interface ResearchSourceQuality {
  title: string;
  url: string;
  domain: string;
  authorityScore: number;
  tier: 'primary' | 'authoritative' | 'secondary' | 'echo';
  corroboratedBy: number;
  publishedYear?: number;
  freshness?: 'current' | 'recent' | 'historical' | 'unknown';
  notes: string;
}

export interface VerifiedClaimMatrixEntry {
  claim: string;
  status: 'corroborated' | 'single_source' | 'disputed' | 'unverified';
  supportingDomains: string[];
  confidence: number;
}

export interface CrossWebsiteComparisonResult {
  query: string;
  domainsCompared: string[];
  websiteInsights?: Array<{
    domain: string;
    title: string;
    url: string;
    authorityScore: number;
    excerpt: string;
    stance: 'corroborating' | 'contrasting' | 'complementary';
  }>;
  aspects: Array<{
    topic: string;
    domainA: string;
    domainAValue: string;
    domainB: string;
    domainBValue: string;
    verdict: 'agreement' | 'divergence' | 'complementary' | 'contradiction';
  }>;
  consensusPoints: string[];
  divergencePoints: string[];
}

export interface ConflictingClaimDetail {
  id: string;
  topic: string;
  claimA: { source: string; domain: string; text: string };
  claimB: { source: string; domain: string; text: string };
  conflictType: 'factual_dispute' | 'outdated_discrepancy' | 'scope_difference' | 'interpretation';
  severity: 'high' | 'medium' | 'low';
  resolutionAdvice: string;
}

export interface NewsIntelligenceItem {
  id: string;
  headline: string;
  source: string;
  url: string;
  category: 'general' | 'tech' | 'markets' | 'science' | 'india' | 'global';
  publishedAt: string;
  summary: string;
  keyEntities: string[];
  credibilityScore: number;
}

export interface ExecutiveResearchSummary {
  researchId: string;
  overview: string;
  keyTakeaways: string[];
  practicalActionPoints: string[];
  criticalRisksOrUnknowns: string[];
  recommendedNextQuestions: string[];
}

export interface ResearchFollowUpQuestion {
  id: string;
  question: string;
  answer: string;
  answeredAt: string;
  additionalSources?: ResearchSourceQuality[];
}

export interface ResearchRecord {
  id: string;
  version?: '2.0';
  query: string;
  mode: ResearchMode;
  subQueries: string[];
  informationGaps?: string[];
  conflictingClaims?: string[];
  conflictDetails?: ConflictingClaimDetail[];
  comparisons?: CrossWebsiteComparisonResult;
  executiveSummary?: ExecutiveResearchSummary;
  followUps?: ResearchFollowUpQuestion[];
  outdatedWarning?: string;
  cachedHit?: boolean;
  report: string;
  sources: ResearchSourceQuality[];
  verifiedClaimsMatrix?: VerifiedClaimMatrixEntry[];
  hallucinationAudit?: HallucinationAuditReport;
  consensusScore?: number;
  pipelineStages?: Array<{ stage: string; status: 'completed' | 'warning'; detail: string }>;
  externalLinks?: DirectExternalServiceLink[];
  images?: ImageSearchResult[];
  videos?: VideoSearchResult[];
  selfCheck: SelfCheckReport;
  latencyMs: number;
  tokensUsed: number;
  createdAt: string;
}

// Phase 5 & V8: Voice Intelligence
export type VoicePreset =
  | 'Zephyr'
  | 'Puck'
  | 'Sulafat'
  | 'Kore'
  | 'Sadaltager'
  | 'Schedar'
  | 'Gacrux'
  | 'Rasalgethi'
  | 'Algenib'
  | 'Achernar'
  | 'Charon'
  | 'Fenrir'
  | 'Aoede'
  | 'Leda'
  | 'Algieba'
  | 'Iapetus'
  | 'Callirrhoe';

export type VoiceModId =
  | 'natural_assistant'
  | 'hindi_saathi'
  | 'hinglish_buddy'
  | 'news_anchor'
  | 'teacher_tutor'
  | 'translator_bridge'
  | 'executive_brief'
  | 'storyteller_calm'
  | 'coder_architect'
  | 'focus_whisper';

export interface VoicePreferences {
  voice: VoicePreset;
  voiceMod?: VoiceModId;
  speed: number;
  pitch?: number;
  style: string;
  autoDetectLanguage: boolean;
  continuousMode: boolean;
  vadAutoStop: boolean;
  silenceTimeoutMs: number;
  saveTranscriptHistory: boolean;
  retentionDays: number;
  latencyBudgetMs: number;
}

export interface VoiceTranscriptSegment {
  text: string;
  language: LanguageCode;
}

export interface VoiceHistoryEntry {
  id: string;
  userText: string;
  assistantText: string;
  detectedLanguage: LanguageCode;
  voiceMod?: VoiceModId;
  translatedText?: string;
  commandTriggered?: string;
  segments?: VoiceTranscriptSegment[];
  sources?: GroundingSource[];
  externalLinks?: DirectExternalServiceLink[];
  latencyMs?: number;
  providerUsed?: string;
  createdAt: string;
}

// Phase 6 & V7: Document Intelligence
export interface DocumentChunk {
  id: string;
  index: number;
  page: number;
  heading: string;
  text: string;
}

export interface ExtractedTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface DocumentEntity {
  type: 'person' | 'organization' | 'date' | 'amount' | 'clause' | 'metric';
  value: string;
  context: string;
}

export interface SpreadsheetColumnStats {
  column: string;
  numericCount: number;
  missingCount: number;
  inconsistentCount: number;
  min?: number;
  max?: number;
  mean?: number;
  sum?: number;
}

export interface SpreadsheetAnalysis {
  sheetName: string;
  sheetNames: string[];
  rowCount: number;
  columnCount: number;
  formulaCount: number;
  formulasSample: Array<{ cell: string; formula: string; value: string }>;
  missingCells: number;
  inconsistentColumns: string[];
  columnStats: SpreadsheetColumnStats[];
  chartSeries?: {
    label: string;
    values: Array<{ name: string; value: number }>;
  };
}

export interface DocumentDeepAnalysis {
  docId: string;
  generatedAt: string;
  contentHash: string;
  executiveSummary: string;
  keyPoints: string[];
  entities: DocumentEntity[];
  dates: string[];
  clauses: string[];
  contradictions: string[];
  spreadsheet?: SpreadsheetAnalysis;
  translatedSummary?: {
    targetLanguage: string;
    text: string;
  };
}

export interface GeneratedDocumentArtifact {
  id: string;
  title: string;
  format: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx';
  fileName: string;
  sizeBytes: number;
  sha256: string;
  verified: boolean;
  downloadUrl: string;
  workspaceId: string;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: 'pdf' | 'office' | 'spreadsheet' | 'text' | 'image';
  pageCount: number;
  extractedText: string;
  chunks: DocumentChunk[];
  tables: ExtractedTable[];
  summary: string;
  ocrConfidence?: number;
  workspaceId?: string;
  projectId?: string;
  contentHash?: string;
  parserUsed?: string;
  embeddedAssetsNote?: string;
  spreadsheet?: SpreadsheetAnalysis;
  analysis?: DocumentDeepAnalysis;
  createdAt: string;
}

// Phase 7: Autonomous Agent & Workflows
export type AgentRole =
  | 'research'
  | 'coding'
  | 'document'
  | 'learning'
  | 'planning'
  | 'data_analysis'
  | 'personal_assistant';

export type AgentModeId =
  | 'quick_agent'
  | 'research_agent'
  | 'coding_agent'
  | 'analysis_agent'
  | 'computer_agent'
  | 'deep_agent';

export type AgentIntentType =
  | 'simple_conversation'
  | 'complex_research'
  | 'coding_debugging'
  | 'educational'
  | 'data_analysis'
  | 'document_processing'
  | 'multi_step_operational'
  | 'creative'
  | 'computer_interaction'
  | 'external_tools';

export type AgentCompletionStatus =
  | 'COMPLETED'
  | 'PARTIALLY COMPLETED'
  | 'FAILED'
  | 'WAITING FOR USER APPROVAL';

export type AgentToolName =
  | 'web_search'
  | 'research_deep'
  | 'visual_intelligence'
  | 'natural_voice'
  | 'memory_lookup'
  | 'calculate'
  | 'document_analyze'
  | 'code_analyze'
  | 'data_analysis'
  | 'image_understanding'
  | 'image_generation'
  | 'computer_use'
  | 'android_device'
  | 'send_message'
  | 'modify_file'
  | 'financial_action'
  | 'publish_content'
  | 'create_memory_note'
  | 'external_api';

export type ApprovalCategory =
  | 'messaging'
  | 'file_mutation'
  | 'financial'
  | 'publishing'
  | 'sensitive_device'
  | 'memory_write'
  | 'computer_control'
  | 'security_setting';

export interface AgentStep {
  id: string;
  order: number;
  title: string;
  agentRole: AgentRole;
  tool: AgentToolName;
  fallbackTool?: AgentToolName;
  inputSummary: string;
  dependsOn?: string[];
  executionMode?: 'parallel' | 'sequential';
  timeoutMs?: number;
  idempotencyKey?: string;
  retryCount?: number;
  requiresApproval: boolean;
  approvalCategory?: ApprovalCategory;
  status: 'pending' | 'awaiting_approval' | 'running' | 'completed' | 'failed' | 'cancelled';
  output?: string;
  error?: string;
  recoveredFromError?: string;
  replanNote?: string;
  verificationCheck?: string;
  verifiedUrls?: string[];
  durationMs?: number;
}

export interface AgentVerificationReport {
  goalAchieved: boolean;
  completionStatus?: AgentCompletionStatus;
  completedCount: number;
  pendingCount: number;
  failedCount: number;
  skippedCount?: number;
  recoveredCount?: number;
  unavailableCount: number;
  checks?: Array<{ name: string; passed: boolean; detail: string }>;
  summary: string;
}

export interface MultiAgentExchange {
  fromAgent: AgentRole;
  toAgent: AgentRole;
  message: string;
  timestamp: string;
  phase: 'plan' | 'execute' | 'review';
}

export interface MultiAgentCollaborationPlan {
  taskId: string;
  goal: string;
  leadAgent: AgentRole;
  squad: Array<{ role: AgentRole; responsibility: string }>;
  exchanges: MultiAgentExchange[];
}

export interface FormAssistantField {
  id: string;
  label: string;
  fieldType: 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea';
  suggestedValue: string;
  confidence: number;
  rationale: string;
  userApproved?: boolean;
}

export interface FormAssistantAnalysis {
  formName: string;
  targetUrl?: string;
  detectedFields: FormAssistantField[];
  status: 'draft' | 'ready' | 'submitted';
}

export interface FileOrganizerAction {
  id: string;
  action: 'move' | 'rename' | 'archive' | 'group_by_type' | 'delete_temp';
  sourcePath: string;
  targetPath: string;
  rationale: string;
  risk: 'low' | 'medium' | 'high';
  approved?: boolean;
}

export interface FileOrganizerPlan {
  targetDirectory: string;
  proposedActions: FileOrganizerAction[];
  status: 'planned' | 'executing' | 'completed';
}

export interface EmailAssistantDraft {
  id: string;
  subject: string;
  recipients: string[];
  tone: 'professional' | 'concise' | 'persuasive' | 'friendly' | 'hindi_english_formal';
  body: string;
  keyPointsCovered: string[];
  suggestedFollowUps: string[];
  status: 'draft' | 'approved' | 'sent';
}

export interface ScheduledAgentTask {
  id: string;
  title: string;
  cronOrInterval: string;
  nextRunAt: string;
  lastRunAt?: string;
  enabled: boolean;
  goal: string;
  approvalRequired: boolean;
  lastStatus?: 'success' | 'failed' | 'pending';
  lastOutput?: string;
  createdAt: string;
}

export interface AgentTask {
  id: string;
  goal: string;
  mode?: AgentModeId;
  intentType?: AgentIntentType;
  intentConfidence?: number;
  intentRationale?: string;
  status: 'planned' | 'awaiting_approval' | 'running' | 'interrupted' | 'completed' | 'failed' | 'cancelled';
  steps: AgentStep[];
  collaborationLog?: MultiAgentExchange[];
  multiAgentRoles?: AgentRole[];
  replanCount?: number;
  replanNotes?: string[];
  recoveredErrors?: string[];
  verifiedUrls?: string[];
  sessionId?: string;
  messageId?: string;
  finalSummary?: string;
  verificationReport?: AgentVerificationReport;
  maxSteps?: number;
  executionTimeLimitMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  goalTemplate: string;
  enabled: boolean;
  lastRunAt?: string;
}

// Phase 8 & V6: Coding Intelligence & Multi-Language Studio
export type SupportedCodeLanguage =
  | 'kotlin'
  | 'java'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'cpp'
  | 'html'
  | 'css'
  | 'sql'
  | 'other';

export interface CodeQualityFinding {
  id: string;
  severity: 'high' | 'medium' | 'low';
  kind: 'duplication' | 'performance' | 'error_handling' | 'maintainability';
  location: string;
  title: string;
  suggestion: string;
}

export interface StackTraceFrame {
  raw: string;
  file?: string;
  line?: number;
  symbol?: string;
}

export interface StackTraceAnalysis {
  runtime: 'node_ts' | 'jvm_kotlin' | 'python' | 'unknown';
  errorType: string;
  message: string;
  frames: StackTraceFrame[];
  rootCauseHint: string;
  suggestedFixSteps: string[];
}

export interface AndroidAnalysisReport {
  isAndroidFile: boolean;
  artifactType: 'kotlin_compose' | 'gradle' | 'manifest' | 'none';
  detectedFeatures: string[];
  permissionsFound: string[];
  recommendations: string[];
  apkGenerationNote: string;
}

export interface ArchitectureSummary {
  totalFiles: number;
  languages: Record<string, number>;
  modules: Array<{ area: string; fileCount: number; sampleFiles: string[] }>;
  topDependencies: string[];
  edgeCount: number;
}

export type CodingWorkflowStage =
  | 'understand'
  | 'inspect'
  | 'plan'
  | 'generate'
  | 'apply'
  | 'build'
  | 'test'
  | 'verify'
  | 'report';

export interface CodeChangeRecord {
  id: string;
  filePath: string;
  summary: string;
  previousContent: string;
  updatedContent: string;
  appliedAt: string;
}

export type BuilderKind = 'website' | 'android' | 'ui_ux';

export interface BuilderProjectFile {
  path: string;
  language: SupportedCodeLanguage | 'xml' | 'json' | 'markdown';
  content: string;
}

export interface UiUxDesignTokenSpec {
  themeName: string;
  palette: Array<{ name: string; hex: string; role: string }>;
  typography: { displayFont: string; bodyFont: string; monoFont: string };
  screens: Array<{ name: string; purpose: string; keyComponents: string[] }>;
  accessibilityNotes: string[];
}

export interface BuilderProjectBundle {
  id: string;
  kind: BuilderKind;
  projectName: string;
  slug: string;
  summary: string;
  files: BuilderProjectFile[];
  previewHtml?: string;
  designTokens?: UiUxDesignTokenSpec;
  buildInstructions: string[];
  createdAt: string;
}

export interface AutomatedTestResult {
  passed: boolean;
  runner: string;
  totalTests: number;
  passedCount: number;
  failedCount: number;
  durationMs: number;
  cases: Array<{ name: string; status: 'pass' | 'fail'; detail?: string }>;
  rawOutput: string;
}

export interface GitStatusReport {
  isGitRepo: boolean;
  branch: string;
  clean: boolean;
  modifiedFiles: string[];
  untrackedFiles: string[];
  recentCommits: Array<{ hash: string; message: string }>;
  sandboxFilesCount: number;
  suggestedCommitMessage: string;
}

// Phase 9: Education & Tutor
export interface TopicMastery {
  id: string;
  subject: string;
  topic: string;
  masteryScore: number;
  attempts: number;
  intervalDays: number;
  nextReviewAt: string;
  lastMistakeNote?: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
}

export interface StudyPlanItem {
  id: string;
  subject: string;
  topic: string;
  targetDate: string;
  durationMinutes: number;
  completed: boolean;
}

export interface SmartNoteRecord {
  id: string;
  subject: string;
  topic: string;
  title: string;
  summary: string;
  keyPoints: string[];
  formulas: string[];
  flashcards: Array<{ front: string; back: string }>;
  markdown: string;
  createdAt: string;
}

export interface MathSolveResult {
  expressionOrProblem: string;
  verifiedNumericResult?: string;
  steps: string[];
  finalAnswer: string;
  commonMistakeWarning: string;
  practiceProblem: string;
}

// Phase 10 & V10: Security Intelligence
export interface SecurityFinding {
  id: string;
  severity: 'high' | 'medium' | 'low' | 'info';
  category: string;
  location: string;
  title: string;
  evidence: string;
  remediation: string;
}

export interface SecurityScanReport {
  id: string;
  scannedAt: string;
  filesScanned: number;
  findings: SecurityFinding[];
  postureSummary: string;
}

export interface SecurityThreatEvent {
  id: string;
  timestamp: string;
  severity: 'high' | 'medium' | 'low';
  category:
    | 'rate_limit'
    | 'path_traversal'
    | 'malicious_upload'
    | 'prompt_injection'
    | 'origin_violation'
    | 'auth_failure'
    | 'permission_block';
  source: string;
  detail: string;
  blocked: boolean;
}

export interface DependencyRiskFinding {
  packageName: string;
  versionSpec: string;
  risk: 'high' | 'medium' | 'low' | 'info';
  reason: string;
}

export interface SecurityBackupManifest {
  id: string;
  createdAt: string;
  sha256: string;
  itemCount: number;
  encryptedMemoryCount: number;
  fileName: string;
}

// V9: Computer Vision Intelligence
export type VisionAnalysisMode =
  | 'general'
  | 'objects'
  | 'ocr'
  | 'diagram_math'
  | 'compare'
  | 'ui_screenshot'
  | 'chart_graph'
  | 'specialized';

export type VisionSpecializedDomain =
  | 'none'
  | 'plant'
  | 'component'
  | 'product'
  | 'vehicle'
  | 'educational';

export interface VisionBoundingBox {
  label: string;
  confidence?: number;
  uncertain?: boolean;
  box2d: [number, number, number, number]; // normalized [ymin, xmin, ymax, xmax] 0-1000
  note?: string;
}

export interface VisionKeyValueField {
  key: string;
  value: string;
}

export interface VisionComparisonDiff {
  added: string[];
  removed: string[];
  changed: string[];
  unchanged: string[];
}

export interface VisionRecord {
  id: string;
  title: string;
  mode: VisionAnalysisMode;
  domain: VisionSpecializedDomain;
  imageWidth?: number;
  imageHeight?: number;
  thumbnailDataUrl?: string;
  summary: string;
  visibleFacts: string[];
  uncertainObservations: string[];
  ocrText?: string;
  ocrLanguage?: LanguageCode;
  structuredData?: VisionKeyValueField[];
  stepByStepBreakdown?: string[];
  comparisonDiffs?: VisionComparisonDiff;
  suggestedFollowUps?: string[];
  objects: VisionBoundingBox[];
  objectCounts: Record<string, number>;
  disclaimer?: string;
  modelUsed?: string;
  latencyMs: number;
  savedToMemory?: boolean;
  createdAt: string;
}

// V11: Evidence-Based Decision Intelligence
export interface DecisionCriterion {
  id: string;
  name: string;
  weight: number; // 1-10
}

export interface DecisionOption {
  id: string;
  name: string;
  description: string;
  pros: string[];
  cons: string[];
  estimatedCost: string;
  dependencies: string[];
  limitations: string[];
  scores: Record<string, number>; // criterionId -> 1..10
  weightedScore?: number;
}

export interface DecisionScenario {
  caseType: 'best' | 'expected' | 'worst';
  summary: string;
  keyDrivers: string[];
  likelihoodNote: string;
}

export interface DecisionOutcomeRecord {
  id: string;
  recordedAt: string;
  chosenOptionId: string;
  actualOutcome: string;
  assumptionAccuracy: 'accurate' | 'partially_accurate' | 'missed';
  lessonsLearned: string;
}

export interface DecisionAnalysisRecord {
  id: string;
  title: string;
  question: string;
  objective: string;
  constraints: string[];
  criteria: DecisionCriterion[];
  options: DecisionOption[];
  recommendedOptionId: string;
  facts: string[];
  assumptions: string[];
  userPreferences: string[];
  uncertainties: string[];
  missingInformation: string[];
  evidenceSources: GroundingSource[];
  contradictionFlags: string[];
  scenarios: DecisionScenario[];
  nextSteps: string[];
  explanationMarkdown: string;
  outcomes: DecisionOutcomeRecord[];
  savedToMemoryId?: string;
  linkedAgentTaskId?: string;
  createdAt: string;
  updatedAt: string;
}

// V12: AI Creative Studio
export type CreativeProviderId =
  | 'local-image-synth'
  | 'local-video-synth'
  | 'gemini-image'
  | 'gemini-image-hd'
  | 'gemini-video-omni'
  | 'gemini-tts'
  | 'lyria-music'
  | 'gemini-script'
  | 'local-canvas-editor';

export type CreativeAssetType =
  | 'image'
  | 'video'
  | 'audio'
  | 'music'
  | 'script'
  | 'storyboard'
  | 'subtitles'
  | 'presentation';

export interface CreativeStoryboardScene {
  sceneNumber: number;
  title: string;
  visualPrompt: string;
  narrationText: string;
  dialogueText?: string;
  cameraDirection: string;
  durationSec: number;
  startSec: number;
  endSec: number;
}

export interface CreativeAsset {
  id: string;
  type: CreativeAssetType;
  title: string;
  provider: CreativeProviderId;
  modelId: string;
  aiGenerated: boolean;
  mimeType: string;
  fileName: string;
  downloadUrl?: string;
  createUrl?: string;
  dataUrlPreview?: string;
  textContent?: string;
  durationSec?: number;
  sizeBytes: number;
  sha256: string;
  validated: boolean;
  status: 'ready' | 'interrupted' | 'failed';
  error?: string;
  createdAt: string;
}

export interface CreativeProject {
  id: string;
  title: string;
  concept: string;
  language: LanguageCode;
  stylePreset: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  characterGuide?: string;
  scenes: CreativeStoryboardScene[];
  assets: CreativeAsset[];
  srtContent?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreativeCostEstimate {
  provider: CreativeProviderId;
  modelId: string;
  billingTier: 'free_tier' | 'paid_key_required';
  estimatedUsdRange: string;
  summary: string;
  requiresPaidKeyConfirmation: boolean;
}

// Phase 11: Indian Market Intelligence & Paper Trading
export interface PaperOrder {
  id: string;
  symbol: string;
  exchange: 'NSE' | 'BSE';
  side: 'BUY' | 'SELL';
  quantity: number;
  priceInr: number;
  totalInr: number;
  note: string;
  simulated: true;
  createdAt: string;
}

export interface PaperPosition {
  symbol: string;
  exchange: 'NSE' | 'BSE';
  quantity: number;
  avgPriceInr: number;
  lastReferencePriceInr: number;
}

export interface PaperPortfolioState {
  initialCapitalInr: number;
  cashBalanceInr: number;
  positions: PaperPosition[];
  orders: PaperOrder[];
  watchlist: string[];
}

// V13: Autonomous Computer Intelligence
export type ComputerActionType =
  | 'navigate'
  | 'screenshot'
  | 'inspect_ui'
  | 'click'
  | 'type'
  | 'scroll'
  | 'press_key'
  | 'list_files'
  | 'read_file'
  | 'write_file'
  | 'delete_file'
  | 'code_inspect'
  | 'unsupported_desktop';

export type ComputerRiskLevel = 'safe' | 'requires_approval' | 'blocked' | 'unsupported';

export type ComputerApprovalCategory =
  | 'delete_file'
  | 'send_message'
  | 'publish_content'
  | 'make_purchase'
  | 'change_security_settings'
  | 'irreversible_action';

export interface ComputerCapabilityStatus {
  browserAutomationSupported: boolean;
  browserRuntimeDetail: string;
  sandboxFileManagementSupported: boolean;
  sandboxRoot: string;
  codingEnvironmentSupported: boolean;
  nativeDesktopGuiSupported: boolean;
  nativeDesktopDetail: string;
  emergencyStopped: boolean;
}

export interface ComputerUiElement {
  id: string;
  role: 'button' | 'input' | 'link' | 'menu' | 'form' | 'heading' | 'text' | 'checkbox' | 'select' | 'window';
  label: string;
  selector?: string;
  value?: string;
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
  clickable: boolean;
  riskTag?: ComputerApprovalCategory;
}

export interface ComputerScreenAnalysis {
  applicationName: string;
  screenTitle: string;
  layoutSummary: string;
  detectedElements: ComputerUiElement[];
  visibleTextSummary: string;
  changesSincePrevious: string[];
  uncertainties: string[];
  analysisSource: 'gemini_multimodal' | 'chromium_dom_inspector' | 'hybrid';
}

export interface ComputerActionVerification {
  verified: boolean;
  summary: string;
  urlChanged: boolean;
  domChanged: boolean;
  screenshotHashChanged: boolean;
  beforeHash: string;
  afterHash: string;
  beforeUrl: string;
  afterUrl: string;
}

export interface ComputerUseStep {
  id: string;
  order: number;
  title: string;
  action: ComputerActionType;
  targetUrl?: string;
  targetSelector?: string;
  targetLabel?: string;
  textInput?: string;
  scrollDeltaY?: number;
  filePath?: string;
  riskLevel: ComputerRiskLevel;
  requiresApproval: boolean;
  approvalCategory?: ComputerApprovalCategory;
  approvalReason?: string;
  approved?: boolean;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled' | 'unsupported';
  output?: string;
  error?: string;
  verification?: ComputerActionVerification;
  retryCount?: number;
  durationMs?: number;
}

export interface ComputerUseTask {
  id: string;
  goal: string;
  targetEnvironment: 'browser' | 'files' | 'coding' | 'mixed' | 'native_desktop';
  targetUrl?: string;
  status: 'planned' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled' | 'interrupted' | 'unsupported';
  steps: ComputerUseStep[];
  unsupportedReason?: string;
  memoryHints?: string[];
  finalSummary?: string;
  savedToMemoryId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComputerSessionSnapshot {
  sessionId: string;
  url: string;
  title: string;
  viewport: { width: number; height: number };
  screenshotBase64: string;
  screenshotHash: string;
  domSignature: string;
  elements: ComputerUiElement[];
  visibleTextExcerpt: string;
  analysis?: ComputerScreenAnalysis;
  lastVerification?: ComputerActionVerification;
  capturedAt: string;
}

export interface ComputerScreenError {
  id: string;
  type: 'http_error' | 'form_validation' | 'crash_dialog' | 'missing_element' | 'permission_denied' | 'network_timeout';
  message: string;
  selector?: string;
  detectedAt: string;
  suggestedFix: string;
  severity: 'high' | 'medium' | 'low';
}

export interface ComputerActivityLogEntry {
  id: string;
  taskId?: string;
  action: ComputerActionType;
  target: string;
  status: 'success' | 'failed' | 'blocked_approval' | 'reverted';
  timestamp: string;
  durationMs?: number;
  details: string;
  screenshotThumbnail?: string;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  description: string;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export type LibraryItemKind = 'document' | 'image' | 'research' | 'ai_output' | 'answer';

export interface LibraryItem {
  id: string;
  kind: LibraryItemKind;
  title: string;
  content?: string;
  summary?: string;
  mimeType?: string;
  fileName?: string;
  sizeBytes?: number;
  storedFilePath?: string;
  documentId?: string;
  mediaUrl?: string;
  researchId?: string;
  projectId?: string;
  sourceSessionId?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OmegaxPersistentState {
  sessions: ChatSession[];
  projects?: WorkspaceProject[];
  libraryItems?: LibraryItem[];
  memories: MemoryItem[];
  memoryProjects: MemoryProject[];
  feedback: FeedbackEntry[];
  auditLogs: AuditLogEntry[];
  routerConfig: RouterConfig;
  permissions: PermissionSettings;
  providerHealth: Record<ModelId, ProviderHealth>;
  researchHistory: ResearchRecord[];
  voiceHistory: VoiceHistoryEntry[];
  voicePreferences?: VoicePreferences;
  documents: DocumentRecord[];
  generatedDocuments?: GeneratedDocumentArtifact[];
  agentTasks: AgentTask[];
  workflows: WorkflowTemplate[];
  scheduledTasks?: ScheduledAgentTask[];
  codeChanges: CodeChangeRecord[];
  codeExecutionHistory?: CodeExecutionResult[];
  topicMastery: TopicMastery[];
  studyPlan: StudyPlanItem[];
  securityScans: SecurityScanReport[];
  securityThreats?: SecurityThreatEvent[];
  securityBackups?: SecurityBackupManifest[];
  visionHistory?: VisionRecord[];
  decisions?: DecisionAnalysisRecord[];
  creativeProjects?: CreativeProject[];
  computerUseTasks?: ComputerUseTask[];
  computerActivityLogs?: ComputerActivityLogEntry[];
  computerEmergencyStopped?: boolean;
  paperPortfolio: PaperPortfolioState;
  reminders?: Array<{ id: string; title: string; dueTime: string; completed: boolean }>;
  calendarEvents?: Array<{ id: string; title: string; date: string; time: string; category: string }>;
  platformConfig?: {
    activePersonaId: string;
    enabledPlugins: string[];
    workspaces: Array<{ id: string; name: string; description: string; sessionCount: number }>;
    lastSyncedAt?: string;
  };
}

