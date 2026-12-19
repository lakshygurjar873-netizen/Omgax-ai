import { TaskCategory } from './types';

export type ExecutionModeId = 'auto' | 'web_search' | 'deep_research';

export interface ActivityContext {
  executionMode: ExecutionModeId;
  category: TaskCategory;
  isWeather?: boolean;
  isNews?: boolean;
  isCoding?: boolean;
  isImageGeneration?: boolean;
  isDocumentAnalysis?: boolean;
  isDeepResearch?: boolean;
  isWebSearch?: boolean;
}

export type ActivityStageKey =
  | 'init'
  | 'understanding_question'
  | 'understanding_request'
  | 'planning_task'
  | 'analyzing_files'
  | 'understanding_code'
  | 'analyzing_project'
  | 'identifying_issues'
  | 'writing_code'
  | 'running_code'
  | 'debugging_errors'
  | 'building_android'
  | 'testing_app'
  | 'understanding_image'
  | 'creating_image'
  | 'generating_image'
  | 'editing_image'
  | 'refining_image'
  | 'analyzing_camera'
  | 'understanding_screen'
  | 'reading_document'
  | 'extracting_document'
  | 'analyzing_document'
  | 'planning_research'
  | 'researching_sources'
  | 'analyzing_research'
  | 'cross_checking'
  | 'preparing_report'
  | 'checking_weather'
  | 'searching_weather_sources'
  | 'comparing_forecasts'
  | 'searching_web'
  | 'searching_multiple_sites'
  | 'reviewing_recent_info'
  | 'comparing_sources'
  | 'verifying_facts'
  | 'preparing_results'
  | 'preparing_answer';

const ACTIVITY_LABELS: Record<ActivityStageKey, string> = {
  init: 'Understanding your question...',
  understanding_question: 'Understanding your question...',
  understanding_request: 'Understanding your request...',
  planning_task: 'Planning the task...',
  analyzing_files: 'Analyzing project files...',
  understanding_code: 'Understanding your code...',
  analyzing_project: 'Analyzing project structure...',
  identifying_issues: 'Identifying potential issues...',
  writing_code: 'Writing code...',
  running_code: 'Running code...',
  debugging_errors: 'Debugging errors...',
  building_android: 'Building Android application...',
  testing_app: 'Testing application...',
  understanding_image: 'Understanding image requirements...',
  creating_image: 'Creating your image...',
  generating_image: 'Generating image...',
  editing_image: 'Editing image...',
  refining_image: 'Refining visual details...',
  analyzing_camera: 'Analyzing camera frames...',
  understanding_screen: 'Understanding screen content...',
  reading_document: 'Reading document...',
  extracting_document: 'Extracting relevant information...',
  analyzing_document: 'Analyzing document content...',
  planning_research: 'Planning research...',
  researching_sources: 'Researching multiple sources...',
  analyzing_research: 'Analyzing collected information...',
  cross_checking: 'Cross-checking findings...',
  preparing_report: 'Preparing research report...',
  checking_weather: 'Checking weather location...',
  searching_weather_sources: 'Searching multiple weather sources...',
  comparing_forecasts: 'Comparing forecast data...',
  searching_web: 'Searching the web...',
  searching_multiple_sites: 'Searching multiple websites...',
  reviewing_recent_info: 'Reviewing recent information...',
  comparing_sources: 'Comparing information across sources...',
  verifying_facts: 'Verifying important facts...',
  preparing_results: 'Preparing results...',
  preparing_answer: 'Preparing your answer...',
};

export function getActivityMessage(stage: ActivityStageKey): string {
  return ACTIVITY_LABELS[stage] ?? 'Preparing your answer...';
}

export function getInitialActivityForContext(ctx: ActivityContext): string {
  if (ctx.isImageGeneration) return getActivityMessage('understanding_image');
  if (ctx.isDocumentAnalysis) return getActivityMessage('reading_document');
  if (ctx.isDeepResearch || ctx.executionMode === 'deep_research') {
    return getActivityMessage('planning_research');
  }
  if (ctx.isWeather) return getActivityMessage('checking_weather');
  if (ctx.isNews || ctx.isWebSearch || ctx.executionMode === 'web_search') {
    return getActivityMessage('searching_web');
  }
  if (ctx.isCoding || ctx.category === 'coding') {
    return getActivityMessage('understanding_code');
  }
  return getActivityMessage('understanding_question');
}

export function getFinalSynthesisActivityForContext(ctx: ActivityContext): string {
  if (ctx.isImageGeneration) return getActivityMessage('refining_image');
  if (ctx.isDocumentAnalysis) return getActivityMessage('analyzing_document');
  if (ctx.isDeepResearch || ctx.executionMode === 'deep_research') {
    return getActivityMessage('preparing_report');
  }
  if (ctx.isCoding || ctx.category === 'coding') {
    return getActivityMessage('writing_code');
  }
  return getActivityMessage('preparing_answer');
}
