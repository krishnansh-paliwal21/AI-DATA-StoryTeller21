import { buildDatasetContextForAI, computeProfile } from "../analytics.ts";
import {
  answerDatasetQuestion,
  GEMINI_MODEL,
  generateDatasetAnalysis,
  generateStructuredDataStory,
  isGeminiConfigured,
} from "../gemini.ts";
import type {
  AnalysisOutput,
  InsightProvider,
  ProviderContext,
  QuestionAnswerOutput,
  StoryOutput,
} from "./types.ts";

/**
 * Optional Gemini AI provider plugin.
 * Only used when GEMINI_API_KEY is configured and explicitly requested.
 * Another approved provider (OpenAI, Anthropic, Ollama, etc.) can implement
 * the same InsightProvider interface and register in registry.ts.
 */
export class OptionalGeminiProvider implements InsightProvider {
  readonly id = "gemini";
  readonly name = `Google Gemini (${GEMINI_MODEL})`;
  readonly mode = "ai-assisted" as const;
  readonly description =
    "Optional external AI narrative provider via @google/genai when GEMINI_API_KEY is configured.";

  isConfigured(): boolean {
    return isGeminiConfigured();
  }

  async analyze(ctx: ProviderContext): Promise<AnalysisOutput> {
    const context = buildDatasetContextForAI(ctx.title, ctx.dataset, ctx.text);
    const content = await generateDatasetAnalysis(context);
    return {
      content,
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
    };
  }

  async generateStory(ctx: ProviderContext): Promise<StoryOutput> {
    const profile = ctx.dataset ? (ctx.profile ?? computeProfile(ctx.dataset)) : undefined;
    const context = buildDatasetContextForAI(ctx.title, ctx.dataset, ctx.text);
    const story = await generateStructuredDataStory(context, ctx.dataset, profile);
    return {
      story,
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
    };
  }

  async answerQuestion(
    prompt: string,
    ctx: ProviderContext,
    mode: "chat" | "report" | "recommendation",
  ): Promise<QuestionAnswerOutput> {
    const profile = ctx.dataset ? (ctx.profile ?? computeProfile(ctx.dataset)) : undefined;
    const context = ctx.dataset || ctx.text
      ? buildDatasetContextForAI(ctx.title, ctx.dataset, ctx.text, prompt)
      : "No dataset or document is attached. Ask the user to upload a file.";
    const result = await answerDatasetQuestion({
      prompt,
      datasetContext: context,
      history: ctx.history ?? [],
      mode,
      ...(ctx.dataset ? { dataset: ctx.dataset } : {}),
      ...(profile ? { profile } : {}),
    });

    return {
      content: result.content,
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
      chart: result.chart,
      evidenceUsed: ["computed dataset profile", "external AI synthesis"],
    };
  }
}
