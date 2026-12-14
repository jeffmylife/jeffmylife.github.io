import { ArticleLayout } from "@/components/editorial/ArticleLayout";

export default function ResearchLoading() {
  return (
    <ArticleLayout
      header={
        <p role="status" className="font-mono text-xs text-muted">
          Loading research article…
        </p>
      }
    >
      <div aria-hidden="true" className="space-y-4">
        <div className="h-10 w-4/5 rounded-sm bg-surface" />
        <div className="h-6 rounded-sm bg-surface" />
        <div className="h-6 w-2/3 rounded-sm bg-surface" />
      </div>
    </ArticleLayout>
  );
}
