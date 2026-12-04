import type { Dataset, DatasetProfile, RecommendedChartSpec } from "../analytics.ts";
import type { ChatMessageRecord, DataStoryStructure } from "../store.ts";

export type AnalysisOrigin = "calculated" | "ai-assisted";

export interface ProviderDescriptor {
  id: string;
  name: string;
  mode: AnalysisOrigin;
  configured: boolean;
  description: string;
}

export interface ProviderContext {
  title: string;
  dataset?: Dataset | undefined;
  profile?: DatasetProfile | undefined;
  text?: string | undefined;
  history?: ChatMessageRecord[] | undefined;
}

export interface AnalysisOutput {
  content: string;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
}

export interface StoryOutput {
  story: DataStoryStructure;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
}

export interface QuestionAnswerOutput {
  content: string;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
  chart?: RecommendedChartSpec | undefined;
  evidenceUsed: string[];
}

export interface InsightProvider {
  readonly id: string;
  readonly name: string;
  readonly mode: AnalysisOrigin;
  readonly description: string;
  isConfigured(): boolean;
  analyze(ctx: ProviderContext): Promise<AnalysisOutput>;
  generateStory(ctx: ProviderContext): Promise<StoryOutput>;
  answerQuestion(
    prompt: string,
    ctx: ProviderContext,
    mode: "chat" | "report" | "recommendation",
  ): Promise<QuestionAnswerOutput>;
}
