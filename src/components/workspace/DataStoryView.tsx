import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lightbulb,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartPreview } from "./ChartPreview";
import type { AnalysisOrigin, DataStory, Dataset } from "@/lib/workspace/models";

export function DataStoryView({
  story,
  dataset,
  fileId,
  origin = "calculated",
  providerName,
}: {
  story: DataStory;
  dataset?: Dataset | undefined;
  fileId?: string | undefined;
  origin?: AnalysisOrigin | undefined;
  providerName?: string | undefined;
}) {
  const isCalculated = origin === "calculated";
  return (
    <article className="space-y-6">
      <header className="border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-primary">
            Data Story
          </span>
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
              isCalculated
                ? "border-primary/35 bg-primary/10 text-primary"
                : "border-border-strong bg-elevated text-foreground"
            }`}
          >
            {isCalculated ? "Calculated from Dataset" : "AI-Assisted Explanation"}
            {providerName ? ` · ${providerName}` : ""}
          </span>
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-foreground">
          {story.title}
        </h2>
        {story.subtitle && (
          <p className="mt-1.5 text-sm text-muted-foreground">{story.subtitle}</p>
        )}
      </header>

      {story.introduction && (
        <section className="space-y-2">
          <h3 className="font-display text-base font-semibold text-foreground">
            Introduction &amp; Dataset Overview
          </h3>
          <p className="text-sm leading-relaxed text-muted-foreground">{story.introduction}</p>
        </section>
      )}

      {story.numericalEvidence.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-display text-base font-semibold text-foreground">
            Supporting Numerical Evidence
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {story.numericalEvidence.map((item, idx) => (
              <div
                key={`${item.metric}-${idx}`}
                className="rounded-xl border border-border bg-elevated/50 p-3.5"
              >
                <div className="text-xs text-subtle">{item.metric}</div>
                <div className="mt-1 font-display text-xl font-semibold text-primary">
                  {item.value}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{item.context}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {story.keyFindings.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
            <Lightbulb className="size-4 text-primary" /> Key Findings
          </h3>
          <div className="space-y-2.5">
            {story.keyFindings.map((finding, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-surface p-4"
              >
                <div className="text-sm font-semibold text-foreground">
                  {idx + 1}. {finding.headline}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{finding.detail}</p>
                {finding.evidence && (
                  <div className="mt-2 inline-block rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs text-primary">
                    Evidence: {finding.evidence}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {story.trendsAndPatterns.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
            <TrendingUp className="size-4 text-primary" /> Important Trends &amp; Patterns
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {story.trendsAndPatterns.map((trend, idx) => (
              <div key={idx} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold text-foreground">{trend.title}</div>
                  {trend.metric && (
                    <span className="shrink-0 rounded-md bg-elevated px-2 py-0.5 text-xs font-medium text-primary">
                      {trend.metric}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">{trend.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {dataset && story.recommendedCharts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-foreground">
              Supporting Visualizations
            </h3>
            {fileId && (
              <Button asChild size="sm" variant="outline">
                <Link to="/visualizer" search={{ file: fileId }}>
                  Open in Visualizer <ArrowUpRight className="size-3.5" />
                </Link>
              </Button>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {story.recommendedCharts.slice(0, 2).map((spec) => (
              <div
                key={spec.id}
                className="rounded-xl border border-border bg-background/80 p-4"
              >
                <div className="mb-1 text-sm font-semibold text-foreground">{spec.title}</div>
                <p className="mb-3 text-xs text-muted-foreground">{spec.reason}</p>
                <ChartPreview dataset={dataset} type={spec.type} x={spec.x} y={spec.y} />
              </div>
            ))}
          </div>
        </section>
      )}

      {story.anomaliesAndRisks.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
            <AlertTriangle className="size-4 text-primary" /> Anomalies &amp; Caveats
          </h3>
          <div className="space-y-2">
            {story.anomaliesAndRisks.map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border-strong bg-elevated/40 p-3.5 text-sm"
              >
                <span className="font-medium text-foreground">{item.observation}:</span>{" "}
                <span className="text-muted-foreground">{item.impact}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {(story.conclusions || story.recommendations.length > 0) && (
        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
            <CheckCircle2 className="size-4 text-primary" /> Conclusions &amp; Recommendations
          </h3>
          {story.conclusions && (
            <p className="text-sm leading-relaxed text-muted-foreground">{story.conclusions}</p>
          )}
          {story.recommendations.length > 0 && (
            <div className="space-y-2">
              {story.recommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3.5"
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      rec.priority === "high"
                        ? "bg-primary/20 text-primary"
                        : "bg-elevated text-muted-foreground"
                    }`}
                  >
                    {rec.priority}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-foreground">{rec.action}</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{rec.rationale}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </article>
  );
}
